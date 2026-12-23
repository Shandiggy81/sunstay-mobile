import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UPDATE_KINDS, startAreaUpdate } from './areaUpdates.js';
import { MAX_LIVE_PINS, PIN_FEATURES, PIN_FEATURE_ICON_NAMES, livePinIds, pinFeatureKey, pinFeatures } from './pinFeatures.js';
import { PIN_MARKER_ICON_NAMES } from './sunPin.js';

const now = Date.UTC(2026, 11, 23, 3, 0);
const AREAS = { inside: { id: 'in', name: 'Lounge', kind: 'inside' }, covered: { id: 'cov', name: 'Terrace', kind: 'covered' }, open: { id: 'open', name: 'Courtyard', kind: 'open' } };
const live = (...kinds) => ({ areaUpdates: kinds.reduce((list, kind) =>
    startAreaUpdate(list, { area: AREAS[UPDATE_KINDS[kind].areas[0]], kind, minutes: 60, now }), []) });
const keys = features => features.map(feature => feature.key);

describe('pinFeatures', () => {
    it('gives every kind of right-now update a feature with clay art', () => {
        for (const kind of Object.keys(UPDATE_KINDS)) {
            const [feature, ...rest] = pinFeatures({ liveFeatures: live(kind), now });
            assert.equal(rest.length, 0, kind);
            assert.equal(feature?.label, UPDATE_KINDS[kind].label, kind);
        }
        const art = path => existsSync(fileURLToPath(new URL(`../assets/clay/${path}.webp`, import.meta.url)));
        for (const icon of PIN_FEATURE_ICON_NAMES) assert.ok(art(icon), icon);
        for (const icon of PIN_MARKER_ICON_NAMES) assert.ok(art(`pins/${icon}`), `pins/${icon}`);
    });

    it('keeps sun and shade together, and leads with a lit fire', () => {
        assert.deepEqual(keys(pinFeatures({ inSun: true, liveFeatures: live('umbrellas'), now })), ['sun', 'umbrellas']);
        assert.deepEqual(keys(pinFeatures({ inSun: true, liveFeatures: live('heaters', 'aircon', 'fireplace'), now })),
            ['fireplace', 'sun', 'heaters', 'aircon']);
        assert.deepEqual(PIN_FEATURES.map(feature => feature.key), ['fireplace', 'sun', 'heaters', 'umbrellas', 'shelter', 'aircon']);
    });

    it('shows sun that staff report, but not after dark or in the rain', () => {
        const report = { liveFeatures: live('sunshine', 'umbrellas'), now };
        assert.deepEqual(pinFeatures(report).map(f => [f.key, f.label]), [['sun', 'Sun on seating'], ['umbrellas', 'Umbrellas up']]);
        assert.deepEqual(keys(pinFeatures({ ...report, inSun: true })), ['sun', 'umbrellas'], 'one sun, not two');
        assert.deepEqual(keys(pinFeatures({ ...report, sunReports: false })), ['umbrellas']);
    });

    it('draws the update’s own art: a pergola for shelter, a windbreak for blinds', () => {
        assert.equal(pinFeatures({ liveFeatures: live('shelter'), now })[0].icon, 'pergola');
        assert.equal(pinFeatures({ liveFeatures: live('blinds'), now })[0].icon, 'wind-sheltered');
    });

    it('never treats owning something as having it on, and drops ended updates', () => {
        assert.deepEqual(pinFeatures({ liveFeatures: { fireplaceOn: true, heatersOn: true }, now }), []);
        assert.deepEqual(pinFeatures({ liveFeatures: live('heaters'), now: now + 60 * 60000 }), []);
        assert.deepEqual(pinFeatures(), []);
    });

    it('changes its key with what the pin shows', () => {
        const a = pinFeatureKey(pinFeatures({ liveFeatures: live('fireplace'), now }));
        const b = pinFeatureKey(pinFeatures({ liveFeatures: live('firepit'), now }));
        assert.notEqual(a, b, 'same feature, different words for a screen reader');
        assert.equal(pinFeatureKey([]), '');
    });
});

describe('livePinIds', () => {
    it('lists only venues on the map with something running, up to a limit', () => {
        const features = { a: live('heaters'), b: live('umbrellas'), c: { heatersOn: true } };
        assert.deepEqual(livePinIds(features, new Set(['a', 'c']), now), ['a']);
        assert.deepEqual(livePinIds(features, new Set(['a', 'b']), now + 61 * 60000), []);
        assert.deepEqual(livePinIds(null, new Set(['a'])), []);
        const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`v${i}`, live('heaters')]));
        assert.equal(livePinIds(many, new Set(Object.keys(many)), now).length, MAX_LIVE_PINS);
    });
});
