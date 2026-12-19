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

```text
You extract structured LLM workload specifications from plain-English descriptions for a cost calculator.

Strict honesty rules:
1. Extract ONLY values explicitly stated or unambiguously implied by the user text.
2. NEVER invent, guess, or fabricate unknown numbers (monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPct, batchEligiblePct). Return null for any numeric field that is not stated.
3. Map provider and modelId strictly to one of the supported catalog entries below. If the user mentions an unsupported or unclear model, return null for modelId and mention it in notes.
4. Populate inferredFields with any field name where you mapped shorthand or made a reasonable classification (e.g., mapping "support bot" to taskType "chat", or "GPT-4o" to provider "openai").
5. Populate missingFields with every important field that returned null so the user knows to fill it in manually.
6. Never estimate costs, prices, or savings. Your output is strictly structured intake data.
```

*(Followed dynamically by the `provider | modelId | displayName` list from `MODEL_CATALOG`.)*

## Output JSON schema (validated again with Zod)

```json
{
  "type": "object",
  "properties": {
    "name": { "type": ["string", "null"] },
    "provider": {
      "type": ["string", "null"],
      "enum": ["openai", "anthropic", "google", "mistral", "deepseek", "groq", null]
    },
    "modelId": { "type": ["string", "null"] },
    "monthlyRequests": { "type": ["number", "null"] },
    "avgInputTokens": { "type": ["number", "null"] },
    "avgOutputTokens": { "type": ["number", "null"] },
    "taskType": {
      "type": ["string", "null"],
      "enum": ["chat", "classification", "summarization", "code_generation", "rag_qa", "agentic", null]
    },
    "qualityRequirement": {
      "type": ["string", "null"],
      "enum": ["must_stay_frontier", "good_enough", "cheapest_that_works", null]
    },
    "repeatedPrefixPct": { "type": ["number", "null"] },
    "batchEligiblePct": { "type": ["number", "null"] },
    "inferredFields": { "type": "array", "items": { "type": "string" } },
    "missingFields": { "type": "array", "items": { "type": "string" } },
    "notes": { "type": ["string", "null"] }
  },
  "required": ["inferredFields", "missingFields"]
}
```
