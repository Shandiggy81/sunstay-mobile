import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { currentLiveFeatures, liveAreaNote, liveWarmth, matchesLiveFilters, restoreLivePreview, serialiseLivePreview, venueFeaturePinState } from './venueFeaturePin.js';
import { startAreaUpdate } from './areaUpdates.js';

describe('venueFeaturePinState', () => {
    it('returns heater for live heaters or a live fireplace', () => {
        assert.equal(venueFeaturePinState({}, { heatersOn: true }), 'heater');
        assert.equal(venueFeaturePinState({}, { fireplaceOn: true }), 'heater');
    });

    it('ignores a venue row\'s stored "on now" (the Railway Hotel bug)', () => {
        assert.equal(venueFeaturePinState({ heatersOn: true }, undefined), null);
        assert.equal(venueFeaturePinState({ fireplaceOn: true }, {}), null);
        // Owner turned it off on this device: off wins over the stored row.
        assert.equal(venueFeaturePinState({ fireplaceOn: true, heatersOn: true }, { fireplaceOn: false, heatersOn: false }), null);
    });

    it('returns null without a heating feature', () => {
        assert.equal(venueFeaturePinState({}, {}), null);
        assert.equal(venueFeaturePinState({ beerGarden: true, sunshineNow: true }, { roofClosed: true }), null);
        assert.equal(venueFeaturePinState(undefined, undefined), null);
    });
});

describe('live warmth', () => {
    it('only strict true counts', () => {
        assert.deepEqual(liveWarmth({ fireplaceOn: 'yes', heatersOn: 1 }), { fireplaceOn: false, heatersOn: false });
        assert.deepEqual(liveWarmth({ fireplaceOn: true }), { fireplaceOn: true, heatersOn: false });
    });
});

describe('area updates as everything else reads them', () => {
    const now = Date.UTC(2026, 11, 22, 4, 5);
    const terrace = { id: 'outside', name: 'Terrace', kind: 'open' };
    const heaters = startAreaUpdate([], { area: terrace, kind: 'heaters', minutes: 60, now });
    it('keeps only running updates, and sets the warmth flags from them', () => {
        const saved = { 'dv-1': { areaUpdates: heaters }, 'dv-2': { heatersOn: true, fireplaceOn: true, sunshineNow: true } };
        assert.deepEqual(currentLiveFeatures(saved, now + 59 * 60000), { 'dv-1': { areaUpdates: heaters, activeKinds: ['heaters'], source: 'preview', heatersOn: true, fireplaceOn: false } });
        // Old whole-venue switches had no area or end time: they never read as live.
        assert.equal(currentLiveFeatures(saved, now)['dv-2'], undefined);
        assert.deepEqual(currentLiveFeatures(saved, now + 60 * 60000), {});
        assert.deepEqual(currentLiveFeatures(null, now), {});
    });
    it('the note on pins and rows names every area, and whose word it is', () => {
        const both = startAreaUpdate(heaters, { area: { id: 'inside', name: 'Main room', kind: 'inside' }, kind: 'fireplace', now: now + 60000 });
        const entry = source => currentLiveFeatures({ v: { areaUpdates: both } }, now + 60000, source).v;
        assert.equal(liveAreaNote(entry()), 'Fireplace lit · Main room; Heaters on · Terrace · preview');
        assert.equal(liveAreaNote(entry('venue_staff')), 'Fireplace lit · Main room; Heaters on · Terrace · venue report');
        const shaded = startAreaUpdate(both, { area: terrace, kind: 'umbrellas', now: now + 120000 });
        const other = startAreaUpdate(shaded, { area: { id: 'roof', name: 'Rooftop', kind: 'open' }, kind: 'heaters', now: now + 120000 });
        assert.equal(liveAreaNote(currentLiveFeatures({ v: { areaUpdates: other } }, now + 120000).v),
            'Heaters on · Rooftop; Umbrellas up, Heaters on · Terrace; Fireplace lit · Main room · preview');
        assert.equal(liveAreaNote({ heatersOn: true }), null);
        assert.equal(liveAreaNote(null), null);
    });
    it('live filters need every chosen update', () => {
        const entry = currentLiveFeatures({ v: { areaUpdates: heaters } }, now).v;
        assert.equal(matchesLiveFilters(entry, ['live-heaters']), true);
        assert.equal(matchesLiveFilters(entry, ['live-heaters', 'live-sunshine']), false);
        assert.equal(matchesLiveFilters(undefined, ['live-heaters']), false);
        assert.equal(matchesLiveFilters(undefined, []), true);
    });
});

describe('device-local preview persistence', () => {
    const now = Date.UTC(2026, 9, 28, 5);
    it('round-trips within 12 hours and expires after', () => {
        const raw = serialiseLivePreview({ 'dv-12': { fireplaceOn: true } }, now);
        assert.deepEqual(restoreLivePreview(raw, now + 60 * 60 * 1000), { 'dv-12': { fireplaceOn: true } });
        assert.deepEqual(restoreLivePreview(raw, now + 13 * 60 * 60 * 1000), {});
    });
    it('ignores junk, future stamps and missing storage', () => {
        for (const raw of [null, '', 'not json', '[]', '{"features":{}}', JSON.stringify({ savedAt: now, features: [] })]) {
            assert.deepEqual(restoreLivePreview(raw, now), {});
        }
        assert.deepEqual(restoreLivePreview(serialiseLivePreview({ a: {} }, now + 3600000), now), {});
    });
});
