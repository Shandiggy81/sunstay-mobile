/**
 * The early access form at /join: reading, checking and sending a sign-up.
 * Sending stays off until VITE_JOIN_SIGNUPS is '1' and the table in
 * docs/proposals/early-access-signups.sql exists. Until then the page says
 * plainly that nothing was saved.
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
    return { url: `${url.replace(/\/+$/, '')}/rest/v1/early_access_signups`, key };
}

/** True when saved, false when sign-ups are off. Throws when the save fails. */
export async function sendSignup(signup, endpoint, fetcher = globalThis.fetch) {
    if (!endpoint) return false;
    if (signup.trap) return true; // A bot: look the same, save nothing.
    const response = await fetcher(endpoint.url, {
        method: 'POST',
        headers: { apikey: endpoint.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({
            email: signup.email,
            kind: signup.kind,
            venue_name: signup.venue || null,
            suburb: signup.suburb || null,
            consent: signup.consent,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Sign-up failed: ${response.status}`);
    return true;
}
