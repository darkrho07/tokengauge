import type {
  BatchPricing,
  CachingPricing,
  ModelCatalogEntry,
  ModelTier,
  ProviderId,
  QualityRank,
  QualityRequirement,
  TaskType,
} from '@/types/tokengauge';

export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

export const ALL_TASK_TYPES: TaskType[] = [
  'chat',
  'classification',
  'extraction',
  'summarization',
  'code_generation',
  'debugging',
  'rag_qa',
  'agentic',
  'reasoning',
  'translation',
  'content_writing',
  'moderation',
  'sql_analytics',
  'research',
  'rewrite_editing',
  'vision_multimodal',
];

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  chat: 'Chat / Customer Support',
  classification: 'Classification / Tagging',
  extraction: 'Structured Data Extraction',
  summarization: 'Summarization & Digests',
  code_generation: 'Code Generation & Review',
  debugging: 'Debugging & Root-Cause Analysis',
  rag_qa: 'RAG / Document Q&A',
  agentic: 'Agentic / Multi-step Tools',
  reasoning: 'Deep Reasoning / Math / Logic',
  translation: 'Translation & Localization',
  content_writing: 'Content / Marketing Writing',
  moderation: 'Content Moderation / Safety',
  sql_analytics: 'SQL / Data Analysis',
  research: 'Research & Synthesis',
  rewrite_editing: 'Rewriting / Proofreading',
  vision_multimodal: 'Vision / Image Analysis',
};

export const TASK_TYPE_DESCRIPTIONS: Record<TaskType, string> = {
  chat: 'Interactive customer support, assistants, and Q&A conversations.',
  classification: 'Intent routing, ticket triage, sentiment, and label tagging.',
  extraction: 'Pulling typed JSON fields from forms, invoices, emails, or logs.',
  summarization: 'Condensing meetings, articles, transcripts, or long documents.',
  code_generation: 'Writing functions, tests, PR reviews, and refactoring code.',
  debugging: 'Tracing stack traces, root causes, and multi-file regressions.',
  rag_qa: 'Answering user questions grounded in retrieved knowledge chunks.',
  agentic: 'Tool-calling loops, browser/API orchestration, and autonomous steps.',
  reasoning: 'Hard logic puzzles, proofs, planning, and quantitative analysis.',
  translation: 'Multilingual translation and tone-preserving localization.',
  content_writing: 'Drafting blog posts, emails, landing copy, and product notes.',
  moderation: 'Policy checks, spam filtering, and toxicity/safety screening.',
  sql_analytics: 'Text-to-SQL, schema interpretation, and metric explanations.',
  research: 'Multi-document synthesis, literature scans, and briefing memos.',
  rewrite_editing: 'Grammar cleanup, tone adjustment, and concise copy edits.',
  vision_multimodal: 'Reading screenshots, charts, receipts, diagrams, or photos.',
};

export const QUALITY_REQUIREMENT_LABELS: Record<QualityRequirement, string> = {
  must_stay_frontier: 'Must stay frontier',
  good_enough: 'Good enough is fine',
  cheapest_that_works: 'Cheapest that works',
};

export const QUALITY_RANK_LABELS: Record<QualityRank, string> = {
  1: 'Economy',
  2: 'Mid-tier',
  3: 'Frontier',
};

export const MIN_QUALITY_BY_REQUIREMENT: Record<QualityRequirement, QualityRank> = {
  must_stay_frontier: 3,
  good_enough: 2,
  cheapest_that_works: 1,
};

