import { NextRequest, NextResponse } from 'next/server';
import { getPublicReportFromSupabase, isSupabaseConfigured } from '@/lib/supabase/server';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.length < 6 || id.length > 80 || !/^[A-Za-z0-9_-]+$/.test(id)) {
    return NextResponse.json({ ok: false, message: 'Invalid report ID.' }, { status: 400 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: 'Shared report storage is not configured in this environment.' },
      { status: 404 }
    );
  }

  const payload = await getPublicReportFromSupabase(id);
  if (!payload) {
    return NextResponse.json({ ok: false, message: 'Report not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, data: payload });
}
