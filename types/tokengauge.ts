export type ProviderId = string;

export type TaskType =
  | 'chat'
  | 'classification'
  | 'extraction'
  | 'summarization'
  | 'code_generation'
  | 'debugging'
  | 'rag_qa'
  | 'agentic'
  | 'reasoning'
  | 'translation'
  | 'content_writing'
  | 'moderation'
  | 'sql_analytics'
  | 'research'
  | 'rewrite_editing'
  | 'vision_multimodal';

export type QualityRequirement =
  | 'must_stay_frontier'
  | 'good_enough'
  | 'cheapest_that_works';

export type ModelTier = 'flagship' | 'mid' | 'small';

export type QualityRank = 1 | 2 | 3; // 1 = Economy, 2 = Mid-tier, 3 = Frontier

export interface CachingPricing {
  supported: boolean;
  readPerMillion?: number;
  writePerMillion?: number;
  readMultiplier?: number; // fraction of base input price
  writeMultiplier?: number; // multiplier on base input price (1.0 if no write surcharge)
  cacheHitRatioAssumption?: number; // conservative fraction of repeated prefix hitting cache
  ruleSummary: string;
}

export interface BatchPricing {
  supported: boolean;
  batchInputPerMillion?: number;
  batchOutputPerMillion?: number;
  discountFraction?: number; // e.g. 0.5 for 50% off
  stacksWithCaching: boolean;
  ruleSummary: string;
}

export interface ModelCatalogEntry {
  id: string; // e.g. "openai/gpt-6.3-astra"
  provider: ProviderId;
  providerName: string;
  modelId: string; // full slug, e.g. "openai/gpt-6.3-astra"
  displayName: string;
  tier: ModelTier;
  contextLength: number;
  maxOutputTokens?: number;
  inputPerMillion: number | null;
  outputPerMillion: number | null;
  isFreeTier?: boolean;
  isOpenWeight?: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  supportsStructuredOutputs: boolean;
  supportsReasoning: boolean;
  modality: string;
  caching: CachingPricing;
  batch: BatchPricing;
  qualityByTask: Record<TaskType, QualityRank>;
  pricingUrl: string;
  evidenceUrl: string;
  evidenceNote: string;
  lastChecked: string;
  availabilityNote?: string;
}

export interface LiveCatalogResponse {
  ok: boolean;
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  totalModels: number;
  totalProviders: number;
  providers: Array<{ id: ProviderId; name: string; count: number }>;
  models: ModelCatalogEntry[];
  error?: string;
}

export interface WorkloadInput {
  id: string;
  name: string;
  provider: ProviderId;
  modelId: string;
  monthlyRequests: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  repeatedPrefixPct: number; // 0..100
  batchEligiblePct: number; // 0..100
}

export interface LeverTraceStep {
  lever:
    | 'baseline'
    | 'model_selection'
    | 'prompt_caching'
    | 'batch_pricing'
    | 'intelligent_routing'
    | 'committed_capacity';
  label: string;
  applicable: boolean;
  spendBefore: number;
  savings: number;
  spendAfter: number;
  explanation: string;
  isHypotheticalAssumption?: boolean;
}

export interface ModelAlternativeOption {
  catalogId: string;
  providerName: string;
  displayName: string;
  modelId: string;
  tier: ModelTier;
  qualityRank: QualityRank;
  contextLength: number;
  inputPerMillion: number;
  outputPerMillion: number;
  estimatedMonthlyCost: number;
  monthlySavingsVsCurrent: number;
  tradeOff: string;
  pricingUrl: string;
}

export interface WorkloadAnalysis {
  workloadId: string;
  workloadName: string;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
  currentProviderName: string;
  currentModelName: string;
  currentModelId: string;
  currentCatalogId: string;
  currentMonthlyInputCost: number;
  currentMonthlyOutputCost: number;
  currentMonthlyCost: number;
  recommendedCatalogId: string;
  recommendedProviderName: string;
  recommendedModelName: string;
  recommendedModelId: string;
  optimizedMonthlyCost: number; // before committed-capacity assumption
  optimizedWithCommittedMonthlyCost: number; // after optional 20% assumption
  monthlySavings: number; // published pricing levers only
  monthlySavingsWithCommitted: number;
  reason: string;
  warnings: string[];
  topAlternatives: ModelAlternativeOption[];
  trace: LeverTraceStep[];
  leverSavings: {
    modelSelection: number;
    promptCaching: number;
    batchPricing: number;
    intelligentRouting: number;
    committedCapacity: number;
  };
  pricingAvailable: boolean;
  routingSplitSummary?: string;
}

export interface CostReport {
  id: string;
  pricingVersion: string;
  pricingSourceUrl: string;
  generatedAt: string;
  includeCommittedCapacity: boolean;
  totals: {
    currentMonthlyCost: number;
    optimizedMonthlyCost: number;
    optimizedWithCommittedMonthlyCost: number;
    monthlySavings: number;
    annualSavings: number;
    monthlySavingsWithCommitted: number;
    annualSavingsWithCommitted: number;
    leverSavings: {
      modelSelection: number;
      promptCaching: number;
      batchPricing: number;
      intelligentRouting: number;
      committedCapacity: number;
    };
  };
  workloads: WorkloadAnalysis[];
  assumptions: string[];
  limitations: string[];
}

export interface PublicReportPayload {
  publicId: string;
  createdAt: string;
  pricingVersion: string;
  storageMode: 'local_preview' | 'supabase';
  report: CostReport;
  workloadsInput: WorkloadInput[];
}

export interface ExtractedWorkloadDraft {
  name?: string | null;
  provider?: ProviderId | null;
  modelId?: string | null;
  monthlyRequests?: number | null;
  avgInputTokens?: number | null;
  avgOutputTokens?: number | null;
  taskType?: TaskType | null;
  qualityRequirement?: QualityRequirement | null;
  repeatedPrefixPct?: number | null;
  batchEligiblePct?: number | null;
  inferredFields: string[];
  missingFields: string[];
  notes?: string | null;
}
