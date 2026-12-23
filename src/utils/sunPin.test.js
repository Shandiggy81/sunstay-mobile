import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PIN_TOUCH_PX, SUN_PIN_TIERS, clusterSize, pinAccessibleName, pinHitHeight, pinInSun, pinStand, sunPinView, sunTier } from './sunPin.js';

const SUN = { key: 'sun', icon: 'sun', label: null };
const UMBRELLAS = { key: 'umbrellas', icon: 'umbrella', label: 'Umbrellas up' };
const FIRE = { key: 'fireplace', icon: 'fireplace', label: 'Fireplace lit' };

describe('sunTier', () => {
    it('buckets the sun score', () => {
        assert.deepEqual([100, 75, 74, 50, 49, 0, null, NaN].map(sunTier),
            ['full', 'full', 'part', 'part', 'low', 'low', 'unknown', 'unknown']);
    });
});

describe('sunPinView', () => {
    it('After Dark hides scores in visible and accessible text, across pin states', () => {
        for (const score of [0, 38, 50, 90, null, NaN]) {
            for (const pinKey of ['default', 'heater', 'cozy', 'rain', 'cold', 'windy']) {
                for (const selected of [false, true]) {
                    const view = sunPinView({ score, pinKey, selected, highlighted: true, nightMode: true });
                    assert.doesNotMatch(JSON.stringify([view.marker, view.label, view.live]), /\d/);
                    assert.equal(view.label, 'After dark');
                }
            }
        }
        assert.equal(sunPinView({ score: 50, nightMode: true }).marker, 'night');
        const lit = sunPinView({ score: 50, pinKey: 'heater', nightMode: true, features: [FIRE] });
        assert.deepEqual([lit.features[0].key, lit.marker], ['fireplace', null], 'a lit fire leads the pin at night, with no moon over it');
    });

    it('explicit Sun mode is identical to existing behavior, including natural night and selection', () => {
        for (const score of [0, 38, 50, 90, null]) for (const night of [false, true]) {
            const input = { score, night, selected: true, iconUrl: '/coffee.webp' };
            assert.deepEqual(sunPinView({ ...input, nightMode: false }), sunPinView(input));
        }
    });

    it('shows the venue icon alone, and says its sun level in words, not a score', () => {
        const v = sunPinView({ score: 91.6, emoji: '🍺' });
        assert.equal(v.tier, 'full');
        assert.equal(v.icon, '🍺');
        assert.equal(v.marker, null);
        assert.equal(v.bg, SUN_PIN_TIERS.full.bg);
        assert.equal(v.label, 'In the sun');
    });

    it('never shows or says the number, for every score tier; the colour and the words carry the sun level', () => {
        const words = { full: 'In the sun', part: 'Part sun', low: 'Little direct sun' };
        for (const score of [0, 12, 49, 50, 64, 74, 75, 88, 100]) {
            const view = sunPinView({ score, emoji: '🍷' });
            assert.equal(view.marker, null);
            assert.equal(view.label, words[sunTier(score)]);
            assert.doesNotMatch(view.label, /\d|score/i);
        }
    });

    it('shows the weather as a small clay marker on plain pins, idle and selected', () => {
        for (const [pinKey, marker] of [['cozy', 'indoor-warmth'], ['rain', 'rain'], ['cold', 'cold-face'], ['windy', 'windsock'], ['heater', null]]) {
            for (const selected of [false, true]) {
                const view = sunPinView({ pinKey, score: 38, selected });
                assert.equal(view.marker, marker);
                assert.equal(view.label, 'Little direct sun');
                assert.equal(view.tier, selected ? 'selected' : 'low');
            }
        }
    });

    it('leads with the reasons to go: two side by side, the rest counted', () => {
        const both = sunPinView({ score: 90, features: [SUN, UMBRELLAS] });
        assert.deepEqual([both.features.map(f => f.key), both.more, both.marker], [['sun', 'umbrellas'], 0, null]);
        assert.equal(both.label, 'In the sun');
        const three = sunPinView({ score: 90, features: [FIRE, SUN, UMBRELLAS] });
        assert.deepEqual([three.features.map(f => f.key), three.more], [['fireplace', 'sun'], 1]);
    });

    it('never goes gold or says sun under rain or cloud, selected or not', () => {
        for (const [sky, label] of [[{ rainKind: 'raining' }, 'Raining'], [{ skyKind: 'rain', rainKind: 'likely' }, 'Rain likely'], [{ skyKind: 'cloud' }, 'Cloudy']]) {
            for (const selected of [false, true]) {
                const view = sunPinView({ score: 90, selected, ...sky });
                assert.equal(view.label, label);
                assert.notEqual(view.bg, SUN_PIN_TIERS.full.bg);
            }
            assert.equal(pinInSun({ score: 90, ...sky }), false, label);
        }
        assert.equal(sunPinView({ score: 90, skyKind: 'sun' }).label, 'In the sun');
    });

    it('a selected pin keeps saying why to go, and adds a ring', () => {
        const view = sunPinView({ score: 90, selected: true, features: [SUN] });
        assert.deepEqual([view.features.length, view.ring, view.bg], [1, true, SUN_PIN_TIERS.full.bg]);
        assert.equal(view.tier, 'selected');
    });

    it('keeps a selected plain pin white with no number across score tiers', () => {
        const v = sunPinView({ score: 88, emoji: '☕', selected: true });
        assert.equal(v.tier, 'selected');
        assert.equal(v.bg, '#ffffff');
        assert.equal(v.text, '#0f172a');
        assert.equal(v.marker, null);
        assert.equal(v.label, 'In the sun');
        assert.equal(sunPinView({ score: 30, selected: true }).marker, null);
        assert.equal(sunPinView({ score: 30, selected: true }).label, 'Little direct sun', 'the label keeps the sun level when selected');
    });

    it('uses sun gold, not the accent orange, for sunny pin edges', () => {
        for (const tier of ['full', 'part', 'selected']) assert.equal(SUN_PIN_TIERS[tier].border, '#fbbf24', tier);
    });

    it('fills full-sun pins so they stand out from part-sun pins', () => {
        const full = sunPinView({ score: 90 });
        const part = sunPinView({ score: 60 });
        assert.equal(full.bg, '#FFE7A3');
        assert.notEqual(full.bg, part.bg);
    });

    it('keeps low and part sun surfaces white with different border tones', () => {
        const low = sunPinView({ score: 30 });
        const part = sunPinView({ score: 60 });
        assert.equal(low.bg, '#ffffff');
        assert.equal(low.border, '#d6d3ce');
        assert.equal(low.text, '#475569');
        assert.equal(part.bg, '#ffffff');
        assert.equal(low.bg, part.bg);
        assert.notEqual(low.border, part.border);
    });

    it('falls back to a pin icon and no number when data is missing', () => {
        const v = sunPinView({ score: null, emoji: '  ' });
        assert.equal(v.icon, '📍');
        assert.equal(v.marker, null);
        assert.equal(v.tier, 'unknown');
        assert.equal(v.label, 'Forecast unavailable');
        for (const score of [undefined, null, NaN, Infinity]) {
            for (const selected of [false, true]) {
                const unknown = sunPinView({ pinKey: 'windy', score, selected });
                assert.equal(unknown.marker, null, 'no reading, no claim');
                assert.equal(unknown.label, 'Forecast unavailable');
            }
        }
    });

    it('carries a clay icon URL alongside the emoji fallback without changing the rest', () => {
        const plain = sunPinView({ pinKey: 'rain', score: 80, emoji: '🍺', selected: true });
        const clay = sunPinView({ pinKey: 'rain', score: 80, emoji: '🍺', selected: true, iconUrl: '/assets/pint-1.webp' });
        assert.equal(clay.iconUrl, '/assets/pint-1.webp');
        assert.equal(clay.icon, '🍺');
        assert.equal(plain.iconUrl, null);
        assert.deepEqual({ ...clay, iconUrl: null }, plain);
        assert.equal(sunPinView({ emoji: '🍺', iconUrl: '' }).iconUrl, null);
    });
});