const PROVIDER_NAME_MAP: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  mistralai: 'Mistral AI',
  deepseek: 'DeepSeek',
  groq: 'Groq',
  amazon: 'Amazon Bedrock',
  'meta-llama': 'Meta Llama',
  meta: 'Meta',
  'x-ai': 'xAI',
  cohere: 'Cohere',
  perplexity: 'Perplexity',
  qwen: 'Qwen (Alibaba)',
  fireworks: 'Fireworks AI',
  together: 'Together AI',
  nvidia: 'NVIDIA',
  microsoft: 'Microsoft',
  'ibm-granite': 'IBM Granite',
  moonshotai: 'Moonshot AI (Kimi)',
  'z-ai': 'Z.ai (Zhipu GLM)',
  minimax: 'MiniMax',
  bytedance: 'ByteDance',
  'bytedance-seed': 'ByteDance Seed',
  baidu: 'Baidu',
  tencent: 'Tencent',
  stepfun: 'StepFun',
  xiaomi: 'Xiaomi',
  ai21: 'AI21 Labs',
  upstage: 'Upstage',
  writer: 'Writer',
  nousresearch: 'Nous Research',
  rekaai: 'Reka AI',
  liquid: 'Liquid AI',
  sakana: 'Sakana AI',
  'prime-intellect': 'Prime Intellect',
  openrouter: 'OpenRouter',
  relace: 'Relace',
  morph: 'Morph',
  reflection: 'Reflection',
  'aion-labs': 'Aion Labs',
  'nex-agi': 'Nex AGI',
  'inference-net': 'Inference.net',
};

export function formatProviderName(providerId: string): string {
  const mapped = PROVIDER_NAME_MAP[providerId];
  if (mapped) return mapped;
  return providerId
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Published provider Batch API & stacking rules verified from official docs on 2026-12-19.
 * Used only when a live model does not carry its own explicit `:batch` pricing sibling.
 */
const VERIFIED_PROVIDER_BATCH_POLICY: Record<
  string,
  { supported: boolean; discountFraction?: number; stacksWithCaching: boolean; note: string; url: string }
> = {
  openai: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: true,
    note: 'OpenAI Batch API cuts async 24h jobs by 50% (stacks with caching).',
    url: 'https://openai.com/api/pricing/',
  },
  anthropic: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: true,
    note: 'Anthropic Batch API cuts async jobs by 50% and stacks with prompt caching.',
    url: 'https://claude.com/pricing',
  },
  google: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: true,
    note: 'Google Gemini Batch API cuts async 24h jobs by 50%.',
    url: 'https://ai.google.dev/gemini-api/docs/pricing',
  },
  mistralai: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: true,
    note: 'Mistral Batch API cuts standard list prices by 50%.',
    url: 'https://mistral.ai/pricing/',
  },
  amazon: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: false,
    note: 'AWS Bedrock Batch Inference offers 50% off; does not combine with prompt caching.',
    url: 'https://aws.amazon.com/bedrock/pricing/',
  },
  qwen: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: false,
    note: 'Alibaba DashScope Batch offers 50% off; mutually exclusive with Context Cache.',
    url: 'https://www.alibabacloud.com/help/en/model-studio/batch-inference',
  },
  fireworks: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: true,
    note: 'Fireworks AI Batch offers 50% off serverless rates and stacks with caching.',
    url: 'https://docs.fireworks.ai/guides/batch-inference',
  },
  groq: {
    supported: true,
    discountFraction: 0.5,
    stacksWithCaching: false,
    note: 'Groq Batch API offers 50% off async jobs; does not stack with prompt caching.',
    url: 'https://groq.com/pricing',
  },
  'x-ai': {
    supported: true,
    discountFraction: 0.2,
    stacksWithCaching: true,
    note: 'xAI Batch API discounts select Grok models by up to 20%.',
    url: 'https://docs.x.ai/docs/models',
  },
  moonshotai: {
    supported: true,
    discountFraction: 0.4,
    stacksWithCaching: false,
    note: 'Moonshot Kimi Batch API bills ~60% of standard rates (40% off).',
    url: 'https://platform.moonshot.ai/',
  },
  deepseek: {
    supported: false,
    stacksWithCaching: false,
    note: 'DeepSeek does not offer a dedicated 24-hour Batch API.',
    url: 'https://api-docs.deepseek.com/quick_start/pricing',
  },
  cohere: {
    supported: false,
    stacksWithCaching: false,
    note: 'Cohere does not offer a general text-generation Batch API discount.',
    url: 'https://cohere.com/pricing',
  },
};

export interface RawOpenRouterModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  is_open_weight?: boolean;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
  };
  pricing?: {
    prompt?: string | number;
    completion?: string | number;
    input_cache_read?: string | number;
    input_cache_write?: string | number;
  };
  top_provider?: {
    context_length?: number;
    max_completion_tokens?: number;
  };
  supported_parameters?: string[];
}

function toPerMillion(raw: string | number | undefined): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return num * 1_000_000;
}

