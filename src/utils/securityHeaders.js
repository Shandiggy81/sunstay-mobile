/**
 * The security headers every page is served with. vite.config.js writes them to
 * dist/_headers for Netlify at build time and `vite preview` sends the same file,
 * so the browser suite runs under them.
 *
 * The content security policy lists every outside host the browser may contact. A new
 * map, weather or API host called from the browser has to be added here, or it is blocked.
 */
import { MAPBOX_API_ORIGIN } from './preconnect.js';

const XWEATHER = ['https://*.xweather.com', 'https://*.aerisapi.com']; // Rain and wind maps: data and sprites.
const INLINE_SCRIPT = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;

/** The text of each inline script in a page, exactly as the browser hashes it. */
export function inlineScripts(html) {
    return [...String(html ?? '').matchAll(INLINE_SCRIPT)].map(match => match[1]).filter(text => text.trim());
}

/** The https origin of a URL, or null when it isn't one. */
function httpsOrigin(url) {
    try {
        const { protocol, origin } = new URL(url);
        return protocol === 'https:' ? origin : null;
    } catch { return null; }
}

/**
 * @param {object} options
 * @param {object} options.env The VITE_* values of this build.
 * @param {string} options.context Netlify's CONTEXT; its review toolbar is only on previews.
 * @param {string[]} options.scriptHashes `sha256-…` of each inline script in the built pages.
 */
export function contentSecurityPolicy({ env = {}, context = '', scriptHashes = [] } = {}) {
    const preview = context === 'deploy-preview' || context === 'branch-deploy';
    const connect = [
        MAPBOX_API_ORIGIN, 'https://events.mapbox.com',
        httpsOrigin(env.VITE_SUPABASE_URL),
        'https://api.open-meteo.com', 'https://air-quality-api.open-meteo.com', // When our weather function fails.
        ...XWEATHER,
        env.VITE_TOMORROW_API_KEY ? 'https://api.tomorrow.io' : null,
        httpsOrigin(env.VITE_SENTRY_DSN),
    ];
    const policy = {
        'default-src': ["'self'"],
        // Mapbox's 3D buildings are WebAssembly.
        'script-src': ["'self'", "'wasm-unsafe-eval'", ...scriptHashes.map(hash => `'${hash}'`), preview && 'https://netlify-cdp-loader.netlify.app'],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:', ...XWEATHER],
        'connect-src': ["'self'", 'blob:', ...connect], // blob: is data this page made; the wind map reads its own.
        'worker-src': ["'self'", 'blob:'],
        'child-src': ['blob:'], // Workers again, for Safari before 15.5.
        'frame-src': [preview ? 'https://app.netlify.com' : "'none'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'self'"],
    };
    return Object.entries(policy).map(([name, values]) => `${name} ${[...new Set(values.filter(Boolean))].join(' ')}`).join('; ');
}

export function securityHeaders(options) {
    return {
        'Content-Security-Policy': contentSecurityPolicy(options),
        'X-Frame-Options': 'SAMEORIGIN',
        'X-Content-Type-Options': 'nosniff',
        // Mapbox checks where a request came from when its key is locked to our address.
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()',
    };
}

/** Netlify's _headers format: a path, then one indented line per header. */
export function headersFile(headers) {
    return `/*\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`).join('\n')}\n`;
}

/** The headers in a file written by headersFile. */
export function parseHeadersFile(text) {
    return Object.fromEntries(String(text ?? '').split('\n').filter(line => /^\s+\S/.test(line)).map(line => {
        const at = line.indexOf(':');
        return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }));
}
