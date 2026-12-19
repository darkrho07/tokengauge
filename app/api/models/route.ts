import { NextRequest, NextResponse } from 'next/server';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';
import { checkRateLimit } from '@/lib/security/rate-limit';

export async function GET(req: NextRequest) {
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';

  if (forceRefresh) {
    const rate = await checkRateLimit(req, 'models-refresh', 6, 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: rate.reason ?? 'Please wait before refreshing live prices again.' },
        { status: 429 }
      );
    }
  }

  const catalog = await fetchLiveCatalog({ forceRefresh });
  return NextResponse.json(catalog, {
    status: catalog.ok ? 200 : 503,
    headers: {
      'Cache-Control': forceRefresh
        ? 'no-store'
        : 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
