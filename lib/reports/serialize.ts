import { CostReport, PublicReportPayload, WorkloadInput } from '@/types/tokengauge';

const SENSITIVE_KEYS = new Set([
  'email',
  'companyName',
  'company_name',
  'company',
  'role',
  'spendingBand',
  'spending_band',
  'contactEmail',
  'contact_email',
  'phone',
  'lead',
  'leads',
]);

/**
 * Explicitly strips any lead or contact metadata before exposing a report
 * publicly (both for API responses and shared report routes).
 */
export function serializePublicReport(input: {
  publicId: string;
  createdAt: string;
  pricingVersion: string;
  storageMode: 'local_preview' | 'supabase';
  report: CostReport;
  workloadsInput: WorkloadInput[];
  [extraKey: string]: unknown;
}): PublicReportPayload {
  const cleanWorkloads: WorkloadInput[] = input.workloadsInput.map((w) => ({
    id: w.id,
    name: w.name,
    provider: w.provider,
    modelId: w.modelId,
    monthlyRequests: w.monthlyRequests,
    avgInputTokens: w.avgInputTokens,
    avgOutputTokens: w.avgOutputTokens,
    taskType: w.taskType,
    qualityRequirement: w.qualityRequirement,
    repeatedPrefixPct: w.repeatedPrefixPct,
    batchEligiblePct: w.batchEligiblePct,
  }));

  const payload: PublicReportPayload = {
    publicId: input.publicId,
    createdAt: input.createdAt,
    pricingVersion: input.pricingVersion,
    storageMode: input.storageMode,
    report: input.report,
    workloadsInput: cleanWorkloads,
  };

  // Defense-in-depth verification
  return JSON.parse(
    JSON.stringify(payload, (key, value) => (SENSITIVE_KEYS.has(key) ? undefined : value))
  ) as PublicReportPayload;
}
