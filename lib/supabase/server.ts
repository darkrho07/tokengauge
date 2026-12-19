import crypto from 'crypto';
import type { CostReport, PublicReportPayload, WorkloadInput } from '@/types/tokengauge';
import { serializePublicReport } from '@/lib/reports/serialize';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function generatePublicReportId(): string {
  return crypto.randomBytes(12).toString('base64url');
}

function getHeaders(): HeadersInit {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
}

export async function saveReportToSupabase(params: {
  publicId: string;
  report: CostReport;
  workloads: WorkloadInput[];
}): Promise<{ ok: true; id: string; publicId: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');

  const payload = {
    public_id: params.publicId,
    pricing_version: params.report.pricingVersion,
    current_monthly_cost: params.report.totals.currentMonthlyCost,
    optimized_monthly_cost: params.report.totals.optimizedMonthlyCost,
    monthly_savings: params.report.totals.monthlySavings,
    annual_savings: params.report.totals.annualSavings,
    report_data: {
      report: params.report,
      workloadsInput: params.workloads,
    },
  };

  try {
    const res = await fetch(`${baseUrl}/rest/v1/reports`, {
      method: 'POST',
      headers: {
        ...getHeaders(),
        Prefer: 'return=representation',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return { ok: false, error: `Failed to save report (${res.status}).` };
    }

    const rows = (await res.json()) as Array<{ id: string; public_id: string }>;
    const row = rows[0];
    if (!row) {
      return { ok: false, error: 'Supabase did not return the created report.' };
    }

    // Best-effort insert of normalized workload rows
    const workloadRows = params.workloads.map((w) => ({
      report_id: row.id,
      provider: w.provider,
      model: w.modelId,
      task_type: w.taskType,
      request_volume: w.monthlyRequests,
      input_tokens: w.avgInputTokens,
      output_tokens: w.avgOutputTokens,
      configuration: {
        name: w.name,
        qualityRequirement: w.qualityRequirement,
        repeatedPrefixPct: w.repeatedPrefixPct,
        batchEligiblePct: w.batchEligiblePct,
      },
    }));

    await fetch(`${baseUrl}/rest/v1/workloads`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(workloadRows),
      signal: AbortSignal.timeout(6000),
    }).catch(() => {});

    return { ok: true, id: row.id, publicId: row.public_id };
  } catch {
    return { ok: false, error: 'Unable to reach Supabase right now.' };
  }
}

export async function getPublicReportFromSupabase(
  publicId: string
): Promise<PublicReportPayload | null> {
  if (!isSupabaseConfigured()) return null;
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');

  try {
    const query = new URLSearchParams({
      public_id: `eq.${publicId}`,
      select: 'public_id,created_at,pricing_version,report_data',
      limit: '1',
    });
    const res = await fetch(`${baseUrl}/rest/v1/reports?${query.toString()}`, {
      headers: getHeaders(),
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      public_id: string;
      created_at: string;
      pricing_version: string;
      report_data: { report: CostReport; workloadsInput: WorkloadInput[] };
    }>;
    const row = rows[0];
    if (!row?.report_data?.report) return null;

    return serializePublicReport({
      publicId: row.public_id,
      createdAt: row.created_at,
      pricingVersion: row.pricing_version,
      storageMode: 'supabase',
      report: row.report_data.report,
      workloadsInput: row.report_data.workloadsInput ?? [],
    });
  } catch {
    return null;
  }
}

export async function saveLeadToSupabase(params: {
  reportPublicId: string;
  email: string;
  companyName?: string;
  role?: string;
  spendingBand?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'Lead storage is not configured in this environment.' };
  }
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');

  try {
    // Look up internal report_id from public_id
    const lookupQuery = new URLSearchParams({
      public_id: `eq.${params.reportPublicId}`,
      select: 'id',
      limit: '1',
    });
    const lookupRes = await fetch(`${baseUrl}/rest/v1/reports?${lookupQuery.toString()}`, {
      headers: getHeaders(),
      signal: AbortSignal.timeout(5000),
    });
    let reportId: string | null = null;
    if (lookupRes.ok) {
      const rows = (await lookupRes.json()) as Array<{ id: string }>;
      reportId = rows[0]?.id ?? null;
    }

    const res = await fetch(`${baseUrl}/rest/v1/leads`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        report_id: reportId,
        email: params.email,
        company_name: params.companyName || null,
        role: params.role || null,
        spending_band: params.spendingBand || null,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return { ok: false, error: `Could not store request (${res.status}).` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach Supabase right now.' };
  }
}
