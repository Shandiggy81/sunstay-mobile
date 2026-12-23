import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    AREA_UPDATE_SOURCE, DEFAULT_UPDATE_MINUTES, UPDATE_KINDS, areaUpdateLine, areaUpdateTimes, clockTime, currentAreaUpdates,
    fitUpdatesToAreas, nextAreaUpdateEnd, sanitiseAreaUpdate, startAreaUpdate, stopAreaUpdate, updateKindsForArea, updateLengthLabel, warmthFromUpdates,
} from './areaUpdates.js';

// 3:05pm in Melbourne (AEDT, UTC+11) on 22 Dec 2026.
const NOW = Date.UTC(2026, 11, 22, 4, 5);
const terrace = { id: 'outside', name: 'Covered terrace', kind: 'covered' };
const mainRoom = { id: 'inside', name: 'Main room', kind: 'inside' };
const MIN = 60000;

describe('area update catalogue', () => {
    it('offers each kind of area only what it can have', () => {
        assert.deepEqual(updateKindsForArea('inside'), ['aircon', 'fireplace']);
        assert.deepEqual(updateKindsForArea('covered'), ['heaters', 'blinds', 'sunshine', 'shelter']);
        assert.deepEqual(updateKindsForArea('open'), ['heaters', 'umbrellas', 'firepit', 'sunshine', 'shelter']);
        assert.deepEqual(updateKindsForArea('roof'), []);
        assert.equal(UPDATE_KINDS.aircon.label, 'Air con on');
    });
    it('says lengths in words', () => {
        assert.equal(updateLengthLabel(30), '30 minutes');
        assert.equal(updateLengthLabel(60), '1 hour');
        assert.equal(updateLengthLabel(240), '4 hours');
    });
});

describe('starting and stopping updates', () => {
    it('one tap starts an update for two hours by default, stamped now', () => {
        const [update] = startAreaUpdate([], { area: terrace, kind: 'heaters', now: NOW });
        assert.deepEqual(update, { areaId: 'outside', area: 'Covered terrace', areaKind: 'covered', kind: 'heaters',
            updatedAt: '2026-12-22T04:05:00.000Z', expiresAt: '2026-12-22T06:05:00.000Z' });
        assert.equal(DEFAULT_UPDATE_MINUTES, 120);
        const short = startAreaUpdate([], { area: terrace, kind: 'heaters', minutes: 30, now: NOW });
        assert.equal(short[0].expiresAt, '2026-12-22T04:35:00.000Z');
        // An unoffered length falls back to the default rather than running all night.
        assert.equal(startAreaUpdate([], { area: terrace, kind: 'heaters', minutes: 600, now: NOW })[0].expiresAt, '2026-12-22T06:05:00.000Z');
    });
    it('tapping again restarts that area’s update and leaves the others', () => {
        let list = startAreaUpdate([], { area: terrace, kind: 'heaters', now: NOW });
        list = startAreaUpdate(list, { area: mainRoom, kind: 'aircon', now: NOW + MIN });
        list = startAreaUpdate(list, { area: terrace, kind: 'heaters', minutes: 60, now: NOW + 10 * MIN });
        assert.deepEqual(list.map(update => [update.areaId, update.kind]), [['outside', 'heaters'], ['inside', 'aircon']]);
        assert.equal(list[0].expiresAt, '2026-12-22T05:15:00.000Z');
        assert.deepEqual(stopAreaUpdate(list, { areaId: 'outside', kind: 'heaters' }, NOW + 11 * MIN).map(update => update.kind), ['aircon']);
    });
    it('an area can’t report what it doesn’t have', () => {
        assert.deepEqual(startAreaUpdate([], { area: mainRoom, kind: 'umbrellas', now: NOW }), []);
        assert.deepEqual(startAreaUpdate([], { area: null, kind: 'heaters', now: NOW }), []);
    });
});

