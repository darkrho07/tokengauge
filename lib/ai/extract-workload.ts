import { GoogleGenAI } from '@google/genai';
import { MODEL_CATALOG } from '@/lib/models/catalog';
import { extractedWorkloadDraftSchema } from '@/lib/validation/schemas';
import type { ExtractedWorkloadDraft } from '@/types/tokengauge';

export const EXTRACTION_SYSTEM_INSTRUCTION = `You extract structured LLM workload specifications from plain-English descriptions for a cost calculator.

Strict honesty rules:
1. Extract ONLY values explicitly stated or unambiguously implied by the user text.
2. NEVER invent, guess, or fabricate unknown numbers (monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPct, batchEligiblePct). Return null for any numeric field that is not stated.
3. Map provider and modelId strictly to one of the supported catalog entries below. If the user mentions an unsupported or unclear model, return null for modelId and mention it in notes.
4. Populate inferredFields with any field name where you mapped shorthand or made a reasonable classification (e.g., mapping "support bot" to taskType "chat", or "GPT-4o" to provider "openai").
5. Populate missingFields with every important field that returned null so the user knows to fill it in manually.
6. Never estimate costs, prices, or savings. Your output is strictly structured intake data.

Supported catalog entries (provider | modelId | displayName):
${MODEL_CATALOG.map((m) => `- ${m.provider} | ${m.modelId} | ${m.displayName}`).join('\n')}`;

const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: ['string', 'null'] },
    provider: {
      type: ['string', 'null'],
      enum: ['openai', 'anthropic', 'google', 'mistral', 'deepseek', 'groq', null],
    },
    modelId: { type: ['string', 'null'] },
    monthlyRequests: { type: ['number', 'null'] },
    avgInputTokens: { type: ['number', 'null'] },
    avgOutputTokens: { type: ['number', 'null'] },
    taskType: {
      type: ['string', 'null'],
      enum: ['chat', 'classification', 'summarization', 'code_generation', 'rag_qa', 'agentic', null],
    },
    qualityRequirement: {
      type: ['string', 'null'],
      enum: ['must_stay_frontier', 'good_enough', 'cheapest_that_works', null],
    },
    repeatedPrefixPct: { type: ['number', 'null'] },
    batchEligiblePct: { type: ['number', 'null'] },
    inferredFields: { type: 'array', items: { type: 'string' } },
    missingFields: { type: 'array', items: { type: 'string' } },
    notes: { type: ['string', 'null'] },
  },
  required: ['inferredFields', 'missingFields'],
};

export interface ExtractionResult {
  ok: true;
  draft: ExtractedWorkloadDraft;
}

export interface ExtractionError {
  ok: false;
  code: 'unconfigured' | 'quota' | 'timeout' | 'invalid_output' | 'upstream_error';
  message: string;
}

export function validateExtractedOutput(rawJsonText: string): ExtractedWorkloadDraft | null {
  try {
    const parsed: unknown = JSON.parse(rawJsonText);
    const result = extractedWorkloadDraftSchema.safeParse(parsed);
    if (!result.success) {
      return null;
    }
    const draft = result.data;
    // Double-check modelId exists under the extracted provider
    if (draft.provider && draft.modelId) {
      const exists = MODEL_CATALOG.some(
        (m) => m.provider === draft.provider && m.modelId === draft.modelId
      );
      if (!exists) {
        draft.modelId = null;
        if (!draft.missingFields.includes('modelId')) {
          draft.missingFields.push('modelId');
        }
      }
    }
    return draft;
  } catch {
    return null;
  }
}

export async function extractWorkloadWithGemini(
  description: string
): Promise<ExtractionResult | ExtractionError> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      ok: false,
      code: 'unconfigured',
      message:
        'AI extraction is not configured in this environment. Continue by filling in the manual form below.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 12000,
    },
  });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
      input: description,
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXTRACTION_RESPONSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return {
        ok: false,
        code: 'invalid_output',
        message:
          'The extraction service returned an empty response. Please enter your workload manually below.',
      };
    }

    const validated = validateExtractedOutput(rawText);
    if (!validated) {
      return {
        ok: false,
        code: 'invalid_output',
        message:
          'The extracted response did not match our validation schema. Please enter your workload manually below.',
      };
    }

    return { ok: true, draft: validated };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
      return {
        ok: false,
        code: 'quota',
        message:
          'AI extraction quota is currently exhausted. The manual calculator still works fully below.',
      };
    }
    if (lower.includes('timeout') || lower.includes('abort')) {
      return {
        ok: false,
        code: 'timeout',
        message: 'AI extraction timed out. Please try again or use the manual form below.',
      };
    }
    return {
      ok: false,
      code: 'upstream_error',
      message: 'AI extraction is temporarily unavailable. You can continue with the manual form below.',
    };
  }
}
