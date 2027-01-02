import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { contentSecurityPolicy, headersFile, inlineScripts, parseHeadersFile, securityHeaders } from './securityHeaders.js';

const directive = (policy, name) => policy.split('; ').find(part => part.startsWith(`${name} `))?.slice(name.length + 1).split(' ');
const env = { VITE_SUPABASE_URL: 'https://x.supabase.co/', VITE_SENTRY_DSN: 'https://abc123@o1.ingest.de.sentry.io/42' };

test('scripts only run from our own files, or when their hash was taken at build time', () => {
    const scripts = directive(contentSecurityPolicy({ env, scriptHashes: ['sha256-abc='] }), 'script-src');
    assert.deepEqual(scripts, ["'self'", "'wasm-unsafe-eval'", "'sha256-abc='"]);
});

test('the browser may only contact the services the app uses', () => {
    const connect = directive(contentSecurityPolicy({ env }), 'connect-src');
    for (const origin of ["'self'", 'https://api.mapbox.com', 'https://x.supabase.co', 'https://o1.ingest.de.sentry.io']) assert.ok(connect.includes(origin), origin);
    assert.ok(!connect.some(value => value === 'https:' || value === '*'));
});

test('the Sentry key and a missing or insecure address never reach the policy', () => {
    assert.ok(!contentSecurityPolicy({ env }).includes('abc123'));
    const bare = contentSecurityPolicy({ env: { VITE_SUPABASE_URL: 'http://x.supabase.co', VITE_SENTRY_DSN: 'nope' } });
    assert.ok(!/undefined|null|supabase|nope/.test(bare.replaceAll("'none'", '')));
});

test('Tomorrow.io is allowed only when its key is set', () => {
    assert.ok(!contentSecurityPolicy({ env }).includes('tomorrow.io'));
    assert.ok(contentSecurityPolicy({ env: { ...env, VITE_TOMORROW_API_KEY: 'k' } }).includes('https://api.tomorrow.io'));
});

test("Netlify's review toolbar is allowed on previews and never on the live site", () => {
    for (const context of ['deploy-preview', 'branch-deploy']) assert.deepEqual(directive(contentSecurityPolicy({ env, context }), 'frame-src'), ['https://app.netlify.com']);
    for (const context of ['production', '']) assert.ok(!contentSecurityPolicy({ env, context }).includes('netlify'));
});

test('inline scripts are found as the browser sees them, and files are not', () => {
    const html = '<script>\n var a = 1;\n</script><script type="module" crossorigin src="/a.js"></script><script> </script>';
    assert.deepEqual(inlineScripts(html), ['\n var a = 1;\n']);
});

test('the _headers file reads back as it was written', () => {
    const headers = securityHeaders({ env, scriptHashes: ['sha256-abc='] });
    const file = headersFile(headers);
    assert.ok(file.startsWith('/*\n  Content-Security-Policy: default-src'));
    assert.deepEqual(parseHeadersFile(file), headers);
});

test('no page relies on an inline event handler, which the policy blocks', () => {
    const root = new URL('../../', import.meta.url);
    const pages = readdirSync(root).filter(name => name.endsWith('.html'));
    assert.ok(pages.includes('index.html'));
    for (const name of pages) assert.doesNotMatch(readFileSync(new URL(name, root), 'utf8'), /<[^>]+\son[a-z]+\s*=/i, name);
});
