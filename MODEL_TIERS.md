# Model Tiers & Placement Rationale

Quality ranks used in `lib/models/catalog.ts`:
- `3` (**Frontier**): Flagship tier suitable for `must_stay_frontier` requirements.
- `2` (**Mid-tier**): Balanced cost/capability suitable for `good_enough` requirements.
- `1` (**Economy**): Small or lightweight tier suitable for `cheapest_that_works` requirements.

These placements reflect official provider tiering and documented intended use cases—not claims that one model is universally "better" than another. Users should always evaluate candidate models against their own production test set.

## Provider tier sources

- OpenAI models: https://platform.openai.com/docs/models
- Anthropic pricing & tier descriptions: https://www.anthropic.com/pricing
- Google Gemini model pricing & tiers: https://ai.google.dev/gemini-api/docs/pricing
- Mistral AI model pricing & tiers: https://mistral.ai/pricing/
- DeepSeek API docs: https://api-docs.deepseek.com/quick_start/pricing
- Groq model catalog: https://console.groq.com/docs/models

## Key judgment notes

- **Mistral Large 3** is placed conservatively at rank `2` for most tasks (except rank `3` for classification) because newer frontier generations exist; teams migrating from frontier models should run an eval first.
- **DeepSeek V4 Pro** is placed at rank `3` for chat, classification, summarization, and code generation, and conservatively at rank `2` for RAG/Q&A and agentic loops. Check data-residency policies before routing sensitive workloads.
- **Small-tier models** (`gpt-4o-mini`, `gpt-4.1-nano`, `claude-haiku-5.5`, `gemini-2.5-flash-lite`, `mistral-small-4`, `ministral-3-8b`, `openai/gpt-oss-20b`) are generally restricted to rank `1` or `2` so they are never recommended when `must_stay_frontier` is selected.
