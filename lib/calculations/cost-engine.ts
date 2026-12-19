import {
  CostReport,
  LeverTraceStep,
  ModelAlternativeOption,
  ModelCatalogEntry,
  TaskType,
  WorkloadAnalysis,
  WorkloadInput,
} from '@/types/tokengauge';
import {
  MODEL_CATALOG,
  MIN_QUALITY_BY_REQUIREMENT,
  PRICING_VERSION,
  QUALITY_RANK_LABELS,
  getEffectiveUnitPrices,
  getModelByProviderAndId,
} from '@/lib/models/catalog';

export const COMMITTED_CAPACITY_DISCOUNT = 0.2;

/**
 * Transparent, conservative routing shares for splitting simple queries
 * from the remaining synchronous (non-batch) traffic onto a smaller model.
 */
export const ROUTING_SHARE_BY_TASK: Record<TaskType, { share: number; reason: string }> = {
  classification: {
    share: 0.4,
    reason: 'Routine classification/extraction prompts can often route ~40% of clear-cut items to a smaller model.',
  },
  chat: {
    share: 0.35,
    reason: 'FAQs and short conversational turns typically account for ~35% of synchronous chat volume.',
  },
  summarization: {
    share: 0.3,
    reason: 'Short, single-document summaries (~30% of sync volume) rarely need a mid-tier or frontier model.',
  },
  rag_qa: {
    share: 0.25,
    reason: 'Direct fact-lookup Q&A (~25% of sync volume) can route to a smaller model when citations are clear.',
  },
  code_generation: {
    share: 0.15,
    reason: 'Only ~15% of code requests (boilerplate, docstrings, simple diffs) safely fit smaller models.',
  },
  agentic: {
    share: 0.1,
    reason: 'Multi-step agentic workflows keep 90% on the primary model; only ~10% of leaf sub-tasks route down.',
  },
};

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function calcInputOutputCosts(
  model: ModelCatalogEntry,
  monthlyRequests: number,
  avgInputTokens: number,
  avgOutputTokens: number
): { inputCost: number; outputCost: number; total: number; usedHighContextTier: boolean } | null {
  const prices = getEffectiveUnitPrices(model, avgInputTokens);
  if (prices.inputPerMillion === null || prices.outputPerMillion === null) {
    return null;
  }
  const safeRequests = Math.max(0, Number.isFinite(monthlyRequests) ? monthlyRequests : 0);
  const safeInput = Math.max(0, Number.isFinite(avgInputTokens) ? avgInputTokens : 0);
  const safeOutput = Math.max(0, Number.isFinite(avgOutputTokens) ? avgOutputTokens : 0);

  const inputCost = ((safeRequests * safeInput) / 1_000_000) * prices.inputPerMillion;
  const outputCost = ((safeRequests * safeOutput) / 1_000_000) * prices.outputPerMillion;
  return {
    inputCost,
    outputCost,
    total: inputCost + outputCost,
    usedHighContextTier: prices.usedHighContextTier,
  };
}

function buildTradeOffNote(
  candidate: ModelCatalogEntry,
  current: ModelCatalogEntry,
  taskType: TaskType
): string {
  const candRank = candidate.qualityByTask[taskType];
  const currRank = current.qualityByTask[taskType];
  const notes: string[] = [];

  if (candidate.id === current.id) {
    notes.push('Current model baseline.');
  } else if (candRank < currRank) {
    notes.push(
      `Moves from ${QUALITY_RANK_LABELS[currRank]} to ${QUALITY_RANK_LABELS[candRank]} tier for this task; spot-check output quality before full rollout.`
    );
  } else if (candRank > currRank) {
    notes.push(`Higher quality tier (${QUALITY_RANK_LABELS[candRank]}) than your current model.`);
  } else {
    notes.push(`Matches ${QUALITY_RANK_LABELS[currRank]} tier placement for this task.`);
  }

  if (candidate.provider === 'deepseek') {
    notes.push('Off-peak price shown; peak UTC weekday windows are 2x.');
  } else if (!candidate.batch.supported) {
    notes.push('Batch API unavailable.');
  }
  if (candidate.availabilityNote) {
    notes.push(`${candidate.availabilityNote}.`);
  }

  return notes.join(' ');
}

