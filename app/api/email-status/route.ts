import { NextResponse } from 'next/server';
import { isResendConfigured } from '@/lib/email/resend';
import { isSupabaseConfigured } from '@/lib/supabase/server';

export async function GET() {
  return NextResponse.json({
    resendConfigured: isResendConfigured(),
    supabaseConfigured: isSupabaseConfigured(),
  });
}
