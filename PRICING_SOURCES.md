# Pricing Sources

All pricing entries in `lib/models/catalog.ts` were checked on **2026-12-19**. Rates are USD per 1,000,000 tokens. Entries without verifiable public self-serve pricing are explicitly marked unavailable rather than guessed.

| Provider | Model | Input / 1M | Output / 1M | Caching rule | Batch rule | Official source |
| :--- | :--- | ---: | ---: | :--- | :--- | :--- |
| OpenAI | `gpt-4o` | $2.50 | $10.00 | 50% off cached input ($1.25) | 50% off async (stacks) | https://openai.com/api/pricing/ |
| OpenAI | `gpt-4.1` | $2.00 | $8.00 | 75% off cached input ($0.50) | 50% off async (stacks) | https://openai.com/api/pricing/ |
| OpenAI | `gpt-4.1-mini` | $0.40 | $1.60 | 75% off cached input ($0.10) | 50% off async (stacks) | https://openai.com/api/pricing/ |
| OpenAI | `gpt-4o-mini` | $0.15 | $0.60 | 50% off cached input ($0.075) | 50% off async (stacks) | https://openai.com/api/pricing/ |
| OpenAI | `gpt-4.1-nano` | $0.10 | $0.40 | 75% off cached input ($0.025) | 50% off async (stacks) | https://openai.com/api/pricing/ |
| Anthropic | `claude-opus-5.5` | $4.00 | $20.00 | Write 1.25x (5-min), Read 0.05x ($0.20) | 50% off (stacks w/ cache) | https://claude.com/pricing |
| Anthropic | `claude-sonnet-5.5` | $2.00 | $10.00 | Write 1.25x (5-min), Read 0.05x ($0.10) | 50% off (stacks w/ cache) | https://claude.com/pricing |
| Anthropic | `claude-haiku-5.5` | $0.10 (≤100K) / $0.50 (>100K) | $0.50 (≤100K) / $2.50 (>100K) | Write 1.25x, Read 0.10x | 50% off (stacks w/ cache) | https://claude.com/pricing |
| Google Gemini | `gemini-2.5-pro` | $1.25 (≤200K) / $2.50 (>200K) | $10.00 (≤200K) / $15.00 (>200K) | Read 0.10x ($0.125); storage fee excluded | 50% off async | https://ai.google.dev/gemini-api/docs/pricing |
| Google Gemini | `gemini-2.5-flash` | $0.30 | $2.50 | Read 0.10x ($0.03); storage fee excluded | 50% off async | https://ai.google.dev/gemini-api/docs/pricing |
| Google Gemini | `gemini-2.5-flash-lite` | $0.10 | $0.40 | Read 0.10x ($0.01); storage fee excluded | 50% off async | https://ai.google.dev/gemini-api/docs/pricing |
| Mistral AI | `mistral-medium-3.5` | $1.50 | $7.50 | Read ~0.10x ($0.15) | 50% off async | https://mistral.ai/pricing/ |
| Mistral AI | `mistral-large-3` | $0.50 | $1.50 | Read ~0.10x ($0.05) | 50% off async | https://mistral.ai/pricing/ |
| Mistral AI | `mistral-small-4` | $0.15 | $0.60 | Read ~0.10x ($0.015) | 50% off async | https://mistral.ai/pricing/ |
| Mistral AI | `ministral-3-8b` | $0.15 | $0.15 | Unavailable (not verified) | Unavailable (not verified) | https://mistral.ai/pricing/ |
| DeepSeek | `deepseek-v4-pro` | $0.66 off-peak / $1.32 peak | $1.98 off-peak / $3.96 peak | Hit $0.022 off-peak / $0.044 peak | Not offered | https://api-docs.deepseek.com/quick_start/pricing |
| DeepSeek | `deepseek-flash` | $0.15 off-peak / $0.30 peak | $0.60 off-peak / $1.20 peak | Hit $0.003 off-peak / $0.006 peak | Not offered | https://api-docs.deepseek.com/quick_start/pricing |
| Groq | `openai/gpt-oss-120b` | $0.15 | $0.60 | 50% off cached input ($0.075) | 50% off (does NOT stack) | https://groq.com/pricing |
| Groq | `openai/gpt-oss-20b` | $0.075 | $0.30 | 50% off cached input ($0.0375) | 50% off (does NOT stack) | https://groq.com/pricing |
| Groq | `qwen/qwen3.8-27b` | $0.80 | $4.00 | Unavailable (not verified) | 50% off (preview) | https://groq.com/pricing |
| Groq | `llama-3.3-70b-versatile` | Unavailable | Unavailable | Enterprise / Contact Sales | 50% off enterprise rate | https://console.groq.com/docs/models |

## Verification caveats

- **DeepSeek peak/off-peak:** Peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday (excluding Chinese public holidays) at 2× off-peak rates. TokenGauge displays off-peak rates and emits an explicit warning on every DeepSeek analysis.
- **Google Gemini context caching:** Explicit cache storage incurs prorated token-hour charges not modeled in this estimate.
- **Mistral regional endpoints:** EU regional endpoints carry a +10% surcharge not modeled here.
- **Groq public pricing:** Meta Llama 3.3 70B and 3.1 8B transitioned to Enterprise / Contact Sales on Groq's public pricing page, so they are marked unavailable instead of carrying stale rates.
