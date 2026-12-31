import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { homeConditions, venueComfort, comfortTier, comfortReason, comfortSortLabel, rankForConditions, conditionsClause, sunOrderScore } from './homeConditions.js';
import { sortVenuesBySunstayScore } from './sortVenuesBySunstayScore.js';

const wx = (over = {}) => ({ source: 'open-meteo', precipitation: 0, precipProbability: 10, apparentTemp: 18,
    windKmh: 10, windGusts: 20, weather: [{ main: 'Clouds' }], ...over });

test('conditions: real weather only, wet beats cold beats windy', () => {
    assert.equal(homeConditions(null), null);
    assert.equal(homeConditions(wx({ source: 'demo' })), null);
    assert.equal(homeConditions(wx({ unavailable: true })), null);
    assert.equal(homeConditions({ source: 'open-meteo' }), null);
    assert.equal(homeConditions(wx()), 'fair');
    assert.equal(homeConditions(wx({ precipitation: 0.4 })), 'wet');
    // The list's rain threshold (RAIN_CHANCE_PCT), so the sheet and the rows agree.
    assert.equal(homeConditions(wx({ precipProbability: 50 })), 'wet');
    assert.equal(homeConditions(wx({ precipProbability: 49 })), 'fair');
    assert.equal(homeConditions(wx({ weather: [{ main: 'Drizzle' }] })), 'wet');
    assert.equal(homeConditions(wx({ apparentTemp: 9, precipitation: 1, windKmh: 40 })), 'wet');
    assert.equal(homeConditions(wx({ apparentTemp: 10, windKmh: 40 })), 'cold');
    assert.equal(homeConditions(wx({ apparentTemp: 11 })), 'fair');
    assert.equal(homeConditions(wx({ windKmh: 30 })), 'windy');
    assert.equal(homeConditions(wx({ windGusts: 55 })), 'windy');
    // A sunny, mild, still day is fair even with today's cold morning behind it.
    assert.equal(homeConditions(wx({ apparentTemp: 21, weather: [{ main: 'Clear' }] })), 'fair');
    // Grey: a dull daytime sky, below wet, cold and windy; never at night.
    assert.equal(homeConditions(wx({ cloudCoverPct: 90 })), 'grey');
    assert.equal(homeConditions(wx({ cloudCoverPct: 84 })), 'fair');
    assert.equal(homeConditions(wx({ weather: [{ main: 'Fog' }] })), 'grey');
    assert.equal(homeConditions(wx({ cloudCoverPct: 70, weather: [{ main: 'Clouds', description: 'overcast' }] })), 'grey', 'agrees with the Overcast pill');
    assert.equal(homeConditions(wx({ cloudCoverPct: 70, weather: [{ main: 'Clouds', description: 'partly cloudy' }] })), 'fair');
    assert.equal(homeConditions(wx({ cloudCoverPct: 100, isDay: false })), 'fair');
    assert.equal(homeConditions(wx({ cloudCoverPct: 100, precipitation: 1 })), 'wet');
    assert.equal(homeConditions(wx({ cloudCoverPct: 100, apparentTemp: 8 })), 'cold');
});

const fire = { id: 'fire', heating: 'fireplace' };
const electric = { id: 'electric', heating: 'electric-fireplace' };
const indoor = { id: 'indoor', heating: 'indoor only' };
const heaters = { id: 'heaters', heating: 'heated outdoor', tags: ['Beer Garden'] };
const covered = { id: 'covered', tags: ['Covered'] };
const cozy = { id: 'cozy', hasCozy: true };
const windbreak = { id: 'windbreak', shielding: { windbreak: 80, rainCover: 20 } };
const plain = { id: 'plain', tags: ['Outdoor Seating'] };
const noHeat = { id: 'noheat', heating: 'no heating' };