function buildShortReason(
  workload: WorkloadInput,
  current: ModelCatalogEntry,
  recommended: ModelCatalogEntry,
  leverSavings: WorkloadAnalysis['leverSavings'],
  currentCost: number
): string {
  if (currentCost === 0) {
    return 'No monthly usage recorded yet, so there is no estimated spend to optimize.';
  }
  const parts: string[] = [];
  if (recommended.id !== current.id && leverSavings.modelSelection > 0.01) {
    parts.push(`switching to ${recommended.displayName} (fits "${workload.qualityRequirement.replaceAll('_', ' ')}")`);
  }
  if (leverSavings.promptCaching > 0.01) {
    parts.push(`caching ${Math.round(clampPct(workload.repeatedPrefixPct))}% repeated input prefixes`);
  }
  if (leverSavings.batchPricing > 0.01) {
    parts.push(`batching ${Math.round(clampPct(workload.batchEligiblePct))}% async traffic`);
  }
  if (leverSavings.intelligentRouting > 0.01) {
    parts.push('routing simple sync queries to a smaller model');
  }
  if (parts.length === 0) {
    return `${current.displayName} is already the lowest-cost eligible option under your quality and traffic constraints.`;
  }
  const summary = parts.join(', ');
  return `Estimated savings come from ${summary}.`;
}

