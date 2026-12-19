# Prompts & Structured Output Schema

TokenGauge uses an LLM **strictly** for optional plain-English workload drafting via `POST /api/extract` (`lib/ai/extract-workload.ts`). No AI prompt is ever used for pricing, math, or savings recommendations.

## Provider & model configuration

- SDK: `@google/genai` (server-side only via `ai.interactions.create`)
- Model: `gemini-helium`
- Storage: `store: false` (user descriptions are not retained server-side)
- Thinking level: `"minimal"` (low latency & minimal token usage)
- Timeout: `12000ms`
- Max input length: `2000` characters

## System instruction

Built dynamically per request by `buildExtractionSystemInstruction(catalog)` using a compact slice (up to 80 entries across top providers) from the **live** OpenRouter model catalog and all 16 `ALL_TASK_TYPES`:

```text
You extract structured LLM workload specifications from plain-English descriptions for a cost calculator.

Strict honesty rules:
1. Extract ONLY values explicitly stated or unambiguously implied by the user text.
2. NEVER invent, guess, or fabricate unknown numbers (monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPct, batchEligiblePct). Return null for any numeric field that is not stated.
3. Map provider and modelId strictly to a matching live catalog entry below. If unsure, return null for modelId and mention it in notes.
4. Set taskType to one of: chat, classification, extraction, summarization, code_generation, debugging, rag_qa, agentic, reasoning, translation, content_writing, moderation, sql_analytics, research, rewrite_editing, vision_multimodal.
5. Populate inferredFields with any field name where you mapped shorthand or made a reasonable classification.
6. Populate missingFields with every important field that returned null so the user fills it in manually.
7. Never estimate costs, prices, or savings.
```

## Output validation

Responses are validated against `extractedWorkloadDraftSchema` (Zod v4) and cross-checked against the live catalog array. Unknown or hallucinated `modelId` values are cleared to `null` and flagged in `missingFields`.
