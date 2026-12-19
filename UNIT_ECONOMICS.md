# Unit Economics (Labelled Assumptions)

> All figures below are illustrative planning assumptions for a free-tier-first student/indie deployment—not actual revenue or audited costs.

## Operating cost per 1,000 completed reports (Free-tier-first baseline)
- **Deterministic cost calculation:** ~$0.00 (runs in <1 ms on serverless CPU or locally in the browser).
- **Hosting (Vercel Hobby / Cloud Run free tier):** $0/month within hobby/free quotas; note terms for commercial use.
- **Database (Supabase free tier):** $0/month within free storage/bandwidth limits (projects may pause on inactivity).
- **Optional AI extraction (Gemini free tier / low-cost flash tier):** Assumed 30% of sessions use `/api/extract` (~600 input + ~250 output tokens). Capped by `AI_DAILY_REQUEST_LIMIT` (default `50/day`) to bound cost and quota usage.
- **Optional email delivery (Resend free tier):** $0/month within free daily/monthly sending limits.

## Key sensitivity & scaling risks
- Free tiers change limits without guarantee and should not be treated as unlimited production infrastructure.
- If a commercial product reaches **10,000 reports/day**, upgrade hosting, Supabase, and Redis/rate-limiting to paid tiers and budget for explicit AI API spend or keep manual entry as the default path.
- Potential future monetization (only if validated by real user demand): optional paid advisory reviews for teams with >$1,000/month estimated savings, or team workspaces with automated price-change monitoring.
