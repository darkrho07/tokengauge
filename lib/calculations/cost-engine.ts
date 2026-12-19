import type {
  CostReport,
  LeverTraceStep,
  ModelAlternativeOption,
  ModelCatalogEntry,
  TaskType,
  WorkloadAnalysis,
  WorkloadInput,
} from '@/types/tokengauge';
import {
  MIN_QUALITY_BY_REQUIREMENT,
  OPENROUTER_MODELS_URL,
  QUALITY_RANK_LABELS,
  getModelByProviderAndId,
} from '@/lib/models/catalog';

export const COMMITTED_CAPACITY_DISCOUNT = 0.2;

/**
 * Transparent, conservative routing shares for splitting simple queries
 * from the remaining synchronous (non-batch) traffic onto a smaller model.
 */
export const ROUTING_SHARE_BY_TASK: Record<TaskType, { share: number; reason: string }> = {
  classification: {
    share: 0.45,
    reason: 'Clear-cut classification/tagging items (~45% of sync volume) often route safely to an economy model.',
  },
  moderation: {
    share: 0.45,
    reason: 'Obvious policy/spam checks (~45% of sync volume) can pass through a lightweight screener first.',
  },
  extraction: {
    share: 0.35,
    reason: 'Clean, predictable documents (~35% of sync volume) rarely need a flagship model for JSON extraction.',
  },
  rewrite_editing: {
    share: 0.4,
    reason: 'Simple grammar and tone edits (~40% of sync volume) work well on fast small-tier models.',
  },
  translation: {
    share: 0.35,
    reason: 'Short everyday strings (~35% of sync volume) can route to a smaller multilingual model.',
  },
  chat: {
    share: 0.35,
    reason: 'FAQs and short conversational turns typically account for ~35% of synchronous chat volume.',
  },
  summarization: {
    share: 0.3,
    reason: 'Short single-document summaries (~30% of sync volume) rarely need a mid-tier or frontier model.',
  },
  rag_qa: {
    share: 0.25,
    reason: 'Direct fact-lookup Q&A (~25% of sync volume) can route to a smaller model when citations are clear.',
  },
  content_writing: {
    share: 0.25,
    reason: 'Routine short-form drafts (~25% of sync volume) can use a lower-cost model with editorial review.',
  },
  sql_analytics: {
    share: 0.2,
    reason: 'Simple single-table queries (~20% of sync volume) can route down while joins stay on the primary model.',
  },
  code_generation: {
    share: 0.15,
    reason: 'Only ~15% of code requests (boilerplate, docstrings, simple diffs) safely fit smaller models.',
  },
  research: {
    share: 0.15,
    reason: 'Only initial screening/triage steps (~15%) fit smaller models; synthesis stays on the primary model.',
  },
  vision_multimodal: {
    share: 0.15,
    reason: 'Simple OCR/captioning (~15% of sync volume) can route to a cheaper vision-capable model.',
  },
  debugging: {
    share: 0.1,
    reason: 'Debugging keeps ~90% on the primary model; only trivial syntax/log checks route down.',
  },
  agentic: {
    share: 0.1,
    reason: 'Multi-step agentic workflows keep 90% on the primary model; only ~10% of leaf sub-tasks route down.',
  },
  reasoning: {
    share: 0.05,
    reason: 'Deep reasoning keeps 95% on the primary model; only trivial lookups route down.',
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
): { inputCost: number; outputCost: number; total: number } | null {
  if (model.inputPerMillion === null || model.outputPerMillion === null) {
    return null;
  }
  const safeRequests = Math.max(0, Number.isFinite(monthlyRequests) ? monthlyRequests : 0);
  const safeInput = Math.max(0, Number.isFinite(avgInputTokens) ? avgInputTokens : 0);
  const safeOutput = Math.max(0, Number.isFinite(avgOutputTokens) ? avgOutputTokens : 0);

  const inputCost = ((safeRequests * safeInput) / 1_000_000) * model.inputPerMillion;
  const outputCost = ((safeRequests * safeOutput) / 1_000_000) * model.outputPerMillion;
  return {
    inputCost,
    outputCost,
    total: inputCost + outputCost,
  };
}

function meetsTaskCapabilities(model: ModelCatalogEntry, taskType: TaskType): boolean {
  if (taskType === 'vision_multimodal' && !model.supportsVision) return false;
  if (taskType === 'agentic' && !model.supportsTools) return false;
  if (taskType === 'extraction' && !model.supportsStructuredOutputs) return false;
  return true;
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
      `Moves from ${QUALITY_RANK_LABELS[currRank]} to ${QUALITY_RANK_LABELS[candRank]} tier; evaluate against your own prompts before switching.`
    );
  } else if (candRank > currRank) {
    notes.push(`Higher derived tier (${QUALITY_RANK_LABELS[candRank]}) than your current model.`);
  } else {
    notes.push(`Matches ${QUALITY_RANK_LABELS[currRank]} tier placement.`);
  }

  if (candidate.isFreeTier) {
    notes.push('Free-tier endpoint carries strict rate limits and is not meant for high-volume SLAs.');
  }
  if (!candidate.batch.supported) {
    notes.push('Batch discount not verified.');
  }
  if (candidate.caching.supported) {
    notes.push('Supports prompt caching.');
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
    return 'No paid monthly spend estimated for the entered usage or free-tier model.';
  }
  const parts: string[] = [];
  if (recommended.id !== current.id && leverSavings.modelSelection > 0.01) {
    parts.push(
      `switching to ${recommended.displayName} (${recommended.providerName})`
    );
  }
  if (leverSavings.promptCaching > 0.01) {
    parts.push(`caching ${Math.round(clampPct(workload.repeatedPrefixPct))}% repeated prefixes`);
  }
  if (leverSavings.batchPricing > 0.01) {
    parts.push(`batching ${Math.round(clampPct(workload.batchEligiblePct))}% async traffic`);
  }
  if (leverSavings.intelligentRouting > 0.01) {
    parts.push('routing routine sync requests to a smaller model');
  }
  if (parts.length === 0) {
    return `${current.displayName} is already the lowest-cost eligible option under your quality and capability constraints.`;
  }
  return `Estimated savings come from ${parts.join(', ')}.`;
}

