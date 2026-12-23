import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentAreaUpdates, startAreaUpdate, stopAreaUpdate, UPDATE_KINDS } from './areaUpdates.js';
import { currentLiveFeatures, matchesLiveFilters, liveAreaNote } from './venueFeaturePin.js';
import { managedAreas, publishReport, readReports, reportSnapshot } from './venueReports.js';
import { rankForConditions, conditionsClause, homeConditions } from './homeConditions.js';
import { pinAccessibleName, sunPinView } from './sunPin.js';
import { isMicroclimateEntryStale } from './microclimateProvenance.js';

const now = Date.parse('2026-12-20T02:00:00Z');
const area = { id: 'court', name: 'Courtyard', kind: 'open' };
const indoor = { id: 'room', name: 'Lounge', kind: 'inside' };
const outdoor = ['sunshine', 'umbrellas', 'heaters', 'shelter'];
const updates = [...outdoor, 'aircon', 'fireplace'].reduce((list, kind) => startAreaUpdate(list, {
    kind, area: outdoor.includes(kind) ? area : indoor, minutes: 120, now,
}), []);
const snapshot = (list, at = now) => currentLiveFeatures({ test: { areaUpdates: list, source: 'venue_staff' } }, at).test;

test('rain starts while all venues are visible: stable rank, matching count, no exclusion', () => {
    const venues = [{ id: 'other' }, { id: 'test' }];
    const wet = homeConditions({ precipitation: 1 }, { sky: { rain: 'raining' } });
    const features = { test: snapshot(updates) };
    assert.deepEqual(rankForConditions(venues, wet, features), [venues[1], venues[0]]);
    assert.equal(conditionsClause(venues, wet, { rain: 'raining', features }), 'raining · 1 cosy and dry');
    assert.equal(rankForConditions(venues, null, features), venues);
    assert.equal(rankForConditions(venues, 'fair', features), venues);
    assert.equal(rankForConditions(venues, 'cold', features)[0], venues[1]);
});

test('card, list, filter and pin share every active area, separately from modelled rain', () => {
    const entry = snapshot(updates);
    assert.equal(entry.source, 'preview');
    assert.equal(entry.fireplaceOn && entry.heatersOn, true);
    assert.ok(matchesLiveFilters(entry, outdoor.map(kind => 'live-' + kind)));
    const view = sunPinView({ score: 99, skyKind: 'rain', rainKind: 'likely' });
    const pin = pinAccessibleName({ ...view, liveNote: liveAreaNote(entry) });
    assert.match(pin, /Rain likely/);
    assert.match(pin, /preview/);
    assert.equal(view.tier, 'low');
    assert.equal(sunPinView({ score: 99, skyKind: 'cloud' }).label, 'Cloudy');
    for (const { kind, area } of updates) {
        const group = pin.split('; ').find(part => part.includes(` · ${area}`));
        assert.ok(group?.includes(UPDATE_KINDS[kind].label), `${kind} is named with ${area}`);
    }
    for (const { areaId, kind } of updates) {
        const next = snapshot(stopAreaUpdate(updates, { areaId, kind }, now));
        assert.equal(next.activeKinds.length, 5);
        assert.equal(matchesLiveFilters(next, ['live-' + kind]), false);
    }
    assert.equal(snapshot(updates, now + 30 * 60000).activeKinds.includes('sunshine'), false);
    assert.equal(snapshot(updates, now + 120 * 60000), undefined);
    assert.deepEqual(currentAreaUpdates([{ ...updates[0], confirmed: false }], now), []);
});

test('reports require server confirmation, source, valid area and a current timestamp', async () => {
    const row = { ...updates.at(-1), venueId: 'v', source: 'venue_staff', confirmed: true };
    for (const patch of [{ confirmed: false }, { source: 'preview' }, { updatedAt: null }, { areaId: '' }, { areaKind: 'inside' }]) {
        assert.equal(reportSnapshot([{ ...row, ...patch }], now).v, undefined);
    }
    assert.equal(reportSnapshot([row], now - 61000).v, undefined);
    assert.equal(reportSnapshot([row], now + 30 * 60000).v, undefined);
    assert.equal(reportSnapshot([row], now).v.areaUpdates[0].kind, 'sunshine');
    const failed = { rpc: () => ({ abortSignal: () => ({ error: true }) }) };
    await assert.rejects(readReports(failed), /unavailable/);
});

test('operator client sends only approved controls and never supplies authority or timestamps', async () => {
    const calls = [];
    const client = { rpc: (name, args) => {
        calls.push([name, args]);
        return { data: [{ ...area, kinds: ['fireplace', 'sunshine'] }] };
    } };
    const [managed] = await managedAreas(client, 'venue');
    assert.deepEqual(managed.kinds, ['sunshine']);
    await assert.rejects(publishReport(client, 'venue', managed, 'fireplace', 30));
    await publishReport(client, 'venue', managed, 'sunshine', 240);
    await publishReport(client, 'venue', managed, 'sunshine', 0);
    assert.equal(calls.length, 3);
    assert.equal(calls[1][1].p_minutes, 30);
    assert.equal(calls[2][1].p_minutes, 0);
    assert.deepEqual(Object.keys(calls[1][1]).sort(), ['p_area', 'p_kind', 'p_minutes', 'p_request', 'p_venue']);
    await assert.rejects(publishReport({ rpc: () => ({ error: true }) }, 'venue', managed, 'sunshine', 30));
});

test('future-dated and stale microclimate estimates never count as current', () => {
    for (const minutes of [-61, 5]) assert.ok(isMicroclimateEntryStale({ weather_computed_at: now + minutes * 60000 }, now));
});
