import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryScript, loadPart } from './loadPart.js';

const page = entry => `<head><script>var a</script><script type="module" crossorigin src="${entry}"></script></head>`;
const memory = () => { const kept = new Map(); return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }; };

/** A tab running `running`, while the site serves `live` (null: it can't be reached). */
function tab({ running = '/assets/index-old.js', live = running, storage = memory() } = {}) {
    const log = { reloads: 0, asked: 0 };
    return {
        log,
        options: {
            doc: Object.assign(new EventTarget(), { querySelector: () => ({ getAttribute: () => running }) }),
            storage, retryAfterMs: 0,
            fetchPage: async () => { if (!live) throw new TypeError('Failed to fetch'); return page(live); },
            reload: () => { log.reloads += 1; },
        },
    };
}
const failing = (log, times) => async () => { log.asked += 1; if (log.asked <= times) throw new TypeError('Failed to fetch'); return 'part'; };
/** Resolves to 'waiting' when the promise hasn't settled: the page is being reloaded. */
const settled = promise => Promise.race([promise.catch(() => 'failed'), new Promise(resolve => setTimeout(resolve, 20, 'waiting'))]);

test("reads the app's first script from a page, and nothing from other text", () => {
    assert.equal(entryScript(page('/assets/index-abc.js')), '/assets/index-abc.js');
    assert.equal(entryScript('<p>Not found</p>'), null);
    assert.equal(entryScript(null), null);
});

test('a part that loads is passed on, with no other request', async () => {
    const { log, options } = tab({ live: null });
    assert.equal(await loadPart(failing(log, 0), options), 'part');
    assert.deepEqual(log, { reloads: 0, asked: 1 });
});

test('after a release, a tab left open reloads to fetch the new one', async () => {
    const { log, options } = tab({ live: '/assets/index-new.js' });
    assert.equal(await settled(loadPart(failing(log, 9), options)), 'waiting');
    assert.deepEqual(log, { reloads: 1, asked: 1 });
});

test('it reloads once per release, so a page that stays old never loops', async () => {
    const storage = memory();
    const first = tab({ live: '/assets/index-new.js', storage });
    await settled(loadPart(failing(first.log, 9), first.options));
    const second = tab({ live: '/assets/index-new.js', storage });
    assert.equal(await settled(loadPart(failing(second.log, 9), second.options)), 'failed');
    assert.deepEqual(second.log, { reloads: 0, asked: 2 });
    const next = tab({ live: '/assets/index-newer.js', storage });
    await settled(loadPart(failing(next.log, 9), next.options));
    assert.equal(next.log.reloads, 1);
});

test('a dropped connection on the current release is tried once more, without a reload', async () => {
    const healed = tab();
    assert.equal(await loadPart(failing(healed.log, 1), healed.options), 'part');
    assert.deepEqual(healed.log, { reloads: 0, asked: 2 });
    const lost = tab({ live: null });
    await assert.rejects(loadPart(failing(lost.log, 9), lost.options), /Failed to fetch/);
    assert.deepEqual(lost.log, { reloads: 0, asked: 2 });
});

test('without storage it never reloads by itself', async () => {
    const blocked = { getItem() { throw new Error('denied'); } };
    const { log, options } = tab({ live: '/assets/index-new.js', storage: blocked });
    assert.equal(await settled(loadPart(failing(log, 9), options)), 'failed');
    assert.equal(log.reloads, 0);
});

test('a stylesheet that failed is asked for again before the part', async () => {
    const order = [];
    const { options } = tab();
    const failed = element => Object.defineProperty(new Event('error'), 'target', { value: element });
    const link = { rel: 'stylesheet', cloneNode: () => ({}), replaceWith(fresh) { order.push('style'); setTimeout(() => fresh.onload()); } };
    let asked = 0;
    await loadPart(async () => {
        asked += 1;
        if (asked > 1) return order.push('part');
        options.doc.dispatchEvent(failed({ tagName: 'IMG' }));
        options.doc.dispatchEvent(failed(link));
        throw new Error('Unable to preload CSS');
    }, options);
    assert.deepEqual(order, ['style', 'part']);
});
