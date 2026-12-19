import { NextRequest, NextResponse } from 'next/server';
import { leadSubmissionSchema } from '@/lib/validation/schemas';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';
import {
  getPublicReportFromSupabase,
  isSupabaseConfigured,
  saveLeadToSupabase,
} from '@/lib/supabase/server';
import { isResendConfigured, sendReportEmail } from '@/lib/email/resend';

export async function POST(req: NextRequest) {
  const rate = await checkRateLimit(req, 'leads', 5, 300);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, message: rate.reason ?? 'Too many submissions. Please wait a few minutes.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 64000) {
      return NextResponse.json({ ok: false, message: 'Payload is too large.' }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = leadSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? 'Please check the form fields.',
      },
      { status: 400 }
    );
  }

  let stored = false;
  let storageMessage = 'Database storage is not configured on this server.';

  if (isSupabaseConfigured()) {
    const saveResult = await saveLeadToSupabase({
      reportPublicId: parsed.data.reportPublicId,
      email: parsed.data.email,
      companyName: parsed.data.companyName || undefined,
      role: parsed.data.role || undefined,
      spendingBand: parsed.data.spendingBand || undefined,
    });
    stored = saveResult.ok;
    storageMessage = saveResult.ok
      ? 'Your details were saved privately (separate from the public report).'
      : saveResult.error;
  }

  let emailSent = false;
  let emailMessage =
    'Automated email delivery (Resend) is not configured on this server yet. You can download the .eml file, open it in your email app, or copy the report directly.';

  if (isResendConfigured()) {
    const baseUrl =
      process.env.APP_URL?.replace(/\/$/, '') || req.nextUrl.origin;
    const shareUrl =
      parsed.data.reportPublicId !== 'local-preview'
        ? `${baseUrl}/report/${parsed.data.reportPublicId}`
        : `${baseUrl}/report/preview`;

    const fetched =
      parsed.data.reportPublicId !== 'local-preview'
        ? await getPublicReportFromSupabase(parsed.data.reportPublicId)
        : null;

    let reportToEmail = fetched?.report;
    // If local preview (no Supabase), recalculate live on server from submitted raw workloads
    if (!reportToEmail && parsed.data.workloads && parsed.data.workloads.length > 0) {
      const liveCatalog = await fetchLiveCatalog();
      if (liveCatalog.ok && liveCatalog.models.length > 0) {
        reportToEmail = generateCostReport(parsed.data.workloads, liveCatalog.models, {
          includeCommittedCapacity: parsed.data.includeCommittedCapacity,
          reportId: parsed.data.reportPublicId,
          pricingVersion: liveCatalog.fetchedAt.slice(0, 10),
          pricingSourceUrl: liveCatalog.sourceUrl,
        });
      }
    }

    const emailResult = await sendReportEmail({
      to: parsed.data.email,
      shareUrl,
      report: reportToEmail,
      includeCommittedCapacity: parsed.data.includeCommittedCapacity,
    });
    emailSent = emailResult.sent;
    emailMessage = emailResult.message;
  }

  return NextResponse.json({
    ok: true,
    stored,
    emailSent,
    storageMessage,
    emailMessage,
  });
}