function deriveTier(inputPerMillion: number, outputPerMillion: number): ModelTier {
  // Blended price per 1M assuming a 3:1 input-to-output ratio
  const blended = (inputPerMillion * 3 + outputPerMillion) / 4;
  if (blended >= 1.5 || outputPerMillion >= 6.0) return 'flagship';
  if (blended >= 0.3 || outputPerMillion >= 1.0) return 'mid';
  return 'small';
}

function deriveQualityByTask(
  tier: ModelTier,
  flags: {
    supportsTools: boolean;
    supportsStructuredOutputs: boolean;
    supportsReasoning: boolean;
    supportsVision: boolean;
  }
): Record<TaskType, QualityRank> {
  const baseRank: QualityRank = tier === 'flagship' ? 3 : tier === 'mid' ? 2 : 1;
  const bumpedRank: QualityRank = Math.min(3, baseRank + 1) as QualityRank;

  return {
    chat: baseRank,
    classification: baseRank >= 2 ? 3 : 2,
    extraction: flags.supportsStructuredOutputs ? bumpedRank : baseRank,
    summarization: baseRank,
    code_generation: baseRank,
    debugging: flags.supportsReasoning && baseRank >= 2 ? 3 : baseRank,
    rag_qa: baseRank,
    agentic: flags.supportsTools ? baseRank : (Math.max(1, baseRank - 1) as QualityRank),
    reasoning: flags.supportsReasoning ? bumpedRank : (Math.max(1, baseRank - 1) as QualityRank),
    translation: baseRank >= 2 ? baseRank : 2,
    content_writing: baseRank,
    moderation: baseRank >= 2 ? 3 : 2,
    sql_analytics: flags.supportsReasoning && baseRank >= 2 ? 3 : baseRank,
    research: baseRank,
    rewrite_editing: baseRank >= 2 ? baseRank : 2,
    vision_multimodal: flags.supportsVision ? baseRank : 1,
  };
}

/**
 * Converts live JSON from OpenRouter's public `/api/v1/models` endpoint into
 * clean, strongly typed TokenGauge catalog entries with real per-token prices,
 * real prompt-cache read/write prices, and matched `:batch` sibling pricing.
 */