describe('clusterSize', () => {
    it('grows with the count', () => {
        assert.deepEqual([1, 4, 5, 14, 15, 60, 0, null].map(clusterSize), [36, 36, 42, 42, 48, 48, 36, 36]);
    });

    it('rings selected and highlighted pins and stacks highlighted above selected', () => {
        const idle = sunPinView({ score: 88, features: [SUN] });
        const selected = sunPinView({ score: 88, selected: true });
        const highlighted = sunPinView({ score: 30, highlighted: true });
        const both = sunPinView({ score: 88, selected: true, highlighted: true });
        assert.deepEqual([idle.ring, selected.ring, highlighted.ring, both.ring], [false, true, true, true]);
        assert.deepEqual([idle.raised, selected.raised, highlighted.raised], [false, false, true]);
        assert.deepEqual([sunPinView({ score: 30 }).zIndex, idle.zIndex, selected.zIndex, highlighted.zIndex, both.zIndex], [1, 2, 3, 4, 4]);
        assert.equal(highlighted.tier, 'low', 'highlight keeps the sun colour; only selection repaints it');
        assert.equal(both.tier, 'selected');
    });

    it('shows a moon after dark, says After dark without a number, and keeps conditions on top', () => {
        const night = sunPinView({ score: 0, night: true });
        assert.equal(night.marker, 'night');
        assert.equal(night.label, 'After dark');
        assert.equal(sunPinView({ score: null, night: true }).label, 'Forecast unavailable', 'no score, no claim');
        assert.equal(sunPinView({ score: 0 }).marker, null, 'daytime shows the icon alone');
        assert.equal(sunPinView({ score: null, night: true }).marker, null, 'no score, no claim');
    });
});

