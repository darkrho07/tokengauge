import { describe, expect, it } from 'vitest';
import {
  analyzeWorkload,
  generateCostReport,
} from '@/lib/calculations/cost-engine';
import {
  ALL_TASK_TYPES,
  parseOpenRouterCatalog,
  type RawOpenRouterModel,
} from '@/lib/models/catalog';
import {
  buildExtractionSystemInstruction,
  validateExtractedOutput,
} from '@/lib/ai/extract-workload';
import { buildReportEmailExport } from '@/lib/email/export';
import { serializePublicReport } from '@/lib/reports/serialize';
import type { WorkloadInput } from '@/types/tokengauge';

const FETCHED_AT = '2026-12-19T12:00:00.000Z';

// Representative fixture matching the exact JSON shape returned by OpenRouter `/api/v1/models`
const FIXTURE_RAW_MODELS: RawOpenRouterModel[] = [
  {
    id: 'openai/gpt-flagship',
    name: 'OpenAI: GPT Flagship',
    context_length: 128000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.000005', // $5 / 1M
      completion: '0.000020', // $20 / 1M
      input_cache_read: '0.0000025', // $2.50 / 1M (50% off)
    },
    supported_parameters: ['tools', 'structured_outputs', 'reasoning'],
  },
  {
    id: 'openai/gpt-flagship:batch',
    name: 'OpenAI: GPT Flagship (Batch)',
    context_length: 128000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.0000025', // $2.50 / 1M (explicit 50% :batch sibling)
      completion: '0.000010', // $10 / 1M
    },
    supported_parameters: ['tools', 'structured_outputs', 'reasoning'],
  },
  {
    id: 'openai/gpt-mini',
    name: 'OpenAI: GPT Mini',
    context_length: 128000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.00000015', // $0.15 / 1M
      completion: '0.0000006', // $0.60 / 1M
      input_cache_read: '0.000000075',
    },
    supported_parameters: ['tools', 'structured_outputs'],
  },
  {
    id: 'anthropic/claude-opus',
    name: 'Anthropic: Claude Opus',
    context_length: 200000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.000010', // $10 / 1M
      completion: '0.000040', // $40 / 1M
      input_cache_read: '0.000001', // $1 / 1M (90% off)
      input_cache_write: '0.0000125', // 1.25x write multiplier
    },
    supported_parameters: ['tools', 'structured_outputs', 'reasoning'],
  },
  {
    id: 'anthropic/claude-sonnet',
    name: 'Anthropic: Claude Sonnet',
    context_length: 200000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.000003', // $3 / 1M
      completion: '0.000015', // $15 / 1M
      input_cache_read: '0.0000003', // $0.30 / 1M (90% off)
      input_cache_write: '0.00000375', // 1.25x
    },
    supported_parameters: ['tools', 'structured_outputs', 'reasoning'],
  },
  {
    id: 'google/gemini-mid',
    name: 'Google: Gemini Mid',
    context_length: 1000000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.0000005', // $0.50 / 1M
      completion: '0.000002', // $2 / 1M
      input_cache_read: '0.000000125',
    },
    supported_parameters: ['tools', 'structured_outputs'],
  },
  {
    id: 'deepseek/deepseek-pro',
    name: 'DeepSeek: DeepSeek Pro',
    context_length: 64000,
    architecture: {
      modality: 'text->text',
      input_modalities: ['text'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.000002', // $2 / 1M
      completion: '0.000008', // $8 / 1M
    },
    // Intentionally no vision, no tools, no structured_outputs
    supported_parameters: ['reasoning'],
  },
  {
    id: 'amazon/nova-pro',
    name: 'Amazon: Nova Pro',
    context_length: 300000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.0000008', // $0.80 / 1M
      completion: '0.0000032', // $3.20 / 1M
      input_cache_read: '0.0000002',
    },
    supported_parameters: ['tools', 'structured_outputs'],
  },
  {
    id: 'meta-llama/llama-small:free',
    name: 'Meta: Llama Small (free)',
    context_length: 32000,
    architecture: {
      modality: 'text->text',
      input_modalities: ['text'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0',
      completion: '0',
    },
    supported_parameters: ['tools', 'structured_outputs'],
  },
  {
    id: 'smalltext/text-only-cheap',
    name: 'SmallText: Cheap Text Only',
    context_length: 16000,
    architecture: {
      modality: 'text->text',
      input_modalities: ['text'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.00000005', // $0.05 / 1M
      completion: '0.00000010', // $0.10 / 1M
    },
    supported_parameters: [],
  },
  {
    id: 'imagegen/flux-image-only',
    name: 'ImageGen: Should Be Filtered Out',
    context_length: 4000,
    architecture: {
      modality: 'text->image',
      input_modalities: ['text'],
      output_modalities: ['image'],
    },
    pricing: {
      prompt: '0.000001',
      completion: '0.000001',
    },
  },
  {
    id: '~deprecated/alias',
    name: 'Deprecated Alias',
    architecture: { output_modalities: ['text'] },
    pricing: { prompt: '0.000001', completion: '0.000001' },
  },
];

const CATALOG = parseOpenRouterCatalog(FIXTURE_RAW_MODELS, FETCHED_AT);

const baseWorkload: WorkloadInput = {
  id: 'w-test-1',
  name: 'Support Chat',
  provider: 'openai',
  modelId: 'openai/gpt-flagship',
  monthlyRequests: 100_000,
  avgInputTokens: 1_000,
  avgOutputTokens: 500,
  taskType: 'chat',
  qualityRequirement: 'must_stay_frontier',
  repeatedPrefixPct: 0,
  batchEligiblePct: 0,
};

describe('Live catalog parser & provider rules', () => {
  it('filters out non-text outputs, ~ aliases, and pairs :batch siblings cleanly', () => {
    expect(CATALOG.some((m) => m.id === 'imagegen/flux-image-only')).toBe(false);
    expect(CATALOG.some((m) => m.id === '~deprecated/alias')).toBe(false);
    expect(CATALOG.some((m) => m.id === 'openai/gpt-flagship:batch')).toBe(false);

    const flagship = CATALOG.find((m) => m.id === 'openai/gpt-flagship');
    expect(flagship).toBeDefined();
    expect(flagship?.batch.supported).toBe(true);
    expect(flagship?.batch.batchInputPerMillion).toBeCloseTo(2.5, 6);
    expect(flagship?.batch.batchOutputPerMillion).toBeCloseTo(10, 6);
    expect(flagship?.batch.discountFraction).toBeCloseTo(0.5, 6);
    expect(flagship?.caching.supported).toBe(true);
    expect(flagship?.lastChecked).toBe('2026-12-19');
  });

  it('marks AWS Bedrock batch as non-stacking with prompt caching', () => {
    const nova = CATALOG.find((m) => m.id === 'amazon/nova-pro');
    expect(nova?.batch.supported).toBe(true);
    expect(nova?.batch.stacksWithCaching).toBe(false);
    expect(nova?.caching.supported).toBe(true);
  });

  it('defines 16 task types with matching labels and descriptions', () => {
    expect(ALL_TASK_TYPES.length).toBe(16);
  });
});

describe('TokenGauge deterministic cost engine', () => {
  it('1. calculates current monthly input and output cost accurately', () => {
    const result = analyzeWorkload(baseWorkload, CATALOG);
    // 100k * 1000 / 1M = 100M input tokens * $5 = $500
    // 100k * 500 / 1M = 50M output tokens * $20 = $1000
    expect(result.pricingAvailable).toBe(true);
    expect(result.currentMonthlyInputCost).toBeCloseTo(500, 6);
    expect(result.currentMonthlyOutputCost).toBeCloseTo(1000, 6);
    expect(result.currentMonthlyCost).toBeCloseTo(1500, 6);
  });

  it('2. respects quality requirement and excludes :free models from automatic recommendations', () => {
    const frontier = analyzeWorkload(
      {
        ...baseWorkload,
        qualityRequirement: 'must_stay_frontier',
      },
      CATALOG
    );
    const economy = analyzeWorkload(
      {
        ...baseWorkload,
        qualityRequirement: 'cheapest_that_works',
      },
      CATALOG
    );

    expect(frontier.recommendedModelId).not.toBe('openai/gpt-mini');
    expect(frontier.topAlternatives.every((a) => a.qualityRank === 3)).toBe(true);
    expect(frontier.leverSavings.intelligentRouting).toBe(0);

    // Free-tier endpoint must never be auto-selected to inflate savings to 100%
    expect(economy.recommendedModelId).not.toBe('meta-llama/llama-small:free');
    expect(economy.optimizedMonthlyCost).toBeLessThan(frontier.optimizedMonthlyCost);
  });

  it('3. applies prompt caching using live read/write pricing rules', () => {
    const result = analyzeWorkload(
      {
        ...baseWorkload,
        provider: 'anthropic',
        modelId: 'anthropic/claude-opus',
        taskType: 'vision_multimodal',
        qualityRequirement: 'must_stay_frontier',
        repeatedPrefixPct: 60,
      },
      CATALOG
    );

    const cachingStep = result.trace.find((s) => s.lever === 'prompt_caching');
    expect(cachingStep?.applicable).toBe(true);
    expect(result.leverSavings.promptCaching).toBeGreaterThan(0);
    expect(result.optimizedMonthlyCost).toBeLessThan(result.currentMonthlyCost);
  });

  it('4. applies batch pricing only to eligible async traffic and skips unsupported models', () => {
    const batched = analyzeWorkload(
      {
        ...baseWorkload,
        taskType: 'agentic', // filters out DeepSeek (no tools)
        qualityRequirement: 'must_stay_frontier',
        batchEligiblePct: 50,
      },
      CATALOG
    );
    const noBatch = analyzeWorkload(
      {
        ...baseWorkload,
        taskType: 'agentic',
        qualityRequirement: 'must_stay_frontier',
        batchEligiblePct: 0,
      },
      CATALOG
    );

    expect(batched.leverSavings.batchPricing).toBeGreaterThan(0);
    expect(batched.optimizedMonthlyCost).toBeLessThan(noBatch.optimizedMonthlyCost);

    const deepseekOnly = analyzeWorkload(
      {
        ...baseWorkload,
        provider: 'deepseek',
        modelId: 'deepseek/deepseek-pro',
        taskType: 'chat',
        qualityRequirement: 'must_stay_frontier',
        batchEligiblePct: 100,
      },
      CATALOG
    );
    const dsBatchStep = deepseekOnly.trace.find((s) => s.lever === 'batch_pricing');
    expect(dsBatchStep?.applicable).toBe(false);
    expect(deepseekOnly.leverSavings.batchPricing).toBe(0);
  });

  it('5. enforces non-stacking batch/cache behavior and zero double-counting', () => {
    const amazonOnlyCatalog = CATALOG.filter((m) => m.provider === 'amazon');
    const nonStacking = analyzeWorkload(
      {
        ...baseWorkload,
        provider: 'amazon',
        modelId: 'amazon/nova-pro',
        taskType: 'vision_multimodal',
        qualityRequirement: 'good_enough',
        repeatedPrefixPct: 70,
        batchEligiblePct: 60,
      },
      amazonOnlyCatalog
    );
    const batchStep = nonStacking.trace.find((s) => s.lever === 'batch_pricing');
    expect(batchStep?.applicable).toBe(true);
    expect(batchStep?.explanation.toLowerCase()).toContain('non-stacking');

    const stacked = analyzeWorkload(
      {
        ...baseWorkload,
        provider: 'anthropic',
        modelId: 'anthropic/claude-opus',
        taskType: 'chat',
        qualityRequirement: 'good_enough',
        repeatedPrefixPct: 70,
        batchEligiblePct: 50,
      },
      CATALOG
    );

    const sumPublishedLevers =
      stacked.leverSavings.modelSelection +
      stacked.leverSavings.promptCaching +
      stacked.leverSavings.batchPricing +
      stacked.leverSavings.intelligentRouting;

    expect(sumPublishedLevers).toBeCloseTo(
      stacked.currentMonthlyCost - stacked.optimizedMonthlyCost,
      6
    );
    expect(stacked.optimizedMonthlyCost).toBeGreaterThanOrEqual(0);
    expect(sumPublishedLevers).toBeLessThanOrEqual(stacked.currentMonthlyCost + 1e-6);

    for (let i = 0; i < stacked.trace.length - 1; i++) {
      expect(stacked.trace[i].spendAfter).toBeCloseTo(
        stacked.trace[i + 1].spendBefore,
        6
      );
    }
    expect(stacked.leverSavings.committedCapacity).toBeCloseTo(
      stacked.optimizedMonthlyCost * 0.2,
      6
    );
  });

  it('enforces task capability gating (vision, tools, structured outputs) and warns on context overflow', () => {
    const vision = analyzeWorkload(
      {
        ...baseWorkload,
        taskType: 'vision_multimodal',
        qualityRequirement: 'cheapest_that_works',
      },
      CATALOG
    );
    expect(vision.recommendedModelId).not.toBe('smalltext/text-only-cheap');
    expect(vision.recommendedModelId).not.toBe('deepseek/deepseek-pro');

    const agentic = analyzeWorkload(
      {
        ...baseWorkload,
        taskType: 'agentic',
        qualityRequirement: 'cheapest_that_works',
      },
      CATALOG
    );
    expect(agentic.recommendedModelId).not.toBe('smalltext/text-only-cheap');

    const extraction = analyzeWorkload(
      {
        ...baseWorkload,
        taskType: 'extraction',
        qualityRequirement: 'cheapest_that_works',
      },
      CATALOG
    );
    expect(extraction.recommendedModelId).not.toBe('smalltext/text-only-cheap');

    const overflow = analyzeWorkload(
      {
        ...baseWorkload,
        provider: 'deepseek',
        modelId: 'deepseek/deepseek-pro',
        avgInputTokens: 90_000,
        avgOutputTokens: 10_000,
      },
      CATALOG
    );
    expect(overflow.warnings.some((w) => w.toLowerCase().includes('context'))).toBe(true);
  });

  it('handles zero requests, missing catalog model, and out-of-range percentages safely', () => {
    const zero = analyzeWorkload({ ...baseWorkload, monthlyRequests: 0 }, CATALOG);
    expect(zero.currentMonthlyCost).toBe(0);
    expect(zero.optimizedMonthlyCost).toBe(0);

    const unavailable = analyzeWorkload(
      {
        ...baseWorkload,
        provider: 'unknown-provider',
        modelId: 'unknown/model-99',
      },
      CATALOG
    );
    expect(unavailable.pricingAvailable).toBe(false);
    expect(unavailable.currentMonthlyCost).toBe(0);
    expect(unavailable.monthlySavings).toBe(0);

    const clamped = analyzeWorkload(
      {
        ...baseWorkload,
        repeatedPrefixPct: 180,
        batchEligiblePct: -20,
      },
      CATALOG
    );
    expect(clamped.warnings.length).toBeGreaterThanOrEqual(2);
    expect(clamped.optimizedMonthlyCost).toBeGreaterThanOrEqual(0);
  });
});

describe('AI extraction validation', () => {
  it('6. accepts valid structured extraction JSON against the live catalog and preserves nulls', () => {
    const instruction = buildExtractionSystemInstruction(CATALOG);
    expect(instruction).toContain('openai/gpt-flagship');
    expect(instruction).toContain('vision_multimodal');

    const valid = JSON.stringify({
      name: 'Support Bot',
      provider: 'openai',
      modelId: 'openai/gpt-flagship',
      monthlyRequests: 250000,
      avgInputTokens: null,
      avgOutputTokens: null,
      taskType: 'chat',
      qualityRequirement: 'good_enough',
      repeatedPrefixPct: 60,
      batchEligiblePct: null,
      inferredFields: ['taskType'],
      missingFields: ['avgInputTokens', 'avgOutputTokens', 'batchEligiblePct'],
      notes: 'Token counts were not stated in the prompt.',
    });

    const parsed = validateExtractedOutput(valid, CATALOG);
    expect(parsed).not.toBeNull();
    expect(parsed?.provider).toBe('openai');
    expect(parsed?.modelId).toBe('openai/gpt-flagship');
    expect(parsed?.avgInputTokens).toBeNull();
    expect(parsed?.inferredFields).toContain('taskType');
  });

  it('7. rejects malformed or schema-invalid AI JSON and clears hallucinated model IDs', () => {
    expect(validateExtractedOutput('not valid json {', CATALOG)).toBeNull();
    expect(
      validateExtractedOutput(
        JSON.stringify({
          provider: 'openai',
          monthlyRequests: -50,
          inferredFields: [],
          missingFields: [],
        }),
        CATALOG
      )
    ).toBeNull();

    const hallucinated = validateExtractedOutput(
      JSON.stringify({
        provider: 'openai',
        modelId: 'openai/gpt-99-fake',
        inferredFields: [],
        missingFields: [],
      }),
      CATALOG
    );
    expect(hallucinated?.modelId).toBeNull();
    expect(hallucinated?.missingFields).toContain('modelId');
  });
});

describe('Privacy, public report serialization & email export', () => {
  it('8. excludes email, company, and private lead fields from public report output', () => {
    const report = generateCostReport([baseWorkload], CATALOG);
    const serialized = serializePublicReport({
      publicId: 'pub_test_123',
      createdAt: report.generatedAt,
      pricingVersion: report.pricingVersion,
      storageMode: 'supabase',
      report,
      workloadsInput: [baseWorkload],
      email: 'founder@secret.example',
      companyName: 'Secret Corp',
      role: 'CEO',
      spendingBand: 'over_10000',
      leads: [{ email: 'founder@secret.example' }],
    });

    const raw = JSON.stringify(serialized);
    expect(raw).not.toContain('founder@secret.example');
    expect(raw).not.toContain('Secret Corp');
    expect(raw).not.toContain('spendingBand');
    expect(raw).not.toContain('leads');
    expect(serialized.publicId).toBe('pub_test_123');
    expect(serialized.report.totals.currentMonthlyCost).toBeCloseTo(1500, 6);
  });

  it('9. builds XSS-safe HTML, plain text, mailto URL, and RFC-2822 .eml drafts', () => {
    const xssWorkload: WorkloadInput = {
      ...baseWorkload,
      name: '<script>alert("xss")</script> Ops',
    };
    const report = generateCostReport([xssWorkload], CATALOG);
    const exported = buildReportEmailExport({
      report,
      includeCommitted: false,
      shareUrl: 'https://tokengauge.example/report/abc',
      recipientEmail: 'ops@example.com\r\nBcc:evil@example.com',
    });

    expect(exported.html).not.toContain('<script>');
    expect(exported.html).toContain('&lt;script&gt;');
    expect(exported.plainText).toContain('TokenGauge — LLM Cost Analysis Report');
    expect(exported.mailtoUrl.startsWith('mailto:')).toBe(true);
    expect(exported.eml).toContain('X-Unsent: 1');
    expect(exported.eml).toContain('MIME-Version: 1.0');
    // Header injection stripped
    expect(exported.eml).not.toContain('ops@example.com\r\nBcc:');
  });
});
