import { describe, expect, it } from 'vitest';
import { analyzeWorkload, generateCostReport } from '@/lib/calculations/cost-engine';
import { validateExtractedOutput } from '@/lib/ai/extract-workload';
import { serializePublicReport } from '@/lib/reports/serialize';
import type { WorkloadInput } from '@/types/tokengauge';

const baseWorkload: WorkloadInput = {
  id: 'w-test-1',
  name: 'Support Chat',
  provider: 'openai',
  modelId: 'gpt-4o',
  monthlyRequests: 100_000,
  avgInputTokens: 1_000,
  avgOutputTokens: 500,
  taskType: 'chat',
  qualityRequirement: 'must_stay_frontier',
  repeatedPrefixPct: 0,
  batchEligiblePct: 0,
};

describe('TokenGauge deterministic cost engine', () => {
  it('1. calculates current monthly input and output cost accurately', () => {
    const result = analyzeWorkload(baseWorkload);
    // 100k * 1000 / 1M = 100M input tokens * $2.50 = $250
    // 100k * 500 / 1M = 50M output tokens * $10.00 = $500
    expect(result.pricingAvailable).toBe(true);
    expect(result.currentMonthlyInputCost).toBeCloseTo(250, 6);
    expect(result.currentMonthlyOutputCost).toBeCloseTo(500, 6);
    expect(result.currentMonthlyCost).toBeCloseTo(750, 6);
  });

  it('2. respects quality requirement when recommending model alternatives', () => {
    const frontier = analyzeWorkload({
      ...baseWorkload,
      qualityRequirement: 'must_stay_frontier',
    });
    const economy = analyzeWorkload({
      ...baseWorkload,
      qualityRequirement: 'cheapest_that_works',
    });

    // Under frontier requirement, must never downgrade below rank 3
    expect(frontier.recommendedModelId).not.toBe('gpt-4.1-nano');
    expect(frontier.topAlternatives.every((a) => a.qualityRank === 3)).toBe(true);
    expect(frontier.leverSavings.intelligentRouting).toBe(0);

    // Under cheapest_that_works, economy model saves more than frontier alternative
    expect(economy.optimizedMonthlyCost).toBeLessThan(frontier.optimizedMonthlyCost);
  });

  it('3. applies prompt caching using provider read/write rules', () => {
    const result = analyzeWorkload({
      ...baseWorkload,
      provider: 'anthropic',
      modelId: 'claude-sonnet-5.5',
      qualityRequirement: 'must_stay_frontier',
      repeatedPrefixPct: 60,
    });

    // Baseline stays strictly Anthropic? Wait: model selection picks lowest-cost frontier model first!
    // Check caching trace step directly and verify positive savings only when supported.
    const cachingStep = result.trace.find((s) => s.lever === 'prompt_caching');
    expect(cachingStep?.applicable).toBe(true);
    expect(result.leverSavings.promptCaching).toBeGreaterThan(0);
    expect(result.optimizedMonthlyCost).toBeLessThan(result.currentMonthlyCost);
  });

  it('4. applies batch pricing only to eligible async traffic and skips unsupported models', () => {
    const batched = analyzeWorkload({
      ...baseWorkload,
      provider: 'openai',
      modelId: 'gpt-4o',
      taskType: 'rag_qa',
      qualityRequirement: 'must_stay_frontier',
      batchEligiblePct: 50,
    });
    const noBatch = analyzeWorkload({
      ...baseWorkload,
      provider: 'openai',
      modelId: 'gpt-4o',
      taskType: 'rag_qa',
      qualityRequirement: 'must_stay_frontier',
      batchEligiblePct: 0,
    });

    expect(batched.leverSavings.batchPricing).toBeGreaterThan(0);
    expect(batched.optimizedMonthlyCost).toBeLessThan(noBatch.optimizedMonthlyCost);

    // DeepSeek does not support a 24h Batch API
    const deepseekOnly = analyzeWorkload({
      ...baseWorkload,
      provider: 'deepseek',
      modelId: 'deepseek-v4-pro',
      qualityRequirement: 'must_stay_frontier',
      batchEligiblePct: 100,
    });
    const dsBatchStep = deepseekOnly.trace.find((s) => s.lever === 'batch_pricing');
    expect(dsBatchStep?.applicable).toBe(false);
    expect(deepseekOnly.leverSavings.batchPricing).toBe(0);
  });

  it('5. never double-counts savings across sequential optimization levers', () => {
    const result = analyzeWorkload({
      ...baseWorkload,
      provider: 'anthropic',
      modelId: 'claude-opus-5.5',
      qualityRequirement: 'good_enough',
      repeatedPrefixPct: 70,
      batchEligiblePct: 50,
    });

    const sumPublishedLevers =
      result.leverSavings.modelSelection +
      result.leverSavings.promptCaching +
      result.leverSavings.batchPricing +
      result.leverSavings.intelligentRouting;

    expect(sumPublishedLevers).toBeCloseTo(
      result.currentMonthlyCost - result.optimizedMonthlyCost,
      6
    );
    expect(result.optimizedMonthlyCost).toBeGreaterThanOrEqual(0);
    expect(sumPublishedLevers).toBeLessThanOrEqual(result.currentMonthlyCost + 1e-6);

    // Verify trace continuity: step[i].spendAfter === step[i+1].spendBefore
    for (let i = 0; i < result.trace.length - 1; i++) {
      expect(result.trace[i].spendAfter).toBeCloseTo(result.trace[i + 1].spendBefore, 6);
    }

    // Committed capacity is strictly 20% of remaining post-lever spend
    expect(result.leverSavings.committedCapacity).toBeCloseTo(
      result.optimizedMonthlyCost * 0.2,
      6
    );
  });

  it('handles zero requests, unavailable prices, invalid percentages, and high-context tiers safely', () => {
    const zero = analyzeWorkload({ ...baseWorkload, monthlyRequests: 0 });
    expect(zero.currentMonthlyCost).toBe(0);
    expect(zero.optimizedMonthlyCost).toBe(0);

    const unavailable = analyzeWorkload({
      ...baseWorkload,
      provider: 'groq',
      modelId: 'llama-3.3-70b-versatile',
    });
    expect(unavailable.pricingAvailable).toBe(false);
    expect(unavailable.currentMonthlyCost).toBe(0);
    expect(unavailable.monthlySavings).toBe(0);

    const clamped = analyzeWorkload({
      ...baseWorkload,
      repeatedPrefixPct: 180,
      batchEligiblePct: -20,
    });
    expect(clamped.warnings.length).toBeGreaterThanOrEqual(2);
    expect(clamped.optimizedMonthlyCost).toBeGreaterThanOrEqual(0);

    const haikuHighCtx = analyzeWorkload({
      ...baseWorkload,
      provider: 'anthropic',
      modelId: 'claude-haiku-5.5',
      avgInputTokens: 150_000,
    });
    // >100k tokens uses $0.50 in / $2.50 out
    expect(haikuHighCtx.warnings.some((w) => w.includes('100K'))).toBe(true);
    expect(haikuHighCtx.currentMonthlyInputCost).toBeCloseTo(
      ((100_000 * 150_000) / 1_000_000) * 0.5,
      4
    );
  });
});

