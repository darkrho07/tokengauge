import { NextRequest } from 'next/server';

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInSeconds: number;
  reason?: string;
}

// Conservative in-memory fallback for single-instance / free-tier runs
// when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not configured.
const memoryCounters = new Map<string, { count: number; expiresAt: number }>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return req.headers.get('x-real-ip') || 'local';
}

async function incrementUpstash(
  key: string,
  windowSeconds: number
): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  try {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSeconds), 'NX'],
      ]),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: number }>;
    const count = data?.[0]?.result;
    return typeof count === 'number' ? count : null;
  } catch {
    return null;
  }
}

function incrementMemory(key: string, windowSeconds: number): { count: number; resetInSeconds: number } {
  const now = Date.now();
  const existing = memoryCounters.get(key);
  if (!existing || existing.expiresAt <= now) {
    const expiresAt = now + windowSeconds * 1000;
    memoryCounters.set(key, { count: 1, expiresAt });
    // Opportunistic cleanup so the map stays small
    if (memoryCounters.size > 2000) {
      for (const [k, v] of memoryCounters.entries()) {
        if (v.expiresAt <= now) memoryCounters.delete(k);
      }
    }
    return { count: 1, resetInSeconds: windowSeconds };
  }
  existing.count += 1;
  return {
    count: existing.count,
    resetInSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
  };
}

export async function checkRateLimit(
  req: NextRequest,
  bucket: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const ip = getClientIp(req);
  const key = `tg:${bucket}:${ip}`;

  const distributed = await incrementUpstash(key, windowSeconds);
  if (distributed !== null) {
    return {
      allowed: distributed <= maxRequests,
      remaining: Math.max(0, maxRequests - distributed),
      resetInSeconds: windowSeconds,
      reason: distributed > maxRequests ? 'Rate limit exceeded. Please wait before trying again.' : undefined,
    };
  }

  const mem = incrementMemory(key, windowSeconds);
  return {
    allowed: mem.count <= maxRequests,
    remaining: Math.max(0, maxRequests - mem.count),
    resetInSeconds: mem.resetInSeconds,
    reason: mem.count > maxRequests ? 'Rate limit exceeded. Please wait before trying again.' : undefined,
  };
}

export async function checkDailyAiBudget(): Promise<RateLimitResult> {
  const parsedCap = Number.parseInt(process.env.AI_DAILY_REQUEST_LIMIT ?? '', 10);
  const dailyCap = Number.isFinite(parsedCap) && parsedCap > 0 ? parsedCap : 50;
  const dateKey = new Date().toISOString().slice(0, 10);
  const key = `tg:ai-daily:${dateKey}`;
  const secondsInDay = 86400;

  const distributed = await incrementUpstash(key, secondsInDay);
  if (distributed !== null) {
    return {
      allowed: distributed <= dailyCap,
      remaining: Math.max(0, dailyCap - distributed),
      resetInSeconds: secondsInDay,
      reason:
        distributed > dailyCap
          ? `Daily AI extraction cap (${dailyCap} requests) reached. Please use the manual form below.`
          : undefined,
    };
  }

  const mem = incrementMemory(key, secondsInDay);
  return {
    allowed: mem.count <= dailyCap,
    remaining: Math.max(0, dailyCap - mem.count),
    resetInSeconds: mem.resetInSeconds,
    reason:
      mem.count > dailyCap
        ? `Daily AI extraction cap (${dailyCap} requests) reached. Please use the manual form below.`
        : undefined,
  };
}
