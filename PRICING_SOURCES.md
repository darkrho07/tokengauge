# Pricing Sources

TokenGauge fetches **live** model and token pricing directly from the public, zero-key **OpenRouter Models API** (`https://openrouter.ai/api/v1/models`) via `lib/models/live-catalog.ts` (server-side cached for 1 hour, refreshable via `GET /api/models?refresh=1`). No static hardcoded model prices are bundled in the app.

## What comes from the live internet feed

- All text-output models across every provider listed by OpenRouter (OpenAI, Anthropic, Google, Mistral, DeepSeek, Meta Llama, xAI, Amazon Bedrock, Qwen/Alibaba, Cohere, Groq, Fireworks, Together, NVIDIA, Microsoft, Moonshot, Z.ai, MiniMax, ByteDance, Baidu, Tencent, AI21, Perplexity, Upstage, Writer, Nous Research, and more).
- Real input/output per-token pricing converted to USD per 1,000,000 tokens.
- Real prompt-cache read and write multipliers (`input_cache_read`, `input_cache_write`) whenever published.
- Real context windows (`context_length`), max output tokens, modalities, and declared parameters (`tools`, `structured_outputs`, `reasoning`, vision input).
- Explicit `:batch` sibling variants matched to their base model for real published batch rates.

## Verified official provider batch & stacking policies

When a live model does not carry an explicit `:batch` sibling in the feed, `VERIFIED_PROVIDER_BATCH_POLICY` in `lib/models/catalog.ts` applies official published provider policies checked on **2026-12-19**:

| Provider | Batch discount | Stacks with caching? | Official source |
| :--- | :--- | :--- | :--- |
| OpenAI | 50% off async 24h | Yes | https://openai.com/api/pricing/ |
| Anthropic | 50% off async | Yes | https://claude.com/pricing |
| Google Gemini | 50% off async 24h | Yes | https://ai.google.dev/gemini-api/docs/pricing |
| Mistral AI | 50% off list price | Yes | https://mistral.ai/pricing/ |
| Amazon Bedrock | 50% off Batch Inference | **No** | https://aws.amazon.com/bedrock/pricing/ |
| Alibaba Qwen (DashScope) | 50% off Batch | **No** | https://www.alibabacloud.com/help/en/model-studio/batch-inference |
| Fireworks AI | 50% off serverless | Yes | https://docs.fireworks.ai/guides/batch-inference |
| Groq | 50% off async Batch | **No** | https://groq.com/pricing |
| xAI | Up to 20% off select Grok models | Yes | https://docs.x.ai/docs/models |
| Moonshot AI (Kimi) | ~40% off (~60% of standard) | **No** | https://platform.moonshot.ai/ |
| DeepSeek | Not offered | N/A | https://api-docs.deepseek.com/quick_start/pricing |
| Cohere | Not offered for general text | N/A | https://cohere.com/pricing |

## Caveats & honest failure behavior

- If the live OpenRouter endpoint is unreachable, TokenGauge surfaces an honest offline/error state rather than substituting fabricated or stale prices.
- Free-tier (`:free`) endpoints appear for reference when comparing current spend, but are **excluded** from automatic production recommendations so savings are never inflated to 100%.
- DeepSeek peak UTC weekday hours (01:00–04:00 & 06:00–10:00 UTC) carry 2× rates not reflected in off-peak API prices.
- Explicit context-cache storage fees (per token-hour on some providers) and regional data-residency surcharges are excluded.