export function parseOpenRouterCatalog(
  rawModels: RawOpenRouterModel[],
  fetchedAtIso: string
): ModelCatalogEntry[] {
  const checkedDate = fetchedAtIso.slice(0, 10);

  // Separate explicit `:batch` variants so we can pair them with their base model
  const batchByBaseId = new Map<string, RawOpenRouterModel>();
  for (const m of rawModels) {
    if (!m.id || m.id.startsWith('~')) continue;
    if (m.id.endsWith(':batch')) {
      batchByBaseId.set(m.id.slice(0, -':batch'.length), m);
    }
  }

  const results: ModelCatalogEntry[] = [];

  for (const m of rawModels) {
    if (!m.id || m.id.startsWith('~') || m.id.endsWith(':batch')) continue;

    // Require text output modality so audio/image-only generators don't pollute LLM comparisons
    const outModalities = m.architecture?.output_modalities ?? ['text'];
    if (!outModalities.includes('text')) continue;

    const inputPerMillion = toPerMillion(m.pricing?.prompt);
    const outputPerMillion = toPerMillion(m.pricing?.completion);
    if (inputPerMillion === null || outputPerMillion === null) continue;

    // Exclude internal zero-cost aliases like openrouter/auto or media placeholders unless `:free`
    const isFree = m.id.endsWith(':free');
    if (m.id.startsWith('openrouter/') && inputPerMillion === 0 && outputPerMillion === 0) {
      continue;
    }

    const provider = m.id.split('/')[0] ?? 'other';
    const providerName = formatProviderName(provider);
    const cleanName = (m.name ?? m.id).replace(/^[^:]+:\s*/, '').trim() || m.id;
    const contextLength = m.context_length ?? m.top_provider?.context_length ?? 0;

    const inputModalities = m.architecture?.input_modalities ?? ['text'];
    const params = new Set(m.supported_parameters ?? []);
    const supportsVision = inputModalities.includes('image');
    const supportsTools = params.has('tools') || params.has('tool_choice');
    const supportsStructuredOutputs =
      params.has('structured_outputs') || params.has('response_format');
    const supportsReasoning =
      params.has('reasoning') || params.has('include_reasoning');

    // Real prompt caching pricing from OpenRouter feed
    const cacheReadPerMillion = toPerMillion(m.pricing?.input_cache_read);
    const cacheWritePerMillion = toPerMillion(m.pricing?.input_cache_write);
    let caching: CachingPricing;

    if (cacheReadPerMillion !== null && inputPerMillion > 0 && cacheReadPerMillion < inputPerMillion) {
      const readMultiplier = cacheReadPerMillion / inputPerMillion;
      const writeMultiplier =
        cacheWritePerMillion !== null && cacheWritePerMillion > 0
          ? cacheWritePerMillion / inputPerMillion
          : 1.0;
      const pctOff = Math.round((1 - readMultiplier) * 100);
      caching = {
        supported: true,
        readPerMillion: cacheReadPerMillion,
        writePerMillion: cacheWritePerMillion ?? undefined,
        readMultiplier,
        writeMultiplier,
        cacheHitRatioAssumption: 0.85,
        ruleSummary: `Live cache read: $${cacheReadPerMillion.toFixed(4).replace(/\.?0+$/, '')}/1M (${pctOff}% off input)${
          writeMultiplier > 1
            ? `; cache write: ${writeMultiplier.toFixed(2).replace(/\.?0+$/, '')}× base input.`
            : '.'
        }`,
      };
    } else {
      caching = {
        supported: false,
        ruleSummary: 'No prompt-cache discount published in the live feed for this model.',
      };
    }

    // Real batch pricing: prefer explicit `:batch` sibling from the live feed, otherwise verified provider policy
    const batchSibling = batchByBaseId.get(m.id);
    const policy = VERIFIED_PROVIDER_BATCH_POLICY[provider];
    let batch: BatchPricing;

    if (batchSibling) {
      const bIn = toPerMillion(batchSibling.pricing?.prompt);
      const bOut = toPerMillion(batchSibling.pricing?.completion);
      if (bIn !== null && bOut !== null && inputPerMillion > 0 && bIn < inputPerMillion) {
        const discountFraction = 1 - bIn / inputPerMillion;
        batch = {
          supported: true,
          batchInputPerMillion: bIn,
          batchOutputPerMillion: bOut,
          discountFraction,
          stacksWithCaching: policy?.stacksWithCaching ?? true,
          ruleSummary: `Live :batch variant priced at $${bIn.toFixed(3).replace(/\.?0+$/, '')} in / $${bOut.toFixed(3).replace(/\.?0+$/, '')} out per 1M (${Math.round(discountFraction * 100)}% off).${
            policy && !policy.stacksWithCaching ? ' Does not stack with caching.' : ''
          }`,
        };
      } else {
        batch = {
          supported: false,
          stacksWithCaching: false,
          ruleSummary: 'Batch variant listed without an additional discount.',
        };
      }
    } else if (policy?.supported && policy.discountFraction && inputPerMillion > 0) {
      batch = {
        supported: true,
        discountFraction: policy.discountFraction,
        stacksWithCaching: policy.stacksWithCaching,
        ruleSummary: policy.note,
      };
    } else {
      batch = {
        supported: false,
        stacksWithCaching: false,
        ruleSummary: policy?.note ?? 'Batch API discount not verified for this provider.',
      };
    }

    const tier = deriveTier(inputPerMillion, outputPerMillion);
    const qualityByTask = deriveQualityByTask(tier, {
      supportsTools,
      supportsStructuredOutputs,
      supportsReasoning,
      supportsVision,
    });

    const modelPageUrl = `https://openrouter.ai/${m.id}`;

    results.push({
      id: m.id,
      provider,
      providerName,
      modelId: m.id,
      displayName: cleanName,
      tier,
      contextLength,
      maxOutputTokens: m.top_provider?.max_completion_tokens,
      inputPerMillion,
      outputPerMillion,
      isFreeTier: isFree || (inputPerMillion === 0 && outputPerMillion === 0),
      isOpenWeight: Boolean(m.is_open_weight),
      supportsVision,
      supportsTools,
      supportsStructuredOutputs,
      supportsReasoning,
      modality: m.architecture?.modality ?? 'text->text',
      caching,
      batch,
      qualityByTask,
      pricingUrl: modelPageUrl,
      evidenceUrl: policy?.url ?? modelPageUrl,
      evidenceNote: `Live pricing from OpenRouter API (context ${(contextLength / 1000).toFixed(0)}K tokens). Quality tier derived from live price band and declared capabilities (${[
        supportsTools ? 'tools' : null,
        supportsStructuredOutputs ? 'structured outputs' : null,
        supportsReasoning ? 'reasoning' : null,
        supportsVision ? 'vision' : null,
      ]
        .filter(Boolean)
        .join(', ') || 'standard text'}).`,
      lastChecked: checkedDate,
      availabilityNote: isFree ? 'Free-tier endpoint (rate-limited)' : undefined,
    });
  }

  return results.sort((a, b) => {
    const pCmp = a.providerName.localeCompare(b.providerName);
    if (pCmp !== 0) return pCmp;
    return (b.outputPerMillion ?? 0) - (a.outputPerMillion ?? 0);
  });
}

