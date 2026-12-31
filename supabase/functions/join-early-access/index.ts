/**
 * join-early-access: saves a sign-up from the /join page.
 *
 * POST { email, kind: 'guest' | 'venue', venue_name, suburb, consent: true, website }
 * Auth: Authorization: Bearer <anon key> (verify_jwt = true)
 * 200 { ok: true } | 400 invalid_signup | 413 too_large | 429 rate_limited or daily_cap | 503 unavailable
 *
 * Limits: 5 a minute and 20 an hour per client IP (held in memory, never stored),
 * and 300 saved a Melbourne day, held in the database.
 */
import { clientKey, createRateLimiter } from '../chat-sunny/limits.js';
import { JOIN_RATE_LIMITS, createJoinHandler } from './handler.js';

// limits.js types its default as fixed numbers; these are this function's own limits.
const limiter = (createRateLimiter as unknown as (limits: Record<string, number>) => ReturnType<typeof createRateLimiter>)(JOIN_RATE_LIMITS);

Deno.serve(createJoinHandler({
  rateLimiter: limiter,
  clientKey,
  getEnv: () => ({ url: Deno.env.get('SUPABASE_URL'), key: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') }),
}));
