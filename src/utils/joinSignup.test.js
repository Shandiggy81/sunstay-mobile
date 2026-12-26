import test from 'node:test';
import assert from 'node:assert/strict';
import { joinEndpoint, readSignup, sendSignup, validateSignup } from './joinSignup.js';

const form = fields => new Map(Object.entries(fields));
const env = { VITE_JOIN_SIGNUPS: '1', VITE_SUPABASE_URL: 'https://x.supabase.co/', VITE_SUPABASE_ANON_KEY: 'anon' };

test('reads and tidies a sign-up', () => {
    assert.deepEqual(
        readSignup(form({ kind: 'venue', email: ' Sam@Example.COM ', venue: ' The  Local ', suburb: ' Windsor ', consent: 'on' })),
        { kind: 'venue', email: 'sam@example.com', venue: 'The Local', suburb: 'Windsor', consent: true, trap: '' },
    );
});

test('a guest never sends a venue name left in the hidden field', () => {
    assert.equal(readSignup(form({ kind: 'guest', venue: 'The Local' })).venue, '');
});

test('asks for an email, consent and a venue name only when needed', () => {
    const ok = { kind: 'guest', email: 'a@b.co', venue: '', consent: true };
    assert.deepEqual(validateSignup(ok), {});
    assert.deepEqual(Object.keys(validateSignup({ ...ok, kind: 'venue' })), ['venue']);
    assert.deepEqual(Object.keys(validateSignup({ ...ok, email: '', consent: false })), ['email', 'consent']);
    for (const email of ['a', 'a@b', 'a b@c.com', '@b.com']) assert.ok(validateSignup({ ...ok, email }).email, email);
});

test('sign-ups are off unless switched on and configured with a public key', () => {
    assert.equal(joinEndpoint({}), null);
    assert.equal(joinEndpoint({ ...env, VITE_JOIN_SIGNUPS: '0' }), null);
    assert.equal(joinEndpoint({ ...env, VITE_SUPABASE_ANON_KEY: 'sb_secret_x' }), null);
    assert.equal(joinEndpoint(env).url, 'https://x.supabase.co/rest/v1/early_access_signups');
});

test('reports saved only when the save worked', async () => {
    const signup = { kind: 'guest', email: 'a@b.co', venue: '', suburb: '', consent: true, trap: '' };
    const calls = [];
    const fetcher = status => async (url, options) => { calls.push(JSON.parse(options.body)); return { ok: status < 300, status }; };
    assert.equal(await sendSignup(signup, null, fetcher(201)), false);
    assert.equal(await sendSignup({ ...signup, trap: 'spam' }, joinEndpoint(env), fetcher(201)), true);
    assert.equal(calls.length, 0);
    assert.equal(await sendSignup(signup, joinEndpoint(env), fetcher(201)), true);
    assert.deepEqual(calls[0], { email: 'a@b.co', kind: 'guest', venue_name: null, suburb: null, consent: true });
    await assert.rejects(sendSignup(signup, joinEndpoint(env), fetcher(500)));
});
