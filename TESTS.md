# Tests

Automated unit tests are written with **Vitest** in `tests/tokengauge.test.ts`.

## How to run

```bash
npm test
```

## Included test cases

1. **Current monthly cost calculation:** Verifies exact input + output token formula for OpenAI `gpt-4o`.
2. **Model alternative eligibility:** Verifies `must_stay_frontier` never recommends economy models or routing, while `cheapest_that_works` unlocks lower-cost alternatives.
3. **Caching calculation:** Verifies Anthropic cache-write/read rules produce positive savings only when supported and repeated prefix > 0.
4. **Batch calculation:** Verifies 24h batch savings apply only to eligible async traffic and are skipped on providers without a Batch API (DeepSeek).
5. **No double-counting across sequential levers:** Confirms `sum(modelSelection, promptCaching, batchPricing, intelligentRouting) === baseline - optimized`, confirms `trace[i].spendAfter === trace[i+1].spendBefore`, and confirms committed capacity is strictly 20% of remaining post-lever spend.
6. **Edge cases:** Tests zero requests, unavailable enterprise-only pricing (`groq:llama-3.3-70b-versatile`), out-of-range percentage clamping (`180%`, `-20%`), and high-context pricing tiers (`claude-haiku-5.5` > 100K input tokens).
7. **AI extraction validation (valid):** Confirms valid structured JSON preserves `null` missing fields and records `inferredFields`.
8. **AI extraction validation (invalid):** Rejects malformed JSON, invalid enums, and negative numbers; nulls out hallucinated `modelId` values.
9. **Public report privacy:** Confirms `serializePublicReport` strips `email`, `companyName`, `role`, `spendingBand`, and `leads`.

## End-to-end testing (not yet added)

Playwright end-to-end specs are not yet installed in this repo to keep dependencies minimal for initial setup. Recommended smoke tests to add next: loading `/`, adding/duplicating a workload on `/analyze`, reloading to confirm `localStorage` persistence, and submitting a manual report preview.
