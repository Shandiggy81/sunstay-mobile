/**
 * The early access form at /join: reading, checking and sending a sign-up.
 * Sending stays off until VITE_JOIN_SIGNUPS is '1'. Until then the page says
 * plainly that nothing was saved. The Edge Function join-early-access saves it
 * and holds the spam limits; the table is in docs/proposals/early-access-signups.sql.
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TIMEOUT_MS = 15000;

const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');

export function readSignup(data) {
    const kind = data.get('kind') === 'venue' ? 'venue' : 'guest';
    return {
        kind,
        email: clean(data.get('email')).toLowerCase(),
        // A venue name typed before switching back to "A guest" is not sent.
        venue: kind === 'venue' ? clean(data.get('venue')) : '',
        suburb: clean(data.get('suburb')),
        consent: data.get('consent') === 'on',
        trap: clean(data.get('website')),
    };
}

export function validateSignup({ kind, email, venue, consent }) {
    const errors = {};
    if (kind === 'venue' && !venue) errors.venue = "Enter your venue's name.";
    if (!email) errors.email = 'Enter your email address.';
    else if (!EMAIL.test(email)) errors.email = 'Check your email address, like name@example.com.';
    if (!consent) errors.consent = 'Tick the box so we can email you.';
    return errors;
}

/** Where sign-ups go, or null while they are switched off. */
export function joinEndpoint(env = {}) {
    const { VITE_JOIN_SIGNUPS, VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = env;
    if (VITE_JOIN_SIGNUPS !== '1' || !url || !key || key.startsWith('sb_secret_')) return null;
    return { url: `${url.replace(/\/+$/, '')}/functions/v1/join-early-access`, key };
}

/** True when saved, false when sign-ups are off. Throws when the save fails. */
export async function sendSignup(signup, endpoint, fetcher = globalThis.fetch) {
    if (!endpoint) return false;
    const response = await fetcher(endpoint.url, {
        method: 'POST',
        headers: { apikey: endpoint.key, Authorization: `Bearer ${endpoint.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: signup.email,
            kind: signup.kind,
            venue_name: signup.venue || null,
            suburb: signup.suburb || null,
            consent: signup.consent,
            website: signup.trap, // Filled in only by bots; the function saves nothing then.
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw Object.assign(new Error(`Sign-up failed: ${response.status}`), { status: response.status });
    return true;
}
