import { NextRequest, NextResponse } from 'next/server';
import { extractRequestSchema } from '@/lib/validation/schemas';
import { extractWorkloadWithGemini } from '@/lib/ai/extract-workload';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';
import { checkDailyAiBudget, checkRateLimit } from '@/lib/security/rate-limit';

export const maxDuration = 20;

export async function POST(req: NextRequest) {
  const rate = await checkRateLimit(req, 'extract', 10, 60);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, code: 'rate_limit', message: rate.reason ?? 'Too many requests.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 8000) {
      return NextResponse.json(
        { ok: false, code: 'too_large', message: 'Request payload is too large.' },
        { status: 413 }
      );
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json(
      { ok: false, code: 'invalid_json', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = extractRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: 'validation_error',
        message: parsed.error.issues[0]?.message ?? 'Please enter a valid workload description.',
      },
      { status: 400 }
    );
  }

  const budget = await checkDailyAiBudget();
  if (!budget.allowed) {
    return NextResponse.json(
      { ok: false, code: 'daily_cap', message: budget.reason },
      { status: 429 }
    );
  }

  const liveCatalog = await fetchLiveCatalog();
  const result = await extractWorkloadWithGemini(
    parsed.data.description,
    liveCatalog.models
  );
  if (!result.ok) {
    const status =
      result.code === 'unconfigured'
        ? 503
        : result.code === 'quota'
          ? 429
          : result.code === 'timeout'
            ? 504
            : 502;
    return NextResponse.json(result, { status });
  }

  return NextResponse.json({
    ok: true,
    draft: result.draft,
  });
}
