# Architecture

## System diagram

```text
Browser (Next.js App Router)
  ├── /                  Landing page + live illustrative sample report
  ├── /analyze           Manual workload form (RHF + Zod + localStorage)
  │                      └── Optional plain-English intake -> POST /api/extract
  ├── /report/preview    Local report preview (localStorage or sample)
  └── /report/[id]       Public shared report (Supabase, strictly PII-free)

Server (Next.js API Routes)
  ├── POST /api/extract  Rate limit + daily cap -> Gemini adapter -> Zod check
  ├── POST /api/reports  Rate limit -> Deterministic Cost Engine -> optional Supabase
  ├── GET  /api/reports/[id]  Sanitized non-PII lookup from Supabase
  └── POST /api/leads    Rate limit -> private Supabase `leads` + optional Resend email

Core Domain (Zero AI Dependency)
  ├── lib/models/catalog.ts          Verified pricing & quality tiers (2026-12-19)
  ├── lib/calculations/cost-engine.ts Sequential non-double-counting engine
  └── lib/reports/serialize.ts       Strips email, company, role, and lead data
```

## Data flow: plain English to final report

1. User enters a plain-English description on `/analyze` and clicks **Extract workload**.
2. `POST /api/extract` validates payload size (`<= 8 KB`), description length (`<= 2,000 chars`), per-IP rate limit (`10/min`), and daily cap (`50/day`).
3. If `GEMINI_API_KEY` is configured, `lib/ai/extract-workload.ts` calls `ai.interactions.create` (`model: "gemini-helium"`, `store: false`, JSON schema). Otherwise it returns `503` and the user continues manually.
4. Response JSON is validated with `extractedWorkloadDraftSchema` (Zod). Unknown numbers remain `null`; hallucinated model IDs are nulled out and listed in `missingFields`.
5. The user reviews and edits the draft inside the multi-workload form (auto-saved to `localStorage`).
6. Submitting sends raw workloads to `POST /api/reports`. The server **always recalculates totals** deterministically—it never trusts client-calculated dollar figures.
7. If Supabase is configured, the report is saved with a random 96-bit `public_id` and redirects to `/report/[id]`. Otherwise it returns a sanitized local preview.

## Sequential order of operations (no double-counting)

For each workload:
1. **Baseline:** `((requests * avgInput / 1M) * inputRate) + ((requests * avgOutput / 1M) * outputRate)` (applies high-context tier rules where published, e.g., Claude Haiku 5.5 > 100K tokens).
2. **Model selection:** Lowest-cost catalog model meeting `MIN_QUALITY_BY_REQUIREMENT[qualityRequirement]` for `taskType`.
3. **Prompt caching:** Applied only to remaining input cost on the selected model, using `effectiveMult = hitRatio * readMult + (1 - hitRatio) * writeMult` (default conservative `hitRatio = 0.85`). Skipped if unsupported or net-negative.
4. **Batch pricing:** Applied to the user's `batchEligiblePct` share. Stacks when the provider allows (OpenAI, Anthropic, Google, Mistral); enforces non-stacking comparison on Groq.
5. **Intelligent routing:** Applied strictly to remaining **synchronous (non-batch)** spend when `selectedModel.tier !== 'small'` and `qualityRequirement !== 'must_stay_frontier'`, using transparent task-specific splits (`10%–40%`).
6. **Committed capacity (optional hypothetical 20%):** Calculated strictly as 20% of remaining spend *after* levers 1–4, displayed separately from published list pricing.

## Stack rationale

- **Next.js App Router + TypeScript strict mode:** Single repository for UI and secure server-side API routes.
- **React Hook Form + Zod:** Shared validation rules between client form and server endpoints.
- **Recharts:** Lightweight, accessible SVG chart for per-lever savings breakdown.
- **Vitest:** Fast TypeScript unit tests with zero browser setup overhead.
- **Zero-cost fallbacks:** Runs fully without external API keys or databases.

## AI cost, latency & free-tier limits

- Timeout enforced at 12 seconds (`AbortSignal`/client HTTP timeout).
- Input capped at 2,000 characters; `thinking_level: "minimal"` keeps token cost and latency low.
- Daily cap configurable via `AI_DAILY_REQUEST_LIMIT` (default `50/day`).
- Free tiers (Gemini API, Supabase, Resend, Upstash, Vercel Hobby) enforce changing quotas and are never treated as unlimited.

## Scaling to 10,000 reports/day

- **Cost calculation is CPU-only** (~0.1 ms per report in Node.js), so 10,000 reports/day (~0.12 req/sec average) fits easily on a single serverless tier.
- Enable **Upstash Redis** for shared rate limiting and daily AI budgets across serverless instances.
- Move **pricing catalog** into Supabase `model_catalog` with a short CDN/ISR cache (`revalidate: 3600`) so price updates do not require redeploys.
- Queue **email deliveries** asynchronously if Resend bursts exceed rate limits, with dead-letter retry.
