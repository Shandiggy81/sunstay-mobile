import test from 'node:test';
import assert from 'node:assert/strict';
import { clientKey, createRateLimiter } from '../../supabase/functions/chat-sunny/limits.js';
import { JOIN_RATE_LIMITS, createJoinHandler, parseSignup } from '../../supabase/functions/join-early-access/handler.js';

const good = { email: ' Sam@Example.com ', kind: 'guest', venue_name: null, suburb: 'Windsor', consent: true, website: '' };

function setup({ status = 200, answer = true, env = { url: 'https://x.supabase.co', key: 'service' }, fail } = {}) {
    const saved = [];
    const logs = [];
    const handle = createJoinHandler({
        rateLimiter: createRateLimiter(JOIN_RATE_LIMITS),
        clientKey,
        getEnv: () => env,
        log: (...args) => logs.push(args.join(' ')),
        fetchImpl: async (url, options) => {
            if (fail) throw fail;
            saved.push(JSON.parse(options.body));
            return new Response(JSON.stringify(answer), { status });
        },
    });
    const send = (body = good, ip = '1.1.1.1', method = 'POST') => handle(new Request('https://f/join', {
        method, headers: { 'cf-connecting-ip': ip }, ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    }));
    return { send, saved, logs };
}

test('saves a tidied sign-up', async () => {
    const { send, saved } = setup();
    assert.equal((await send()).status, 200);
    assert.deepEqual(saved, [{ p_email: 'sam@example.com', p_kind: 'guest', p_venue_name: null, p_suburb: 'Windsor' }]);
});

test('a filled trap field looks saved but is not', async () => {
    const { send, saved } = setup();
    const real = await (await send()).text();
    const res = await send({ ...good, website: 'https://spam.example' });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), real);
    assert.equal(saved.length, 1);
});

test('refuses anything the form would refuse', async () => {
    for (const bad of [null, [], { ...good, email: 'nope' }, { ...good, email: `${'a'.repeat(250)}@b.co` }, { ...good, kind: 'admin' },
        { ...good, kind: 'venue' }, { ...good, kind: 'venue', venue_name: '  ' }, { ...good, suburb: 'x'.repeat(81) },
        { ...good, consent: 'true' }, { ...good, email: ['a@b.co'] }]) {
        assert.equal(parseSignup(bad), null, JSON.stringify(bad));
    }
    const { send, saved } = setup();
    assert.equal((await send('{oops')).status, 400);
    assert.equal((await send({ ...good, consent: false })).status, 400);
    assert.equal((await send({ ...good, extra: 'x'.repeat(5000) })).status, 413);
    assert.equal((await send(good, '1.1.1.1', 'GET')).status, 405);
    assert.equal(saved.length, 0);
});

test('one client is slowed down without blocking others', async () => {
    const { send, saved } = setup();
    for (let i = 0; i < JOIN_RATE_LIMITS.perClientPerMinute; i += 1) assert.equal((await send()).status, 200);
    const blocked = await send();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('Retry-After')) > 0);
    assert.equal((await send(good, '2.2.2.2')).status, 200);
    assert.equal(saved.length, JOIN_RATE_LIMITS.perClientPerMinute + 1);
});

test('never says saved when it was not, and never logs the email', async () => {
    const cases = [
        [{ answer: false }, 429], [{ status: 404, answer: {} }, 503], [{ answer: null }, 503],
        [{ env: {} }, 503], [{ fail: new Error('sam@example.com') }, 503],
    ];
    for (const [options, status] of cases) {
        const { send, logs } = setup(options);
        assert.equal((await send()).status, status);
        assert.doesNotMatch(logs.join(), /sam@example/);
    }
});
