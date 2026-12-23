import test from 'node:test';
import assert from 'node:assert/strict';
import { createVenueLoader, fetchVenuesBrief, VENUE_BRIEF } from '../api/venues.js';
import { interpretVenueResponse } from './interpretVenueResponse.js';
import { outdoorChip } from '../utils/venueConditionChips.js';
import { deriveVenueFacing } from '../utils/scoreFromOpenMeteo.js';

function fixture(respond) {
    const calls = [];
    return {
        calls,
        from(table) {
            const call = { table };
            calls.push(call);
            return {
                select(fields) { call.fields = fields.split(','); return this; },
                order(column, options) { call.order = [column, options]; return this; },
                range(from, to) { call.range = [from, to]; return this; },
                eq(column, id) { assert.equal(column, 'id'); call.id = id; return this; },
                in(column, ids) { assert.equal(column, 'id'); call.ids = ids; return this; },
                maybeSingle() { call.single = true; return this; },
                abortSignal(signal) { call.signal = signal; return respond(call, calls.length); },
            };
        },
    };
}

test('brief pages retain order, abort signal, row shape and the room chip without room JSON', async () => {
    const signal = new AbortController().signal;
    const client = fixture(({ range: [from] }) => ({
        data: Array.from({ length: from ? 1 : 1000 }, (_, i) => ({
            id: from + i, venueName: 'Hotel', roomFacing: '90', lat: '-37.8', lng: '144.9', tags: '["Covered"]',
        })),
    }));
    const { rows } = interpretVenueResponse(await fetchVenuesBrief(client, signal));
    assert.equal(rows.length, 1001);
    assert.deepEqual(client.calls.map(c => c.range), [[0, 999], [1000, 1999]]);
    for (const call of client.calls) {
        assert.equal(call.table, 'venues');
        assert.equal(call.signal, signal);
        assert.deepEqual(call.order, ['id', { ascending: true }]);
        assert.equal(call.fields.join(','), VENUE_BRIEF);
        assert.ok(!call.fields.some(field => /^(\*|roomTypes|sun_horizon_deg|access_|hours|happyHour|data_source|source_ref)/.test(field)));
        for (const field of ['address', 'suburb', 'lat', 'lng', 'tags', 'hasCozy', 'typeLabel', 'shielding', 'image_url', 'roomFacing:roomTypes->0->>orientation']) {
            assert.ok(call.fields.includes(field), field);
        }
    }
    assert.equal(rows[0].lat, -37.8);
    assert.deepEqual(rows[0].tags, ['Covered']);
    assert.equal(outdoorChip(rows[0]).text, 'Room sun');
    assert.equal(deriveVenueFacing(rows[0]), '90');
});

test('detail reads coalesce, parse JSON, share room profiles and reset on a new catalogue', async () => {
    const client = fixture(({ id }) => ({ data: {
        id, roomTypes: '{"orientation":"E"}', happyHour: '{"start":"5pm"}',
        access_lift: false, hoursSourceUrl: 'https://hotel.example/',
    } }));
    const loader = createVenueLoader(client);
    const first = loader.loadDetails(0);
    assert.equal(loader.loadDetails('0'), first);
    const rooms = loader.loadRooms([0]);
    const data = await first;
    assert.equal(client.calls[0].single, true);
    assert.ok(client.calls[0].signal instanceof AbortSignal);
    assert.deepEqual(data.roomTypes, [{ orientation: 'E' }]);
    assert.equal((await rooms).get('0'), data.roomTypes);
    assert.equal(data.happyHour.start, '5pm');
    assert.equal(data.access_lift, false);
    assert.equal(data.hoursSourceUrl, 'https://hotel.example/');
    assert.equal(Object.hasOwn(data, 'lat'), false);
    assert.equal(await loader.loadDetails(0), data);
    assert.equal(client.calls.length, 1);
    await createVenueLoader(client).loadDetails(0);
    assert.equal(client.calls.length, 2);
});

test('late responses never supply details for another id', async () => {
    let finish;
    const client = fixture(({ id }) => id === 'a' ? new Promise(resolve => { finish = resolve; }) : { data: { id } });
    const loader = createVenueLoader(client);
    const first = loader.loadDetails('a');
    assert.equal((await loader.loadDetails('b')).id, 'b');
    finish({ data: { id: 'a' } });
    assert.equal((await first).id, 'a');
    assert.equal((await loader.loadDetails('b')).id, 'b');
    assert.equal(client.calls.length, 2);
});

test('a failure, missing venue or mismatched id is never cached', async () => {
    const client = fixture((_, n) => [
        { error: new Error('offline') }, { data: null }, { data: { id: 'other' } }, { data: { id: 'v' } },
    ][n - 1]);
    const loader = createVenueLoader(client);
    await assert.rejects(loader.loadDetails('v'), /offline/);
    await assert.rejects(loader.loadDetails('v'), /not found/);
    await assert.rejects(loader.loadDetails('v'), /not found/);
    assert.equal((await loader.loadDetails('v')).id, 'v');
});