test('comfort comes only from declared facts', () => {
    assert.deepEqual(venueComfort(fire), { indoorWarm: true, outdoorHeat: false, sheltered: true, windbreak: true });
    assert.equal(venueComfort(electric).indoorWarm, true);
    assert.equal(venueComfort({ hasFireplace: true }).indoorWarm, true);
    assert.equal(venueComfort(indoor).indoorWarm, true);
    assert.deepEqual(venueComfort(heaters), { indoorWarm: false, outdoorHeat: true, sheltered: false, windbreak: false });
    assert.equal(venueComfort(covered).sheltered, true);
    assert.equal(venueComfort(cozy).sheltered, true);
    assert.equal(venueComfort({ shielding: { rainCover: 90 } }).sheltered, true);
    assert.deepEqual(venueComfort(windbreak), { indoorWarm: false, outdoorHeat: false, sheltered: false, windbreak: true });
    for (const venue of [plain, noHeat, {}, null]) {
        assert.deepEqual(venueComfort(venue), { indoorWarm: false, outdoorHeat: false, sheltered: false, windbreak: false });
    }
});

test('tiers: outdoor heaters warm you but do not keep you dry', () => {
    assert.equal(comfortTier(fire, 'wet'), 2);
    assert.equal(comfortTier(covered, 'wet'), 1);
    assert.equal(comfortTier(heaters, 'wet'), 0);
    assert.equal(comfortTier(heaters, 'cold'), 1);
    assert.equal(comfortTier(covered, 'cold'), 0);
    assert.equal(comfortTier(windbreak, 'windy'), 1);
    assert.equal(comfortTier(fire, 'fair'), 0);
    assert.equal(comfortTier(fire, 'grey'), 0, 'grey keeps the sun order');
    assert.equal(comfortTier(fire, null), 0);
});

test('ranking lifts comfort and keeps the sun order within a tier', () => {
    const sunOrder = [plain, heaters, covered, fire, cozy, indoor];
    assert.deepEqual(rankForConditions(sunOrder, 'wet').map(v => v.id), ['fire', 'indoor', 'covered', 'cozy', 'plain', 'heaters']);
    assert.deepEqual(rankForConditions(sunOrder, 'cold').map(v => v.id), ['fire', 'indoor', 'heaters', 'plain', 'covered', 'cozy']);
    // Fine weather, unknown weather or no comfort facts: the same array back.
    assert.equal(rankForConditions(sunOrder, 'fair'), sunOrder);
    assert.equal(rankForConditions(sunOrder, null), sunOrder);
    const bare = [plain, noHeat];
    assert.equal(rankForConditions(bare, 'wet'), bare);
    assert.deepEqual(sunOrder.map(v => v.id), ['plain', 'heaters', 'covered', 'fire', 'cozy', 'indoor'], 'input not mutated');
});

test('clause is honest about what is declared', () => {
    const all = [plain, heaters, covered, fire, indoor];
    // Present tense only with rain in the current reading (skyNow.js).
    assert.equal(conditionsClause(all, 'wet', { rain: 'raining' }), 'raining · 3 cosy and dry');
    assert.equal(conditionsClause(all, 'wet', { rain: 'likely' }), 'rain likely · 3 cosy and dry');
    assert.equal(conditionsClause(all, 'wet'), 'rain likely · 3 cosy and dry', 'unknown rain is the weaker claim');
    assert.equal(conditionsClause(all, 'cold'), 'chilly out · 3 with heating');
    assert.equal(conditionsClause([windbreak, plain], 'windy'), 'windy · 1 sheltered');
    assert.equal(conditionsClause([plain], 'wet', { rain: 'raining' }), 'raining');
    assert.equal(conditionsClause(all, 'grey'), 'overcast · 3 cosy');
    assert.equal(conditionsClause([plain], 'grey'), 'overcast');
    assert.equal(conditionsClause(all, 'fair'), null);
    assert.equal(conditionsClause(all, null), null);
    const many = Array.from({ length: 1200 }, (_, i) => ({ id: i, heating: 'fireplace' }));
    assert.equal(conditionsClause(many, 'wet', { rain: 'likely' }), 'rain likely · 1,200 cosy and dry');
});

test('sort chip names the comfort order only when it applies', async () => {
    const { comfortSortLabel } = await import('./homeConditions.js');
    assert.equal(comfortSortLabel([plain, fire], 'wet'), 'Cosy and dry first');
    assert.equal(comfortSortLabel([plain, heaters], 'cold'), 'Warmest first');
    assert.equal(comfortSortLabel([windbreak], 'windy'), 'Sheltered first');
    assert.equal(comfortSortLabel([plain, heaters], 'wet'), null);
    assert.equal(comfortSortLabel([fire], 'fair'), null);
    assert.equal(comfortSortLabel([fire], 'grey'), null);
    assert.equal(comfortSortLabel([fire], null), null);
});