export function getModelByProviderAndId(
  catalog: ModelCatalogEntry[],
  provider: ProviderId,
  modelId: string
): ModelCatalogEntry | undefined {
  return (
    catalog.find((entry) => entry.modelId === modelId) ??
    catalog.find((entry) => entry.provider === provider && entry.modelId.endsWith(`/${modelId}`))
  );
}

export function getModelsByProvider(
  catalog: ModelCatalogEntry[],
  provider: ProviderId
): ModelCatalogEntry[] {
  return catalog.filter((entry) => entry.provider === provider);
}

export function buildProviderList(
  catalog: ModelCatalogEntry[]
): Array<{ id: ProviderId; name: string; count: number }> {
  const counts = new Map<string, { id: string; name: string; count: number }>();
  for (const m of catalog) {
    const existing = counts.get(m.provider);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(m.provider, { id: m.provider, name: m.providerName, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function pickDynamicSampleWorkloads(catalog: ModelCatalogEntry[]) {
  const paid = catalog.filter(
    (m) => (m.inputPerMillion ?? 0) > 0 && (m.outputPerMillion ?? 0) > 0
  );
  const pickFlagship = (provider: string) =>
    paid
      .filter((m) => m.provider === provider && m.tier === 'flagship')
      .sort((a, b) => (a.inputPerMillion ?? 0) - (b.inputPerMillion ?? 0))[0] ??
    paid.find((m) => m.provider === provider);

  const openai = pickFlagship('openai') ?? paid[0];
  const anthropic = pickFlagship('anthropic') ?? paid[1] ?? paid[0];
  const google = pickFlagship('google') ?? paid[2] ?? paid[0];

  const picked = [
    openai && {
      id: 'live-sample-chat',
      name: `Support Assistant (${openai.providerName})`,
      provider: openai.provider,
      modelId: openai.modelId,
      monthlyRequests: 250000,
      avgInputTokens: 2200,
      avgOutputTokens: 350,
      taskType: 'chat' as TaskType,
      qualityRequirement: 'good_enough' as QualityRequirement,
      repeatedPrefixPct: 60,
      batchEligiblePct: 0,
    },
    anthropic && {
      id: 'live-sample-extraction',
      name: `Document Extraction (${anthropic.providerName})`,
      provider: anthropic.provider,
      modelId: anthropic.modelId,
      monthlyRequests: 300000,
      avgInputTokens: 1200,
      avgOutputTokens: 180,
      taskType: 'extraction' as TaskType,
      qualityRequirement: 'cheapest_that_works' as QualityRequirement,
      repeatedPrefixPct: 50,
      batchEligiblePct: 45,
    },
    google && {
      id: 'live-sample-summaries',
      name: `Nightly Summaries (${google.providerName})`,
      provider: google.provider,
      modelId: google.modelId,
      monthlyRequests: 100000,
      avgInputTokens: 4000,
      avgOutputTokens: 500,
      taskType: 'summarization' as TaskType,
      qualityRequirement: 'good_enough' as QualityRequirement,
      repeatedPrefixPct: 30,
      batchEligiblePct: 100,
    },
  ].filter((x): x is NonNullable<typeof x> => Boolean(x));

  return picked;
}
