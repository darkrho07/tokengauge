import type { LiveCatalogResponse, ModelCatalogEntry } from '@/types/tokengauge';
import {
  OPENROUTER_MODELS_URL,
  buildProviderList,
  parseOpenRouterCatalog,
  type RawOpenRouterModel,
} from '@/lib/models/catalog';

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface MemoryCacheEntry {
  expiresAt: number;
  response: LiveCatalogResponse;
}

let cachedCatalog: MemoryCacheEntry | null = null;

/**
 * Fetches live LLM model pricing and capabilities directly from OpenRouter's
 * public, zero-key API (`https://openrouter.ai/api/v1/models`).
 * Never returns fabricated/hardcoded fallback prices if the network call fails.
 */
export async function fetchLiveCatalog(options?: {
  forceRefresh?: boolean;
}): Promise<LiveCatalogResponse> {
  const now = Date.now();
  if (!options?.forceRefresh && cachedCatalog && cachedCatalog.expiresAt > now) {
    return cachedCatalog.response;
  }

  try {
    const res = await fetch(OPENROUTER_MODELS_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TokenGauge-Cost-Optimizer/1.0',
      },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`Live pricing API responded with HTTP ${res.status}.`);
    }

    const json = (await res.json()) as { data?: RawOpenRouterModel[] };
    const rawModels = Array.isArray(json?.data) ? json.data : [];
    const fetchedAt = new Date().toISOString();
    const models: ModelCatalogEntry[] = parseOpenRouterCatalog(rawModels, fetchedAt);

    if (models.length === 0) {
      throw new Error('Live pricing API returned zero usable text models.');
    }

    const providers = buildProviderList(models);
    const response: LiveCatalogResponse = {
      ok: true,
      source: 'OpenRouter Live Models API',
      sourceUrl: OPENROUTER_MODELS_URL,
      fetchedAt,
      totalModels: models.length,
      totalProviders: providers.length,
      providers,
      models,
    };

    cachedCatalog = {
      expiresAt: now + CACHE_TTL_MS,
      response,
    };

    return response;
  } catch (err) {
    // Serve last successful live response from memory if available (still real internet data, just stale)
    if (cachedCatalog?.response) {
      return cachedCatalog.response;
    }

    return {
      ok: false,
      source: 'OpenRouter Live Models API',
      sourceUrl: OPENROUTER_MODELS_URL,
      fetchedAt: new Date().toISOString(),
      totalModels: 0,
      totalProviders: 0,
      providers: [],
      models: [],
      error:
        err instanceof Error
          ? `Unable to load live model pricing from the internet (${err.message}).`
          : 'Unable to load live model pricing from the internet.',
    };
  }
}