export function analyzeWorkload(workload: WorkloadInput): WorkloadAnalysis {
  const warnings: string[] = [];
  const current = getModelByProviderAndId(workload.provider, workload.modelId);

  const repeatedPct = clampPct(workload.repeatedPrefixPct);
  const batchPct = clampPct(workload.batchEligiblePct);

  if (repeatedPct !== workload.repeatedPrefixPct) {
    warnings.push('Repeated prefix percentage was clamped to the valid 0%–100% range.');
  }
  if (batchPct !== workload.batchEligiblePct) {
    warnings.push('Batch-eligible percentage was clamped to the valid 0%–100% range.');
  }

  if (!current) {
    warnings.push(`Model "${workload.modelId}" for provider "${workload.provider}" was not found in the local catalog.`);
    return {
      workloadId: workload.id,
      workloadName: workload.name,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      currentProviderName: workload.provider,
      currentModelName: workload.modelId,
      currentModelId: workload.modelId,
      currentCatalogId: `${workload.provider}:${workload.modelId}`,
      currentMonthlyInputCost: 0,
      currentMonthlyOutputCost: 0,
      currentMonthlyCost: 0,
      recommendedCatalogId: `${workload.provider}:${workload.modelId}`,
      recommendedProviderName: workload.provider,
      recommendedModelName: workload.modelId,
      recommendedModelId: workload.modelId,
      optimizedMonthlyCost: 0,
      optimizedWithCommittedMonthlyCost: 0,
      monthlySavings: 0,
      monthlySavingsWithCommitted: 0,
      reason: 'Pricing is unavailable for this model in the local catalog.',
      warnings,
      topAlternatives: [],
      trace: [],
      leverSavings: {
        modelSelection: 0,
        promptCaching: 0,
        batchPricing: 0,
        intelligentRouting: 0,
        committedCapacity: 0,
      },
      pricingAvailable: false,
    };
  }

  const baselineCosts = calcInputOutputCosts(
    current,
    workload.monthlyRequests,
    workload.avgInputTokens,
    workload.avgOutputTokens
  );

  if (!baselineCosts) {
    warnings.push(
      `${current.displayName} does not have public self-serve pricing (${current.availabilityNote ?? 'unavailable'}).`
    );
    return {
      workloadId: workload.id,
      workloadName: workload.name,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      currentProviderName: current.providerName,
      currentModelName: current.displayName,
      currentModelId: current.modelId,
      currentCatalogId: current.id,
      currentMonthlyInputCost: 0,
      currentMonthlyOutputCost: 0,
      currentMonthlyCost: 0,
      recommendedCatalogId: current.id,
      recommendedProviderName: current.providerName,
      recommendedModelName: current.displayName,
      recommendedModelId: current.modelId,
      optimizedMonthlyCost: 0,
      optimizedWithCommittedMonthlyCost: 0,
      monthlySavings: 0,
      monthlySavingsWithCommitted: 0,
      reason: 'Public token pricing is unavailable for this model, so savings cannot be reliably calculated.',
      warnings,
      topAlternatives: [],
      trace: [],
      leverSavings: {
        modelSelection: 0,
        promptCaching: 0,
        batchPricing: 0,
        intelligentRouting: 0,
        committedCapacity: 0,
      },
      pricingAvailable: false,
    };
  }

  if (baselineCosts.usedHighContextTier && current.highContextTier) {
    warnings.push(current.highContextTier.note);
  }
  if (current.provider === 'deepseek') {
    warnings.push('DeepSeek off-peak pricing is assumed. Peak weekday UTC hours are 2x higher.');
  }

  const minRank = MIN_QUALITY_BY_REQUIREMENT[workload.qualityRequirement];

  // Build eligible model list (never violates quality requirement, must have verified public price)
  const pricedEligible = MODEL_CATALOG.map((model) => {
    const rank = model.qualityByTask[workload.taskType];
    const costs = calcInputOutputCosts(
      model,
      workload.monthlyRequests,
      workload.avgInputTokens,
      workload.avgOutputTokens
    );
    if (!costs || rank < minRank) return null;
    const unitPrices = getEffectiveUnitPrices(model, workload.avgInputTokens);
    return {
      model,
      rank,
      costs,
      inputPerMillion: unitPrices.inputPerMillion!,
      outputPerMillion: unitPrices.outputPerMillion!,
    };
  })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => {
      if (Math.abs(a.costs.total - b.costs.total) > 1e-9) {
        return a.costs.total - b.costs.total;
      }
      return b.rank - a.rank; // tie-break by higher quality rank
    });

  // Top 3 eligible options (ensure up to 3 unique options)
  const topAlternatives: ModelAlternativeOption[] = pricedEligible.slice(0, 3).map((item) => ({
    catalogId: item.model.id,
    providerName: item.model.providerName,
    displayName: item.model.displayName,
    modelId: item.model.modelId,
    tier: item.model.tier,
    qualityRank: item.rank,
    inputPerMillion: item.inputPerMillion,
    outputPerMillion: item.outputPerMillion,
    estimatedMonthlyCost: item.costs.total,
    monthlySavingsVsCurrent: Math.max(0, baselineCosts.total - item.costs.total),
    tradeOff: buildTradeOffNote(item.model, current, workload.taskType),
    pricingUrl: item.model.pricingUrl,
  }));

  const trace: LeverTraceStep[] = [];
  trace.push({
    lever: 'baseline',
    label: 'Baseline spend',
    applicable: true,
    spendBefore: baselineCosts.total,
    savings: 0,
    spendAfter: baselineCosts.total,
    explanation: `${current.displayName}: input ${baselineCosts.inputCost.toFixed(4)} + output ${baselineCosts.outputCost.toFixed(4)} USD/mo.`,
  });

  // --- LEVER 1: Model Selection ---
  const cheapestEligible = pricedEligible[0];
  let selectedModel = current;
  let remainingInputCost = baselineCosts.inputCost;
  let remainingOutputCost = baselineCosts.outputCost;
  let modelSelectionSavings = 0;

  if (
    cheapestEligible &&
    cheapestEligible.model.id !== current.id &&
    cheapestEligible.costs.total < baselineCosts.total - 1e-9
  ) {
    selectedModel = cheapestEligible.model;
    modelSelectionSavings = baselineCosts.total - cheapestEligible.costs.total;
    remainingInputCost = cheapestEligible.costs.inputCost;
    remainingOutputCost = cheapestEligible.costs.outputCost;
    trace.push({
      lever: 'model_selection',
      label: 'Model selection',
      applicable: true,
      spendBefore: baselineCosts.total,
      savings: modelSelectionSavings,
      spendAfter: remainingInputCost + remainingOutputCost,
      explanation: `Switch from ${current.displayName} to ${selectedModel.displayName} (${QUALITY_RANK_LABELS[cheapestEligible.rank]} tier, meets "${workload.qualityRequirement.replaceAll('_', ' ')}").`,
    });
  } else {
    trace.push({
      lever: 'model_selection',
      label: 'Model selection',
      applicable: false,
      spendBefore: baselineCosts.total,
      savings: 0,
      spendAfter: baselineCosts.total,
      explanation: `Kept ${current.displayName}: no lower-cost verified model meets your quality requirement.`,
    });
  }

  // Track baseline cost of selected model BEFORE caching for non-stacking batch calculation
  const selectedInputBeforeCache = remainingInputCost;
  const selectedOutputBeforeCache = remainingOutputCost;

  // --- LEVER 2: Prompt Caching ---
  let promptCachingSavings = 0;
  let cacheEffectiveFactorOnRepeated = 1; // 1 means no discount
  const spendBeforeCaching = remainingInputCost + remainingOutputCost;

  if (!selectedModel.caching.supported) {
    trace.push({
      lever: 'prompt_caching',
      label: 'Prompt caching',
      applicable: false,
      spendBefore: spendBeforeCaching,
      savings: 0,
      spendAfter: spendBeforeCaching,
      explanation: `Unavailable: ${selectedModel.caching.ruleSummary}`,
    });
  } else if (repeatedPct <= 0 || remainingInputCost <= 0) {
    trace.push({
      lever: 'prompt_caching',
      label: 'Prompt caching',
      applicable: false,
      spendBefore: spendBeforeCaching,
      savings: 0,
      spendAfter: spendBeforeCaching,
      explanation: 'No repeated input prefix specified (0%).',
    });
  } else {
    const readMult = selectedModel.caching.readMultiplier ?? 1;
    const writeMult = selectedModel.caching.writeMultiplier ?? 1;
    const hitRatio = selectedModel.caching.cacheHitRatioAssumption ?? 0.85;
    const effectiveRepeatedMult = hitRatio * readMult + (1 - hitRatio) * writeMult;

    if (effectiveRepeatedMult < 1) {
      cacheEffectiveFactorOnRepeated = effectiveRepeatedMult;
      promptCachingSavings = remainingInputCost * (repeatedPct / 100) * (1 - effectiveRepeatedMult);
      remainingInputCost -= promptCachingSavings;
      trace.push({
        lever: 'prompt_caching',
        label: 'Prompt caching',
        applicable: true,
        spendBefore: spendBeforeCaching,
        savings: promptCachingSavings,
        spendAfter: remainingInputCost + remainingOutputCost,
        explanation: `${repeatedPct}% repeated prefix × ${Math.round(hitRatio * 100)}% hit rate (read ${readMult}x, write ${writeMult}x base input).`,
      });
    } else {
      trace.push({
        lever: 'prompt_caching',
        label: 'Prompt caching',
        applicable: false,
        spendBefore: spendBeforeCaching,
        savings: 0,
        spendAfter: spendBeforeCaching,
        explanation: 'Cache write overhead outweighs read discount at the assumed hit ratio.',
      });
    }
  }

  // --- LEVER 3: Batch Pricing ---
  let batchPricingSavings = 0;
  const spendBeforeBatch = remainingInputCost + remainingOutputCost;
  const batchFraction = batchPct / 100;

  if (!selectedModel.batch.supported || !selectedModel.batch.discountFraction) {
    trace.push({
      lever: 'batch_pricing',
      label: 'Batch pricing',
      applicable: false,
      spendBefore: spendBeforeBatch,
      savings: 0,
      spendAfter: spendBeforeBatch,
      explanation: `Unavailable: ${selectedModel.batch.ruleSummary}`,
    });
  } else if (batchPct <= 0 || spendBeforeBatch <= 0) {
    trace.push({
      lever: 'batch_pricing',
      label: 'Batch pricing',
      applicable: false,
      spendBefore: spendBeforeBatch,
      savings: 0,
      spendAfter: spendBeforeBatch,
      explanation: 'No batch-eligible (24-hour async) traffic specified (0%).',
    });
  } else {
    const discount = selectedModel.batch.discountFraction;
    if (selectedModel.batch.stacksWithCaching) {
      // Stacks natively with remaining post-cache spend
      const batchInputSave = remainingInputCost * batchFraction * discount;
      const batchOutputSave = remainingOutputCost * batchFraction * discount;
      batchPricingSavings = batchInputSave + batchOutputSave;
      remainingInputCost -= batchInputSave;
      remainingOutputCost -= batchOutputSave;
      trace.push({
        lever: 'batch_pricing',
        label: 'Batch pricing',
        applicable: true,
        spendBefore: spendBeforeBatch,
        savings: batchPricingSavings,
        spendAfter: remainingInputCost + remainingOutputCost,
        explanation: `${batchPct}% async traffic receives ${Math.round(discount * 100)}% off remaining post-cache spend (stacks with caching).`,
      });
    } else {
      // Does NOT stack with caching (e.g., Groq): compare uncached-batch price vs post-cache sync price on that batch slice
      const syncCachedSliceCost =
        (remainingInputCost + remainingOutputCost) * batchFraction;
      const uncachedBatchSliceCost =
        (selectedInputBeforeCache + selectedOutputBeforeCache) * batchFraction * (1 - discount);

      if (uncachedBatchSliceCost < syncCachedSliceCost) {
        batchPricingSavings = syncCachedSliceCost - uncachedBatchSliceCost;
        const inputRatio =
          remainingInputCost + remainingOutputCost > 0
            ? remainingInputCost / (remainingInputCost + remainingOutputCost)
            : 0.5;
        remainingInputCost -= batchPricingSavings * inputRatio;
        remainingOutputCost -= batchPricingSavings * (1 - inputRatio);
        trace.push({
          lever: 'batch_pricing',
          label: 'Batch pricing',
          applicable: true,
          spendBefore: spendBeforeBatch,
          savings: batchPricingSavings,
          spendAfter: remainingInputCost + remainingOutputCost,
          explanation: `${batchPct}% async traffic moved to uncached batch (${Math.round(discount * 100)}% off base). Non-stacking rule enforced.`,
        });
      } else {
        trace.push({
          lever: 'batch_pricing',
          label: 'Batch pricing',
          applicable: false,
          spendBefore: spendBeforeBatch,
          savings: 0,
          spendAfter: spendBeforeBatch,
          explanation: 'Caching already delivers equal or lower cost than non-stacking batch on this slice.',
        });
      }
    }
  }

  // --- LEVER 4: Intelligent Routing ---
  // Applied strictly to remaining NON-BATCH synchronous spend so batch traffic is never double-counted.
  let intelligentRoutingSavings = 0;
  let routingSplitSummary: string | undefined;
  const spendBeforeRouting = remainingInputCost + remainingOutputCost;
  const syncShareRemaining = Math.max(0, 1 - batchFraction);

  // Sync-only post-cache cost before batch replaced any slice
  const syncPostCacheInput =
    selectedInputBeforeCache *
    (1 - (repeatedPct / 100) * (1 - cacheEffectiveFactorOnRepeated)) *
    syncShareRemaining;
  const syncPostCacheOutput = selectedOutputBeforeCache * syncShareRemaining;
  const syncSpendRemaining = syncPostCacheInput + syncPostCacheOutput;

  const routingRule = ROUTING_SHARE_BY_TASK[workload.taskType];
  const smallCandidates = MODEL_CATALOG.filter((m) => m.tier === 'small')
    .map((m) => ({
      model: m,
      costs: calcInputOutputCosts(
        m,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens
      ),
    }))
    .filter((x): x is { model: ModelCatalogEntry; costs: NonNullable<typeof x.costs> } => x.costs !== null)
    .sort((a, b) => a.costs.total - b.costs.total);

  const routeTarget = smallCandidates[0];
  const selectedBaselineTotal = selectedInputBeforeCache + selectedOutputBeforeCache;

  if (workload.qualityRequirement === 'must_stay_frontier') {
    trace.push({
      lever: 'intelligent_routing',
      label: 'Intelligent routing',
      applicable: false,
      spendBefore: spendBeforeRouting,
      savings: 0,
      spendAfter: spendBeforeRouting,
      explanation: 'Skipped because quality requirement is set to "Must stay frontier".',
    });
  } else if (selectedModel.tier === 'small') {
    trace.push({
      lever: 'intelligent_routing',
      label: 'Intelligent routing',
      applicable: false,
      spendBefore: spendBeforeRouting,
      savings: 0,
      spendAfter: spendBeforeRouting,
      explanation: `Already using a small-tier model (${selectedModel.displayName}).`,
    });
  } else if (syncSpendRemaining <= 0) {
    trace.push({
      lever: 'intelligent_routing',
      label: 'Intelligent routing',
      applicable: false,
      spendBefore: spendBeforeRouting,
      savings: 0,
      spendAfter: spendBeforeRouting,
      explanation: 'All traffic is marked batch-eligible; no synchronous spend remains to route.',
    });
  } else if (!routeTarget || routeTarget.costs.total >= selectedBaselineTotal - 1e-9) {
    trace.push({
      lever: 'intelligent_routing',
      label: 'Intelligent routing',
      applicable: false,
      spendBefore: spendBeforeRouting,
      savings: 0,
      spendAfter: spendBeforeRouting,
      explanation: 'No lower-cost small-tier model is available for routing.',
    });
  } else {
    const costRatio = routeTarget.costs.total / selectedBaselineTotal;
    intelligentRoutingSavings = syncSpendRemaining * routingRule.share * (1 - costRatio);
    intelligentRoutingSavings = Math.min(intelligentRoutingSavings, spendBeforeRouting);

    const routedInputShare =
      spendBeforeRouting > 0 ? remainingInputCost / spendBeforeRouting : 0.5;
    remainingInputCost -= intelligentRoutingSavings * routedInputShare;
    remainingOutputCost -= intelligentRoutingSavings * (1 - routedInputShare);

    routingSplitSummary = `${Math.round(routingRule.share * 100)}% of sync traffic → ${routeTarget.model.displayName} / ${Math.round((1 - routingRule.share) * 100)}% stays on ${selectedModel.displayName}`;

    trace.push({
      lever: 'intelligent_routing',
      label: 'Intelligent routing',
      applicable: true,
      spendBefore: spendBeforeRouting,
      savings: intelligentRoutingSavings,
      spendAfter: remainingInputCost + remainingOutputCost,
      explanation: `${routingRule.reason} Target: ${routeTarget.model.displayName}. Applied only to non-batch sync spend.`,
    });
  }

  const optimizedMonthlyCost = Math.max(0, remainingInputCost + remainingOutputCost);
  const monthlySavings = Math.max(0, baselineCosts.total - optimizedMonthlyCost);

  // --- LEVER 5: Hypothetical 20% Committed Capacity Assumption ---
  const committedCapacitySavings = optimizedMonthlyCost * COMMITTED_CAPACITY_DISCOUNT;
  const optimizedWithCommittedMonthlyCost = Math.max(
    0,
    optimizedMonthlyCost - committedCapacitySavings
  );

  trace.push({
    lever: 'committed_capacity',
    label: 'Committed capacity (20% assumption)',
    applicable: optimizedMonthlyCost > 0,
    spendBefore: optimizedMonthlyCost,
    savings: committedCapacitySavings,
    spendAfter: optimizedWithCommittedMonthlyCost,
    isHypotheticalAssumption: true,
    explanation:
      'Hypothetical flat 20% discount applied to remaining spend. Not a published provider rate; typically requires annual volume commitments.',
  });

  const leverSavings = {
    modelSelection: modelSelectionSavings,
    promptCaching: promptCachingSavings,
    batchPricing: batchPricingSavings,
    intelligentRouting: intelligentRoutingSavings,
    committedCapacity: committedCapacitySavings,
  };

  return {
    workloadId: workload.id,
    workloadName: workload.name,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    currentProviderName: current.providerName,
    currentModelName: current.displayName,
    currentModelId: current.modelId,
    currentCatalogId: current.id,
    currentMonthlyInputCost: baselineCosts.inputCost,
    currentMonthlyOutputCost: baselineCosts.outputCost,
    currentMonthlyCost: baselineCosts.total,
    recommendedCatalogId: selectedModel.id,
    recommendedProviderName: selectedModel.providerName,
    recommendedModelName: selectedModel.displayName,
    recommendedModelId: selectedModel.modelId,
    optimizedMonthlyCost,
    optimizedWithCommittedMonthlyCost,
    monthlySavings,
    monthlySavingsWithCommitted: monthlySavings + committedCapacitySavings,
    reason: buildShortReason(workload, current, selectedModel, leverSavings, baselineCosts.total),
    warnings,
    topAlternatives,
    trace,
    leverSavings,
    pricingAvailable: true,
    routingSplitSummary,
  };
}

