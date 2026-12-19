import { NextRequest, NextResponse } from 'next/server';
import { saveReportRequestSchema } from '@/lib/validation/schemas';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { serializePublicReport } from '@/lib/reports/serialize';
import { checkRateLimit } from '@/lib/security/rate-limit';
import {
  generatePublicReportId,
  isSupabaseConfigured,
  saveReportToSupabase,
} from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const rate = await checkRateLimit(req, 'reports', 25, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, message: rate.reason ?? 'Too many report requests.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 64000) {
      return NextResponse.json(
        { ok: false, message: 'Payload is too large.' },
        { status: 413 }
      );
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = saveReportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? 'Invalid workload inputs.',
      },
      { status: 400 }
    );
  }

  // Always recalculate deterministically on the server; never trust client totals.
  const publicId = generatePublicReportId();
  const report = generateCostReport(parsed.data.workloads, {
    includeCommittedCapacity: parsed.data.includeCommittedCapacity,
    reportId: publicId,
  });

  if (isSupabaseConfigured()) {
    const saved = await saveReportToSupabase({
      publicId,
      report,
      workloads: parsed.data.workloads,
    });
    if (saved.ok) {
      const publicPayload = serializePublicReport({
        publicId: saved.publicId,
        createdAt: report.generatedAt,
        pricingVersion: report.pricingVersion,
        storageMode: 'supabase',
        report,
        workloadsInput: parsed.data.workloads,
      });
      return NextResponse.json({ ok: true, data: publicPayload, persisted: true });
    }
  }

  const localPayload = serializePublicReport({
    publicId: 'local-preview',
    createdAt: report.generatedAt,
    pricingVersion: report.pricingVersion,
    storageMode: 'local_preview',
    report,
    workloadsInput: parsed.data.workloads,
  });

  return NextResponse.json({
    ok: true,
    data: localPayload,
    persisted: false,
    note: 'Persistent sharing requires Supabase configuration. Showing a local report preview.',
  });
}
