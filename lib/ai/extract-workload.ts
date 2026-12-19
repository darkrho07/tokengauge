import { GoogleGenAI } from '@google/genai';
import { ALL_TASK_TYPES } from '@/lib/models/catalog';
import { extractedWorkloadDraftSchema } from '@/lib/validation/schemas';
import type { ExtractedWorkloadDraft, ModelCatalogEntry } from '@/types/tokengauge';

export function buildExtractionSystemInstruction(catalog: ModelCatalogEntry[]): string {
  // Include a compact representative slice of live models (prioritizing top providers)
  // so the extraction prompt stays fast and within free-tier token budgets.
  const priorityProviders = [
    'openai',
    'anthropic',
    'google',
    'mistralai',
    'deepseek',
    'x-ai',
    'meta-llama',
    'amazon',
    'qwen',
    'cohere',
    'groq',
    'fireworks',
    'perplexity',
    'moonshotai',
    'z-ai',
  ];
  const sampleModels: ModelCatalogEntry[] = [];
  for (const p of priorityProviders) {
    sampleModels.push(...catalog.filter((m) => m.provider === p).slice(0, 6));
  }
  const unique = Array.from(new Map(sampleModels.map((m) => [m.id, m])).values()).slice(0, 80);

  return `You extract structured LLM workload specifications from plain-English descriptions for a cost calculator.

Strict honesty rules:
1. Extract ONLY values explicitly stated or unambiguously implied by the user text.
2. NEVER invent, guess, or fabricate unknown numbers (monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPct, batchEligiblePct). Return null for any numeric field that is not stated.
3. Map provider and modelId strictly to a matching live catalog entry below. If unsure, return null for modelId and mention it in notes.
4. Set taskType to one of: ${ALL_TASK_TYPES.join(', ')}.
5. Populate inferredFields with any field name where you mapped shorthand or made a reasonable classification.
6. Populate missingFields with every important field that returned null so the user fills it in manually.
7. Never estimate costs, prices, or savings.

Live catalog subset (provider | modelId | displayName):
${unique.map((m) => `- ${m.provider} | ${m.modelId} | ${m.displayName}`).join('\n')}`;
}

const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: ['string', 'null'] },
    provider: { type: ['string', 'null'] },
    modelId: { type: ['string', 'null'] },
    monthlyRequests: { type: ['number', 'null'] },
    avgInputTokens: { type: ['number', 'null'] },
    avgOutputTokens: { type: ['number', 'null'] },
    taskType: {
      type: ['string', 'null'],
      enum: [...ALL_TASK_TYPES, null],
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

export function validateExtractedOutput(
  rawJsonText: string,
  catalog?: ModelCatalogEntry[]
): ExtractedWorkloadDraft | null {
  try {
    const parsed: unknown = JSON.parse(rawJsonText);
    const result = extractedWorkloadDraftSchema.safeParse(parsed);
    if (!result.success) {
      return null;
    }
    const draft = result.data;
    if (catalog && catalog.length > 0) {
      if (draft.modelId) {
        const match = catalog.find(
          (m) =>
            m.modelId === draft.modelId ||
            m.modelId.toLowerCase().endsWith(`/${draft.modelId!.toLowerCase()}`)
        );
        if (match) {
          draft.provider = match.provider;
          draft.modelId = match.modelId;
        } else {
          draft.modelId = null;
          if (!draft.missingFields.includes('modelId')) {
            draft.missingFields.push('modelId');
          }
        }
      } else if (draft.provider && !catalog.some((m) => m.provider === draft.provider)) {
        draft.provider = null;
      }
    }
    return draft;
  } catch {
    return null;
  }
}

export async function extractWorkloadWithGemini(
  description: string,
  catalog: ModelCatalogEntry[]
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
      system_instruction: buildExtractionSystemInstruction(catalog),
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

    const validated = validateExtractedOutput(rawText, catalog);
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