export function generateCostReport(
  workloads: WorkloadInput[],
  options?: { includeCommittedCapacity?: boolean; reportId?: string }
): CostReport {
  const analyzed = workloads.map(analyzeWorkload);

  const currentMonthlyCost = analyzed.reduce((s, w) => s + w.currentMonthlyCost, 0);
  const optimizedMonthlyCost = analyzed.reduce((s, w) => s + w.optimizedMonthlyCost, 0);
  const optimizedWithCommittedMonthlyCost = analyzed.reduce(
    (s, w) => s + w.optimizedWithCommittedMonthlyCost,
    0
  );
  const monthlySavings = Math.max(0, currentMonthlyCost - optimizedMonthlyCost);
  const monthlySavingsWithCommitted = Math.max(
    0,
    currentMonthlyCost - optimizedWithCommittedMonthlyCost
  );

  const leverSavings = {
    modelSelection: analyzed.reduce((s, w) => s + w.leverSavings.modelSelection, 0),
    promptCaching: analyzed.reduce((s, w) => s + w.leverSavings.promptCaching, 0),
    batchPricing: analyzed.reduce((s, w) => s + w.leverSavings.batchPricing, 0),
    intelligentRouting: analyzed.reduce((s, w) => s + w.leverSavings.intelligentRouting, 0),
    committedCapacity: analyzed.reduce((s, w) => s + w.leverSavings.committedCapacity, 0),
  };

  return {
    id: options?.reportId ?? 'local-preview',
    pricingVersion: PRICING_VERSION,
    generatedAt: new Date().toISOString(),
    includeCommittedCapacity: Boolean(options?.includeCommittedCapacity),
    totals: {
      currentMonthlyCost,
      optimizedMonthlyCost,
      optimizedWithCommittedMonthlyCost,
      monthlySavings,
      annualSavings: monthlySavings * 12,
      monthlySavingsWithCommitted,
      annualSavingsWithCommitted: monthlySavingsWithCommitted * 12,
      leverSavings,
    },
    workloads: analyzed,
    assumptions: [
      `Optimization levers are applied sequentially to remaining spend: model selection → prompt caching → batch pricing → intelligent routing → optional 20% committed capacity.`,
      `Prompt caching uses a conservative 85% cache-hit assumption on the repeated prefix share you enter and includes provider write multipliers (e.g., 1.25× 5-minute TTL writes for Anthropic).`,
      `Batch discounts apply only to the async (24-hour) traffic share you enter and respect non-stacking rules (e.g., Groq does not stack batch with caching).`,
      `Intelligent routing applies only to remaining synchronous (non-batch) spend using task-specific split defaults (10%–40%) and is skipped whenever "Must stay frontier" is selected.`,
      `The 20% committed-capacity discount is a hypothetical planning assumption and is always shown separately from published provider pricing.`,
    ],
    limitations: [
      `Estimates are based on published token pricing checked on ${PRICING_VERSION} and are not guaranteed savings.`,
      `DeepSeek rates reflect off-peak pricing; peak weekday UTC hours (01:00–04:00 & 06:00–10:00 UTC Mon–Fri) are 2× higher.`,
      `Google Gemini explicit context cache storage fees (per token-hour) and Mistral EU regional endpoint surcharges (+10%) are excluded.`,
      `Model quality tiers are editorial placements based on provider tiering and task suitability — always run your own evaluation set before switching production traffic.`,
      `Internal calculations retain full floating-point precision; currency figures are rounded for display only.`,
    ],
  };
}
