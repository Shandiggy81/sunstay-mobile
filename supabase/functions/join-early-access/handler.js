// Saves a sign-up from the /join page. The browser has no access to the table:
// this function checks the sign-up, limits how fast one client can send them, and
// saves through join_early_access, which also holds the daily cap
// (docs/proposals/early-access-signups.sql). It fails closed: until that SQL is
// applied, or if the database is down, it answers 503 and nothing is saved.
// Never log an email, a name or an IP address here.

export const MAX_BODY_CHARS = 4096;
export const RPC_TIMEOUT_MS = 8000;
// Roomy enough for a few people on one venue's Wi-Fi.
export const JOIN_RATE_LIMITS = Object.freeze({ perClientPerMinute: 5, perClientPerHour: 20, perInstancePerMinute: 60 });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reply = (body, status = 200, extra = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });

const clean = value => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

/** The tidied sign-up, or null when it breaks a rule. */
export function parseSignup(body) {
    if (!body || typeof body !== 'object') return null;
    const email = clean(body.email).toLowerCase();
    const { kind } = body;
    const venue = kind === 'venue' ? clean(body.venue_name) : '';
    const suburb = clean(body.suburb);
    if (kind !== 'guest' && kind !== 'venue') return null;
    if (email.length > 254 || !EMAIL.test(email)) return null;
    if (venue.length > 120 || suburb.length > 80 || (kind === 'venue' && !venue)) return null;
    if (body.consent !== true) return null;
    return { p_email: email, p_kind: kind, p_venue_name: venue || null, p_suburb: suburb || null };
}

export function createJoinHandler({ rateLimiter, clientKey, getEnv, fetchImpl = fetch, log = console.warn }) {
    return async function handle(req) {
        if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
        if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);

        const limit = rateLimiter.check(clientKey(req.headers));
        if (!limit.ok) return reply({ error: 'rate_limited' }, 429, { 'Retry-After': String(limit.retryAfterSec) });

        if (Number(req.headers.get('content-length')) > MAX_BODY_CHARS) return reply({ error: 'too_large' }, 413);
        let body;
        try {
            const text = await req.text();
            if (text.length > MAX_BODY_CHARS) return reply({ error: 'too_large' }, 413);
            body = JSON.parse(text);
        } catch {
            return reply({ error: 'invalid_signup' }, 400);
        }
        // A person never sees this field. Look the same to the bot and save nothing.
        if (clean(body?.website)) return reply({ ok: true });
        const signup = parseSignup(body);
        if (!signup) return reply({ error: 'invalid_signup' }, 400);

        const { url, key } = getEnv();
        if (!url || !key) return reply({ error: 'unavailable' }, 503);
        try {
            const res = await fetchImpl(`${url.replace(/\/+$/, '')}/rest/v1/rpc/join_early_access`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
                body: JSON.stringify(signup),
                signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
            });
            const accepted = res.ok ? await res.json() : null;
            // An email already on the list gets this answer too, so nobody can test who has joined.
            if (accepted === true) return reply({ ok: true });
            if (accepted === false) {
                log('[join-early-access] daily cap reached');
                return reply({ error: 'daily_cap' }, 429);
            }
            log('[join-early-access] save failed', res.status);
        } catch (error) {
            log('[join-early-access] save failed', error?.name || 'unknown');
        }
        return reply({ error: 'unavailable' }, 503);
    };
}