describe('pinInSun', () => {
    it('needs a full-sun reading by day, and never while it rains', () => {
        assert.equal(pinInSun({ score: 80 }), true);
        assert.equal(pinInSun({ score: 80, pinKey: 'sunshine' }), true);
        for (const input of [{ score: 74 }, { score: null }, { score: 90, night: true }, { score: 90, nightMode: true }, { score: 90, pinKey: 'rain' }, {}]) {
            assert.equal(pinInSun(input), false, JSON.stringify(input));
        }
    });
});

describe('pinStand', () => {
    it('undoes the flattening of a tilted map, up to a limit', () => {
        assert.equal(pinStand(0), 1);
        for (const pitch of [20, 45, 55]) assert.ok(Math.abs(pinStand(pitch) * Math.cos(pitch * Math.PI / 180) - 1) < 0.002, `${pitch}°`);
        assert.equal(pinStand(80), 1.8);
        for (const bad of [undefined, NaN, -10]) assert.equal(pinStand(bad), 1);
    });
});

describe('pinHitHeight', () => {
    it('keeps a tilted pin 44 px tall on screen', () => {
        for (const pitch of [0, 20, 45, 55, 60]) {
            const onScreen = pinHitHeight(pitch) * Math.cos(pitch * Math.PI / 180);
            assert.ok(onScreen >= PIN_TOUCH_PX - 1e-9 && onScreen < PIN_TOUCH_PX + 1, `${pitch}°: ${onScreen}`);
        }
        assert.equal(pinHitHeight(0), 44);
        assert.equal(pinHitHeight(45), 63);
    });
    it('caps steep pitches and ignores bad input', () => {
        assert.equal(pinHitHeight(80), 96);
        assert.equal(pinHitHeight(89), 96);
        assert.equal(pinHitHeight(120), 96);
        assert.equal(pinHitHeight(-10), 44);
        assert.equal(pinHitHeight(undefined), 44);
        assert.equal(pinHitHeight(Number.NaN), 44);
    });
});

describe('pinAccessibleName', () => {
    it('names the venue before the sun label, so pins can be told apart', () => {
        assert.equal(pinAccessibleName({ venueName: 'Mr Tulk', label: sunPinView({ score: 82 }).label }), 'Mr Tulk, In the sun');
        assert.equal(pinAccessibleName({ venueName: 'Mr Tulk', label: sunPinView({ score: 0, nightMode: true }).label }), 'Mr Tulk, After dark');
    });

    it('keeps the sun-moment badge between the venue and the label, as before', () => {
        assert.equal(pinAccessibleName({ venueName: 'Arbory Afloat', momentBadge: { label: 'Sunset sun' }, label: 'In the sun' }),
            'Arbory Afloat, Sunset sun, In the sun');
    });

    it('names what is switched on last', () => {
        const view = sunPinView({ score: 90, features: [SUN, UMBRELLAS] });
        assert.equal(pinAccessibleName({ venueName: 'Wonderland Bar', ...view, liveNote: 'Umbrellas up · Courtyard · preview' }),
            'Wonderland Bar, In the sun, Umbrellas up · Courtyard · preview');
    });

    it('falls back to the sun label when the venue has no name', () => {
        assert.equal(pinAccessibleName({ venueName: ' ', label: 'Forecast unavailable' }), 'Forecast unavailable');
        assert.equal(pinAccessibleName({}), '');
    });
});
