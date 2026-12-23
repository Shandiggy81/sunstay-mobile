import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { currentLiveFeatures, liveWarmth, liveWarmthNote, restoreLivePreview, serialiseLivePreview, venueFeaturePinState } from './venueFeaturePin.js';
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
    it('the list row note names the area and says it’s a preview', () => {
        assert.equal(liveWarmthNote({ areaUpdates: heaters }, now), 'Heaters on · Terrace · preview');
        const more = startAreaUpdate(heaters, { area: { id: 'inside', name: 'Main room', kind: 'inside' }, kind: 'fireplace', now: now + 60000 });
        assert.equal(liveWarmthNote({ areaUpdates: more }, now + 60000), 'Fireplace lit · Main room +1 more · preview');
        const cool = startAreaUpdate([], { area: { id: 'inside', name: 'Main room', kind: 'inside' }, kind: 'aircon', now });
        assert.equal(liveWarmthNote({ areaUpdates: cool }, now), null, 'air con isn’t warmth');
        assert.equal(liveWarmthNote({ areaUpdates: heaters }, now + 61 * 60000), null);
        assert.equal(liveWarmthNote({ heatersOn: true }, now), null);
        assert.equal(liveWarmthNote(null, now), null);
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