describe('AI extraction validation', () => {
  it('6. accepts valid structured extraction JSON and preserves missing nulls', () => {
    const valid = JSON.stringify({
      name: 'Support Bot',
      provider: 'openai',
      modelId: 'gpt-4o',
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

    const parsed = validateExtractedOutput(valid);
    expect(parsed).not.toBeNull();
    expect(parsed?.provider).toBe('openai');
    expect(parsed?.avgInputTokens).toBeNull();
    expect(parsed?.inferredFields).toContain('taskType');
  });

  it('7. rejects malformed or schema-invalid AI JSON output safely', () => {
    expect(validateExtractedOutput('not valid json {')).toBeNull();
    expect(
      validateExtractedOutput(
        JSON.stringify({
          provider: 'unsupported-provider',
          monthlyRequests: -50,
          inferredFields: [],
          missingFields: [],
        })
      )
    ).toBeNull();

    // Hallucinated modelId gets nulled out and flagged as missing
    const hallucinated = validateExtractedOutput(
      JSON.stringify({
        provider: 'openai',
        modelId: 'gpt-99-fake',
        inferredFields: [],
        missingFields: [],
      })
    );
    expect(hallucinated?.modelId).toBeNull();
    expect(hallucinated?.missingFields).toContain('modelId');
  });
});

describe('Privacy & public report serialization', () => {
  it('8. excludes email, company, and private lead fields from public report output', () => {
    const report = generateCostReport([baseWorkload]);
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
    expect(serialized.report.totals.currentMonthlyCost).toBeCloseTo(750, 6);
  });
});