test('room-only batches deduplicate ids, cache empty profiles and never replace detail reads', async () => {
    const client = fixture(({ ids, id }) => ({
        data: ids ? ids.map(key => ({ id: key, roomTypes: key === '2' ? [] : [{ name: key }] })) : { id, access_lift: true },
    }));
    const loader = createVenueLoader(client);
    const all = loader.loadRooms(Array.from({ length: 105 }, (_, i) => i));
    const more = loader.loadRooms([1, 1, 2]);
    assert.equal((await all).size, 105);
    assert.deepEqual((await more).get('2'), []);
    const card = loader.loadDetails(1);
    assert.equal((await card).access_lift, true);
    assert.equal((await card).roomTypes[0].name, '1');
    assert.equal(client.calls.length, 3);
    assert.deepEqual(client.calls[0].fields, ['id', 'roomTypes']);
    assert.equal(client.calls[0].ids.length, 100);
    assert.equal(client.calls[1].ids.length, 5);
    assert.ok(!client.calls[2].fields.includes('roomTypes'));
});

test('a partial reply keeps successful profiles and retries only missing ids', async () => {
    const client = fixture(({ ids }, n) => ({ data: (n === 1 ? ids.slice(1) : ids).map(id => ({ id, roomTypes: [] })) }));
    const loader = createVenueLoader(client);
    assert.deepEqual(await loader.loadRooms(['a', 'b']), new Map([['b', []]]));
    assert.equal((await loader.loadRooms(['a', 'b'])).size, 2);
    assert.deepEqual(client.calls[1].ids, ['a']);
});

test('a failed room page does not discard another page or poison the retry cache', async () => {
    const client = fixture(({ ids }, n) => n === 1 ? { error: new Error('offline') }
        : { data: ids.map(id => ({ id, roomTypes: [{ orientation: 'E' }] })) });
    const loader = createVenueLoader(client);
    const keys = Array.from({ length: 101 }, (_, i) => String(i));
    const result = await loader.loadRooms(keys);
    assert.deepEqual([...result.keys()], ['100']);
    assert.equal(result.get('100')[0].orientation, 'E');
    assert.equal((await loader.loadRooms(keys)).size, 101);
    assert.deepEqual(client.calls[2].ids, keys.slice(0, 100));
});

test('a card opened during a failed batch recovers its own profile', async () => {
    const client = fixture(({ id }) => id
        ? { data: { id, roomTypes: [{ orientation: 'N' }], access_lift: true } }
        : { error: new Error('offline') });
    const loader = createVenueLoader(client);
    const batch = loader.loadRooms(['one', 'two']);
    const detail = loader.loadDetails('one');
    assert.deepEqual([...(await batch).keys()], ['one']);
    assert.equal((await detail).access_lift, true);
    assert.ok(client.calls[1].fields.includes('roomTypes'));
    assert.equal((await loader.loadRooms(['one'])).get('one')[0].orientation, 'N');
    assert.equal(client.calls.length, 2);
});

test('a card starts immediately, notifies the list, and survives an older batch arriving late', async () => {
    let release;
    const client = fixture(({ id }) => id
        ? { data: { id, roomTypes: [{ orientation: 'E' }], access_lift: true } }
        : new Promise(resolve => { release = resolve; }));
    const loader = createVenueLoader(client);
    const snapshots = [];
    const unsubscribe = loader.subscribeRooms(() => snapshots.push(loader.getRooms()));
    const batch = loader.loadRooms(['a', 'b']);
    const card = loader.loadDetails('a');
    assert.equal(client.calls.length, 2);
    assert.ok(client.calls[1].fields.includes('roomTypes'));
    assert.equal((await card).access_lift, true);
    assert.equal(snapshots[0].get('a')[0].orientation, 'E');
    release({ data: [{ id: 'a', roomTypes: [{ orientation: 'W' }] }, { id: 'b', roomTypes: [] }] });
    const rows = await batch;
    assert.equal(rows.get('a')[0].orientation, 'E');
    assert.deepEqual(rows.get('b'), []);
    assert.equal(snapshots.length, 2);
    assert.equal(snapshots[0].has('b'), false);
    unsubscribe();
    await loader.loadDetails('c');
    assert.equal(snapshots.length, 2);
});

test('a failed card does not suppress a successful pending room lookup', async () => {
    let release;
    const client = fixture(({ id }) => id ? { error: new Error('offline') }
        : new Promise(resolve => { release = resolve; }));
    const loader = createVenueLoader(client);
    const batch = loader.loadRooms(['a']);
    const details = loader.loadDetails('a');
    assert.equal(client.calls.length, 2);
    await assert.rejects(details, /offline/);
    release({ data: [{ id: 'a', roomTypes: [{ orientation: 'N' }] }] });
    assert.equal((await batch).get('a')[0].orientation, 'N');
    assert.equal((await loader.loadRooms(['a'])).size, 1);
    assert.equal(client.calls.length, 2);
});