test('reason: the declared fact behind the comfort tier, strongest first', async () => {
    const { comfortReason } = await import('./homeConditions.js');
    const text = (venue, kind) => comfortReason(venue, kind)?.text ?? null;
    for (const kind of ['wet', 'cold', 'windy']) {
        assert.equal(text(fire, kind), 'Fireplace', kind);
        assert.equal(text(electric, kind), 'Fireplace', kind);
        assert.equal(text({ hasFireplace: true }, kind), 'Fireplace', kind);
        assert.equal(text({ tags: ['Indoor Warmth'] }, kind), 'Warm indoor space', kind);
        assert.equal(text(indoor, kind), 'Heated indoors', kind);
    }
    // Outdoor heaters warm you but do not keep you dry, as in comfortTier.
    assert.deepEqual(['wet', 'cold', 'windy'].map(kind => text(heaters, kind)), [null, 'Outdoor heaters', null]);
    assert.deepEqual(['wet', 'cold', 'windy'].map(kind => text(covered, kind)), ['Covered seating', null, 'Covered seating']);
    assert.deepEqual(['wet', 'cold', 'windy'].map(kind => text(cozy, kind)), ['Cosy', null, 'Cosy']);
    assert.deepEqual(['wet', 'cold', 'windy'].map(kind => text(windbreak, kind)), [null, null, 'Windbreak']);
    assert.equal(text({ tags: ['Undercover'] }, 'wet'), 'Covered seating');
    assert.equal(text({ tags: ['Indoors'] }, 'wet'), 'Indoor seating');
    assert.equal(text({ tags: ['Enclosed'] }, 'wet'), 'Enclosed area');
    assert.equal(text({ shielding: { rainCover: 90 } }, 'wet'), 'Rain cover');
    assert.equal(text({ shielding: { rainCover: 80 } }, 'wet'), null, 'over 80, as comfortTier');
    // The higher tier's fact leads: a fireplace beats cover, heaters or a cosy flag.
    assert.equal(text({ heating: 'heated outdoor', hasFireplace: true, shielding: { rainCover: 95 } }, 'wet'), 'Fireplace');
    assert.equal(text({ heating: 'heated outdoor', hasFireplace: true }, 'cold'), 'Fireplace');
    assert.equal(text({ tags: ['Cozy', 'Covered'], hasCozy: true }, 'wet'), 'Covered seating');
    assert.deepEqual(comfortReason(fire, 'wet'), { key: 'fireplace', text: 'Fireplace', icon: 'fireplace' });
    assert.deepEqual(comfortReason(heaters, 'cold'), { key: 'heaters', text: 'Outdoor heaters', icon: 'heater' });
});

test('reason: nothing for fine weather, unknown conditions or undeclared venues', async () => {
    const { comfortReason } = await import('./homeConditions.js');
    for (const kind of ['fair', 'grey', null, undefined, 'snow']) assert.equal(comfortReason(fire, kind), null, String(kind));
    for (const venue of [plain, noHeat, { heating: 'no fireplace' }, { hasFireplace: 'yes' }, { hasCozy: 'true' }, {}, null, undefined]) {
        for (const kind of ['wet', 'cold', 'windy']) assert.equal(comfortReason(venue, kind), null, `${JSON.stringify(venue)} ${kind}`);
    }
});

test('reason: shown exactly when the ranking used comfort, and never claims a live status', async () => {
    const { comfortReason } = await import('./homeConditions.js');
    const { demoVenues } = await import('../data/demoVenues.js');
    const fixtures = [fire, electric, indoor, heaters, covered, cozy, windbreak, plain, noHeat];
    const texts = new Set();
    for (const venue of [...fixtures, ...demoVenues]) {
        for (const kind of ['wet', 'cold', 'windy', 'grey', 'fair', null]) {
            const reason = comfortReason(venue, kind);
            assert.equal(reason !== null, comfortTier(venue, kind) > 0, `${venue.id} ${kind}`);
            if (reason) texts.add(reason.text);
        }
    }
    assert.ok(texts.size >= 5, [...texts].join(', '));
    for (const value of texts) assert.doesNotMatch(value, /\b(lit|on|now|open|dry|guaranteed)\b/i, value);
});

