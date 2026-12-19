# TokenGauge

**Understand your LLM spend. Find where to save.**

TokenGauge is a free-tier-first LLM API cost optimizer that helps developers and founders estimate monthly token spend and compare realistic savings from model selection, prompt caching, batch pricing, and intelligent routing. Every estimate is produced by a deterministic TypeScript engine backed by a verified local pricing catalog, with zero double-counting and no login or API key required for core analysis.

## Quick start

```bash
npm install
cp .env.example .env.local   # optional: leave variables blank for core calculator
npm run dev
```

Open `http://localhost:3000`. Manual workload entry, cost calculations, sample report previews, and unit tests all work with zero environment variables configured.

## Environment variables (all optional)

| Variable | Purpose | Behavior when unset |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional server-side plain-English workload extraction | Shows graceful message; manual form works fully |
| `AI_DAILY_REQUEST_LIMIT` | Daily cap for `/api/extract` (defaults to `50`) | Uses `50` requests/day |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional Supabase project URL for saved reports | Uses browser `localStorage` preview |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional public anon key for Supabase | Uses local preview |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for saving reports and private leads | Never exposed to browser; storage disabled |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | Optional transactional email delivery for report links | Link copying works; never claims email sent |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional distributed rate limiting | Falls back to in-memory per-instance limiter |
| `APP_URL` | Hosted base URL for email links and metadata | Falls back to request origin |

## Five key technical trade-offs

1. **Deterministic local catalog over live scraping:** Scraping pricing pages at runtime breaks silently and adds latency. A versioned TypeScript catalog (`lib/models/catalog.ts`) keeps math auditable, deterministic, and offline-capable at the cost of manual periodic verification.
2. **Optional zero-SDK REST adapters over heavy client SDKs:** Calling Supabase, Resend, and Upstash via native server-side `fetch()` keeps the dependency tree small and guarantees the app boots cleanly when keys are absent, trading off typed query builders.
3. **Sequential lever math over independent discounts:** Applying levers sequentially to remaining spend avoids exaggerated savings claims, even though headline savings look smaller than naive additive calculators.
4. **AI strictly for intake drafting, never for pricing:** Using Gemini (`ai.interactions.create`) solely to extract optional draft fields keeps financial math 100% reproducible and prevents hallucinated prices or totals.
5. **In-memory fallback rate limiter with optional Redis:** Single-instance memory limiting works at zero cost for student/demo deployments, though multi-region serverless scaling benefits from configuring Upstash Redis.

## Checks & tests

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Screenshots & demo

- Screenshot 1: `[Placeholder — capture landing page /]`
- Screenshot 2: `[Placeholder — capture workload analyzer /analyze]`
- Screenshot 3: `[Placeholder — capture report preview /report/preview]`
- Demo video: `[Placeholder — add link after recording]`
- Deployed URL: `[Placeholder — add Vercel/Cloud Run URL after deployment]`