export function analyzeWorkload(
  workload: WorkloadInput,
  catalog: ModelCatalogEntry[]
): WorkloadAnalysis {
  const warnings: string[] = [];
  const current = getModelByProviderAndId(catalog, workload.provider, workload.modelId);

  const repeatedPct = clampPct(workload.repeatedPrefixPct);
  const batchPct = clampPct(workload.batchEligiblePct);

  if (repeatedPct !== workload.repeatedPrefixPct) {
    warnings.push('Repeated prefix percentage was clamped to the valid 0%–100% range.');
  }
  if (batchPct !== workload.batchEligiblePct) {
    warnings.push('Batch-eligible percentage was clamped to the valid 0%–100% range.');
  }

  if (!current) {
    warnings.push(
      `Model "${workload.modelId}" was not found in the live catalog feed.`
    );
    return {
      workloadId: workload.id,
      workloadName: workload.name,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      currentProviderName: workload.provider,
      currentModelName: workload.modelId,
      currentModelId: workload.modelId,
      currentCatalogId: workload.modelId,
      currentMonthlyInputCost: 0,
      currentMonthlyOutputCost: 0,
      currentMonthlyCost: 0,
      recommendedCatalogId: workload.modelId,
      recommendedProviderName: workload.provider,
      recommendedModelName: workload.modelId,
      recommendedModelId: workload.modelId,
      optimizedMonthlyCost: 0,
      optimizedWithCommittedMonthlyCost: 0,
      monthlySavings: 0,
      monthlySavingsWithCommitted: 0,
      reason: 'Pricing is unavailable for this model in the live feed.',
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
    warnings.push(`${current.displayName} has unavailable token pricing in the live feed.`);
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
      reason: 'Live token pricing is unavailable for this model.',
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

  if (
    current.contextLength > 0 &&
    workload.avgInputTokens > current.contextLength
  ) {
    warnings.push(
      `Average input (${workload.avgInputTokens.toLocaleString()} tokens) exceeds ${current.displayName}'s context window (${current.contextLength.toLocaleString()} tokens).`
    );
  }
  if (current.provider === 'deepseek') {
    warnings.push('DeepSeek direct API applies 2× peak rates during 01:00–04:00 & 06:00–10:00 UTC Mon–Fri.');
  }

  const minRank = MIN_QUALITY_BY_REQUIREMENT[workload.qualityRequirement];

  // Filter live paid models meeting quality, capability, and context-window constraints
  // (exclude `:free` endpoints from automatic production recommendations so we don't fake $0 cost!)
  const pricedEligible = catalog
    .filter((model) => !model.isFreeTier && (model.inputPerMillion ?? 0) > 0 && (model.outputPerMillion ?? 0) > 0)
    .map((model) => {
      const rank = model.qualityByTask[workload.taskType];
      if (rank < minRank) return null;
      if (!meetsTaskCapabilities(model, workload.taskType)) return null;
      if (model.contextLength > 0 && workload.avgInputTokens > model.contextLength) {
        return null;
      }
      const costs = calcInputOutputCosts(
        model,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens
      );
      if (!costs) return null;
      return {
        model,
        rank,
        costs,
        inputPerMillion: model.inputPerMillion!,
        outputPerMillion: model.outputPerMillion!,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => {
      if (Math.abs(a.costs.total - b.costs.total) > 1e-9) {
        return a.costs.total - b.costs.total;
      }
      return b.rank - a.rank;
    });

  const topAlternatives: ModelAlternativeOption[] = pricedEligible.slice(0, 3).map((item) => ({
    catalogId: item.model.id,
    providerName: item.model.providerName,
    displayName: item.model.displayName,
    modelId: item.model.modelId,
    tier: item.model.tier,
    qualityRank: item.rank,
    contextLength: item.model.contextLength,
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
    explanation: `${current.displayName} (${current.providerName}): input $${baselineCosts.inputCost.toFixed(4)} + output $${baselineCosts.outputCost.toFixed(4)} USD/mo.`,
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
      explanation: `Switch to ${selectedModel.displayName} (${selectedModel.providerName}, ${QUALITY_RANK_LABELS[cheapestEligible.rank]} tier, meets "${workload.qualityRequirement.replaceAll('_', ' ')}").`,
    });
  } else {
    trace.push({
      lever: 'model_selection',
      label: 'Model selection',
      applicable: false,
      spendBefore: baselineCosts.total,
      savings: 0,
      spendAfter: baselineCosts.total,
      explanation: `Kept ${current.displayName}: no lower-cost paid model met your quality, capability, and context constraints.`,
    });
  }

  const selectedInputBeforeCache = remainingInputCost;
  const selectedOutputBeforeCache = remainingOutputCost;

  // --- LEVER 2: Prompt Caching ---
  let promptCachingSavings = 0;
  let cacheEffectiveFactorOnRepeated = 1;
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
        explanation: `${repeatedPct}% repeated prefix × ${Math.round(hitRatio * 100)}% hit rate (read ${readMult.toFixed(3).replace(/\.?0+$/, '')}×, write ${writeMult.toFixed(2).replace(/\.?0+$/, '')}× base input).`,
      });
    } else {
      trace.push({
        lever: 'prompt_caching',
        label: 'Prompt caching',
        applicable: false,
        spendBefore: spendBeforeCaching,
        savings: 0,
        spendAfter: spendBeforeCaching,
        explanation: 'Cache write overhead outweighs read discount at the assumed 85% hit ratio.',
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
      const syncCachedSliceCost =
        (remainingInputCost + remainingOutputCost) * batchFraction;
      const uncachedBatchSliceCost =
        (selectedInputBeforeCache + selectedOutputBeforeCache) * batchFraction * (1 - discount);

      if (uncachedBatchSliceCost < syncCachedSliceCost) {
        batchPricingSavings = syncCachedSliceCost - uncachedBatchSliceCost;
        const totalBefore = remainingInputCost + remainingOutputCost;
        const inputRatio = totalBefore > 0 ? remainingInputCost / totalBefore : 0.5;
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

  // --- LEVER 4: Intelligent Routing (strictly non-batch sync spend) ---
  let intelligentRoutingSavings = 0;
  let routingSplitSummary: string | undefined;
  const spendBeforeRouting = remainingInputCost + remainingOutputCost;
  const syncShareRemaining = Math.max(0, 1 - batchFraction);

  const syncPostCacheInput =
    selectedInputBeforeCache *
    (1 - (repeatedPct / 100) * (1 - cacheEffectiveFactorOnRepeated)) *
    syncShareRemaining;
  const syncPostCacheOutput = selectedOutputBeforeCache * syncShareRemaining;
  const syncSpendRemaining = syncPostCacheInput + syncPostCacheOutput;

  const routingRule = ROUTING_SHARE_BY_TASK[workload.taskType];
  const smallCandidates = catalog
    .filter(
      (m) =>
        m.tier === 'small' &&
        !m.isFreeTier &&
        (m.inputPerMillion ?? 0) > 0 &&
        (m.outputPerMillion ?? 0) > 0 &&
        meetsTaskCapabilities(m, workload.taskType) &&
        (m.contextLength === 0 || workload.avgInputTokens <= m.contextLength)
    )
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
      explanation: 'No lower-cost small-tier paid model matched the task capabilities.',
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
      explanation: `${routingRule.reason} Target: ${routeTarget.model.displayName} (${routeTarget.model.providerName}). Applied only to non-batch sync spend.`,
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
  catalog: ModelCatalogEntry[],
  options?: {
    includeCommittedCapacity?: boolean;
    reportId?: string;
    pricingVersion?: string;
    pricingSourceUrl?: string;
  }
): CostReport {
  const analyzed = workloads.map((w) => analyzeWorkload(w, catalog));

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

  const pricingVersion =
    options?.pricingVersion ??
    catalog[0]?.lastChecked ??
    new Date().toISOString().slice(0, 10);

  return {
    id: options?.reportId ?? 'local-preview',
    pricingVersion,
    pricingSourceUrl: options?.pricingSourceUrl ?? OPENROUTER_MODELS_URL,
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
      `Token rates, prompt-cache read/write prices, context windows, and explicit :batch prices are fetched live from the public OpenRouter Models API (${OPENROUTER_MODELS_URL}).`,
      `Prompt caching uses a conservative 85% hit-rate assumption on the repeated prefix share you enter and accounts for live cache-write multipliers when published.`,
      `Batch discounts apply only to the async (24-hour) traffic share and respect non-stacking rules (e.g., AWS Bedrock, Qwen/DashScope, Groq, and Moonshot).`,
      `Free-tier (:free) endpoints are excluded from automatic production recommendations so savings are never artificially inflated to 100%.`,
      `The 20% committed-capacity discount is a hypothetical planning assumption shown separately from published pricing.`,
    ],
    limitations: [
      `Live pricing snapshot checked ${pricingVersion}. Estimates are not guaranteed savings and can change when providers update rates.`,
      `Task quality tiers are derived conservatively from live price bands and declared API capabilities (tools, structured outputs, reasoning, vision)—always run your own evaluation set before switching production traffic.`,
      `DeepSeek direct peak UTC weekday hours (01:00–04:00 & 06:00–10:00 UTC) carry 2× rates not reflected in off-peak API prices.`,
      `Explicit context-cache storage fees (per token-hour on some providers) and regional data-residency surcharges are excluded.`,
      `Internal calculations retain full floating-point precision; currency figures are rounded for display only.`,
    ],
  };
}