describe('what counts as running now', () => {
    const list = startAreaUpdate(startAreaUpdate([], { area: terrace, kind: 'heaters', minutes: 30, now: NOW }),
        { area: mainRoom, kind: 'fireplace', minutes: 120, now: NOW });
    it('drops an update the moment it ends', () => {
        assert.equal(currentAreaUpdates(list, NOW + 29 * MIN).length, 2);
        assert.deepEqual(currentAreaUpdates(list, NOW + 30 * MIN).map(update => update.kind), ['fireplace']);
        assert.deepEqual(currentAreaUpdates(list, NOW + 120 * MIN), []);
    });
    it('says when the next one ends', () => {
        assert.equal(nextAreaUpdateEnd(list, NOW + 10 * MIN), 20 * MIN);
        assert.equal(nextAreaUpdateEnd(list, NOW + 40 * MIN), 80 * MIN);
        assert.equal(nextAreaUpdateEnd(list, NOW + 3 * 60 * MIN), null);
    });
    it('turns warmth on for the map pin and list rows, never air con or umbrellas', () => {
        assert.deepEqual(warmthFromUpdates(currentAreaUpdates(list, NOW)), { heatersOn: true, fireplaceOn: true });
        const cool = startAreaUpdate([], { area: mainRoom, kind: 'aircon', now: NOW });
        assert.deepEqual(warmthFromUpdates(cool), { heatersOn: false, fireplaceOn: false });
        const firepit = startAreaUpdate([], { area: { id: 'g', name: 'Garden', kind: 'open' }, kind: 'firepit', now: NOW });
        assert.deepEqual(warmthFromUpdates(firepit), { heatersOn: false, fireplaceOn: true });
    });
    it('cleans what storage hands back', () => {
        const good = list.find(update => update.kind === 'heaters');
        assert.equal(sanitiseAreaUpdate(null), null);
        assert.equal(sanitiseAreaUpdate({ ...good, kind: 'disco' }), null);
        assert.equal(sanitiseAreaUpdate({ ...good, areaKind: 'inside' }), null, 'heaters aren’t an indoor update');
        assert.equal(sanitiseAreaUpdate({ ...good, area: '  ' }), null);
        assert.equal(sanitiseAreaUpdate({ ...good, expiresAt: good.updatedAt }), null);
        assert.equal(sanitiseAreaUpdate({ ...good, expiresAt: new Date(Date.parse(good.updatedAt) + 5 * 60 * MIN).toISOString() }), null, 'no update runs past four hours');
        assert.equal(sanitiseAreaUpdate({ ...good, area: 'x'.repeat(80) }).area.length, 40);
        // Set more than a minute in the future: a wrong clock, not a report.
        assert.deepEqual(currentAreaUpdates(list, NOW - 5 * MIN), []);
        assert.deepEqual(currentAreaUpdates('junk', NOW), []);
    });
});

describe('when the manager changes their areas', () => {
    it('a running update follows its area’s new name, and ends with a removed area or one that can’t have it', () => {
        let list = startAreaUpdate([], { area: terrace, kind: 'blinds', now: NOW });
        list = startAreaUpdate(list, { area: mainRoom, kind: 'aircon', now: NOW });
        list = startAreaUpdate(list, { area: { id: 'g', name: 'Garden', kind: 'open' }, kind: 'umbrellas', now: NOW });
        const fitted = fitUpdatesToAreas(list, [{ id: 'inside', name: 'Front bar', kind: 'inside' }, { id: 'outside', name: 'Terrace', kind: 'open' }], NOW + MIN);
        assert.deepEqual(fitted.map(update => [update.kind, update.area]), [['aircon', 'Front bar']]);
        assert.equal(fitted[0].updatedAt, list.find(update => update.kind === 'aircon').updatedAt, 'renaming doesn’t restart it');
        assert.deepEqual(fitUpdatesToAreas(list, null, NOW), []);
    });
});

describe('what guests read', () => {
    const [update] = startAreaUpdate([], { area: terrace, kind: 'heaters', now: NOW });
    it('names the update and its area, then when it was set and when it ends', () => {
        assert.equal(areaUpdateLine(update), 'Heaters on · Covered terrace');
        assert.equal(areaUpdateTimes(update), 'Updated 3:05pm · until 5:05pm');
        assert.equal(AREA_UPDATE_SOURCE, 'Partner preview on this device');
    });
    it('writes times the app’s way in Melbourne time', () => {
        assert.equal(clockTime(Date.UTC(2026, 11, 21, 23, 0)), '10am');
        assert.equal(clockTime(Date.UTC(2026, 11, 22, 13, 30)), '12:30am');
        assert.equal(clockTime(Date.UTC(2026, 6, 1, 2, 0)), '12pm', 'winter is UTC+10');
        assert.equal(clockTime('not a date'), null);
    });
});