test('row reason: shared objects, and left out when the live note already says it', async () => {
    const { comfortReason, rowComfortReason } = await import('./homeConditions.js');
    assert.equal(comfortReason(fire, 'wet'), comfortReason(electric, 'cold'), 'same object, so memoised rows do not re-render');
    assert.ok(Object.isFrozen(comfortReason(fire, 'wet')));
    assert.equal(rowComfortReason(fire, 'wet'), comfortReason(fire, 'wet'));
    assert.equal(rowComfortReason(fire, 'wet', { fireplaceOn: true }), null, '"Fireplace lit now" already says it');
    assert.equal(rowComfortReason(fire, 'wet', { heatersOn: true }), comfortReason(fire, 'wet'));
    assert.equal(rowComfortReason(heaters, 'cold', { heatersOn: true }), null, '"Heaters on now" already says it');
    assert.equal(rowComfortReason(covered, 'wet', { fireplaceOn: true, heatersOn: true }), comfortReason(covered, 'wet'));
    assert.equal(rowComfortReason(fire, 'fair', { fireplaceOn: true }), null);
    assert.equal(rowComfortReason(fire, 'wet', { fireplaceOn: 'yes' }), comfortReason(fire, 'wet'));
});

// Extreme heat: the list used to stay "Sunniest first" on a 42° day.
describe('extreme heat', () => {
    const heat = (over = {}) => ({ source: 'open-meteo', apparentTemp: 38, windKmh: 10, windGusts: 15, weather: [{ main: 'Clear' }], ...over });
    const at = { sky: null };

    it('starts at a 34° feels-like, ahead of wind and behind rain', () => {
        assert.equal(homeConditions(heat({ apparentTemp: 33.9 }), at), 'fair');
        assert.equal(homeConditions(heat({ apparentTemp: 34 }), at), 'hot');
        assert.equal(homeConditions(heat({ windKmh: 45 }), at), 'hot');
        // After dark there is no sun to hide from: a hot night keeps its usual order.
        assert.equal(homeConditions(heat({ isDay: false }), at), 'fair');
        assert.equal(homeConditions(heat({ isDay: false, windKmh: 45 }), at), 'windy');
        assert.equal(homeConditions(heat(), { sky: { rain: 'raining' } }), 'wet');
        assert.equal(homeConditions(heat({ apparentTemp: null, main: {} }), at), 'fair', 'a missing reading is not heat');
    });

    it('puts air con, then indoor and shaded places first, and the least sun first within a tier', () => {
        const venues = [
            { id: 'blazing', sun: 95, tags: ['Sunny'] },
            { id: 'fire', sun: 90, tags: ['Fireplace'] },
            { id: 'shaded', sun: 60, tags: ['Shaded'] },
            { id: 'dim', sun: 5, tags: [] },
            { id: 'inside', sun: 80, tags: ['Indoor'] },
            { id: 'cooled', sun: 85, tags: [] },
            { id: 'unknown', sun: null, tags: [] },
        ];
        const features = { cooled: { activeKinds: ['aircon'] } };
        const order = rankForConditions(sortVenuesBySunstayScore(venues, v => sunOrderScore(v.sun, 'hot')), 'hot', features);
        assert.deepEqual(order.map(v => v.id), ['cooled', 'inside', 'shaded', 'dim', 'fire', 'blazing', 'unknown']);
        assert.equal(sunOrderScore(60, 'fair'), 60);
        assert.equal(sunOrderScore(null, 'fair'), undefined);
    });

    it('names the order, the count and the reason without promising a cool seat', () => {
        const venues = [{ id: 'a', tags: ['Shaded'] }, { id: 'b', tags: ['Sunny'] }];
        assert.equal(comfortSortLabel(venues, 'hot'), 'Shade first');
        assert.equal(comfortSortLabel([venues[1]], 'hot'), 'Shade first', 'least sun still leads with nothing declared');
        assert.equal(conditionsClause(venues, 'hot'), 'very hot · 1 with shade');
        assert.equal(conditionsClause([venues[1]], 'hot'), 'very hot');
        assert.equal(comfortReason(venues[0], 'hot')?.text, 'Shaded seating');
        assert.equal(comfortReason({ tags: ['Fireplace'], heating: 'Indoor Only' }, 'hot'), null);
    });
});
