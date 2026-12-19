# Tests

Automated unit tests are written with **Vitest** in `tests/tokengauge.test.ts`. To keep CI deterministic and offline-safe, tests build a catalog with `parseOpenRouterCatalog(...)` using a realistic fixture matching OpenRouter's `/api/v1/models` schema (the live app itself fetches exclusively from the internet).

## How to run

```bash
npm test
```

## Included test cases

1. **Live catalog parsing & `:batch` pairing:** Filters out non-text outputs and `~` aliases, pairs explicit `:batch` siblings to base models, and parses cache read/write multipliers.
2. **Non-stacking provider policies:** Confirms AWS Bedrock batch is flagged `stacksWithCaching: false`.
3. **16 task types:** Confirms `ALL_TASK_TYPES` exposes all 16 workload types.
4. **Current monthly cost calculation:** Verifies exact input + output token formula.
5. **Quality eligibility & `:free` exclusion:** Verifies `must_stay_frontier` blocks economy models/routing and `:free` endpoints are never auto-recommended.
6. **Prompt caching:** Verifies live read/write cache pricing produces positive savings when supported.
7. **Batch pricing & unsupported provider skip:** Verifies async batch discounts apply when supported and are skipped on DeepSeek.
8. **No double-counting & non-stacking trace:** Confirms sequential lever math matches total savings, trace steps stay continuous, committed capacity is strictly 20% of remaining post-lever spend, and non-stacking batch/cache rules are reported clearly.
9. **Capability gating & context overflow:** Verifies `vision_multimodal` requires vision, `agentic` requires tools, `extraction` requires structured outputs, and context overflows emit warnings.
10. **Safe edge cases:** Tests zero requests, missing catalog models, and percentage clamping (`180%`, `-20%`).
11. **AI extraction validation (valid & invalid):** Tests dynamic instruction generation with live models + 16 tasks, preserves missing `null` fields, rejects malformed/negative JSON, and clears hallucinated `modelId`s.
12. **Public report privacy:** Confirms `serializePublicReport` strips `email`, `companyName`, `role`, `spendingBand`, and `leads`.
13. **XSS-safe email export:** Confirms `buildReportEmailExport` escapes HTML tags, prevents CRLF header injection in `.eml` drafts, and builds valid `mailto:` URLs.
