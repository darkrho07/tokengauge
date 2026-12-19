import { NextRequest, NextResponse } from 'next/server';
import { leadSubmissionSchema } from '@/lib/validation/schemas';
import { checkRateLimit } from '@/lib/security/rate-limit';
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
    if (raw.length > 8000) {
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
    'Email delivery is not configured. Copy the shareable report link directly.';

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

    const emailResult = await sendReportEmail({
      to: parsed.data.email,
      shareUrl,
      currentMonthlyCost: fetched?.report.totals.currentMonthlyCost ?? 0,
      optimizedMonthlyCost: fetched?.report.totals.optimizedMonthlyCost ?? 0,
      monthlySavings: fetched?.report.totals.monthlySavings ?? 0,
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
