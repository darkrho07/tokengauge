# Model Tiers & Placement Rationale

Because TokenGauge loads models dynamically from the live OpenRouter catalog, quality ranks are derived transparently in `lib/models/catalog.ts` (`deriveTier` and `deriveQualityByTask`) instead of hardcoded per-model overrides:

- `3` (**Frontier**): Blended 3:1 input/output price >= $1.50/1M or output price >= $6.00/1M.
- `2` (**Mid-tier**): Blended price >= $0.30/1M or output price >= $1.00/1M.
- `1` (**Economy**): Lower-cost lightweight models below mid-tier thresholds.

## Task capability gating & adjustments

TokenGauge supports **16 task types** (`ALL_TASK_TYPES`): `chat`, `classification`, `extraction`, `summarization`, `code_generation`, `debugging`, `rag_qa`, `agentic`, `reasoning`, `translation`, `content_writing`, `moderation`, `sql_analytics`, `research`, `rewrite_editing`, and `vision_multimodal`.

- **Hard capability checks** in `lib/calculations/cost-engine.ts`:
  - `vision_multimodal` requires image input support (`supportsVision`).
  - `agentic` requires tool/function calling support (`supportsTools`).
  - `extraction` requires structured-output / JSON schema support (`supportsStructuredOutputs`).
- **Context window warning:** Workloads whose input + output tokens exceed a model's live `contextLength` trigger an explicit warning.
- **Free-tier guard:** `:free` endpoints are never auto-selected as production recommendations.
- **Conservative routing:** Tasks like `reasoning` (5%), `agentic` (10%), `debugging` (10%), and `code_generation` (15%) route far less sync traffic down than `classification` (45%) or `moderation` (45%).

These placements are transparent heuristics based on live price bands and declared API capabilities—always evaluate candidate models against your own production test set before migrating traffic.
