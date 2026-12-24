import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { airView, bestGlance, listedComforts, liveRowFeatures, sunGlance, updateFeature, uvView } from './venueGlance.js';
import { UPDATE_KINDS, startAreaUpdate } from './areaUpdates.js';
import { venueOfferings } from './venueOfferings.js';

const condition = (state, text, short, icon = 'sun') => ({ state, text, short, icon });
const clay = name => existsSync(new URL(`../assets/clay/${name}.webp`, import.meta.url));

describe('sunGlance', () => {
    it('says until when the sun lasts', () => {
        assert.deepEqual(sunGlance(condition('sun', 'In the sun until 4pm', 'In the sun')),
            { tone: 'sun', icon: 'sun', label: 'Sun now', value: 'Until 4pm', note: 'In the sun' });
        assert.equal(sunGlance(condition('part', 'Part sun', 'Part sun')).value, 'Part sun');
    });
    it('says when the next sun comes, in shade, cloud or rain', () => {
        const next = sunGlance(condition('shade', 'In shade · sun from 2:15pm', 'In shade', 'shaded'));
        assert.deepEqual([next.label, next.value, next.note, next.tone], ['Next sun', 'From 2:15pm', 'In shade now', 'later']);
        assert.equal(sunGlance(condition('rain', 'Raining · sun from 4pm', 'Raining', 'rain')).note, 'Raining now');
        assert.equal(sunGlance(condition('rain', 'Rain likely · sun from 4pm', 'Rain likely', 'rain')).note, 'Rain likely first');
    });
    it('never promises sun the forecast doesn’t have', () => {
        const none = sunGlance(condition('shade', 'In shade for the rest of the day', 'In shade', 'shaded'));
        assert.deepEqual([none.tone, none.value, none.note], ['none', 'In shade', 'No more sun in today’s forecast']);
        assert.equal(sunGlance(condition('dark', 'After dark', 'After dark', 'night')).note, 'The sun has set');
        assert.equal(sunGlance(condition('dawn', 'Before sunrise · sunrise 6:31am', 'Before sunrise', 'night')).value, '6:31am');
        assert.equal(sunGlance(condition('unknown', 'Forecast unavailable', 'Forecast unavailable', null)), null);
        assert.equal(sunGlance(null), null);
    });
});

describe('bestGlance', () => {
    it('repeats the wind section’s best stretch, or why there is none', () => {
        assert.deepEqual(bestGlance({ best: { range: '1pm – 4pm', brief: '21°C · light wind' }, why: null }),
            { tone: 'sun', label: 'Best weather outside', value: '1pm – 4pm', note: '21°C · light wind' });
        assert.equal(bestGlance({ best: { range: '1pm – 4pm', brief: null }, why: null }, { hoursChecked: true }).label, 'Best time to visit');
        assert.equal(bestGlance({ best: null, why: 'heat' }).note, 'Extreme heat forecast');
        assert.equal(bestGlance({ best: null, why: 'none' }).value, 'None left today');
        assert.equal(bestGlance({ best: null, why: 'unknown' }), null, 'no wind forecast to judge by');
        assert.equal(bestGlance(null), null);
    });
    it('sends guests to the holiday hours when today’s closing time isn’t known, not to bad weather', () => {
        assert.deepEqual(bestGlance({ best: null, why: 'none' }, { hoursChecked: true, closingUnknown: true }),
            { tone: 'none', label: 'Best time to visit', value: 'Check today’s hours', note: 'Holiday closing time isn’t confirmed' });
        assert.equal(bestGlance({ best: { range: '1pm – 4pm', brief: null }, why: null }, { hoursChecked: true, closingUnknown: true }).value, '1pm – 4pm');
    });
});

describe('listedComforts', () => {
    const venue = { heating: 'fireplace', tags: ['Umbrellas', 'Heaters', 'Shaded'] };
    const offerings = venueOfferings(venue);
    it('lists warmth, cover and shade the venue names, with art that exists', () => {
        const list = listedComforts(venue, { offerings });
        assert.deepEqual(list.map(item => item.label), ['Fireplace', 'Outdoor heaters', 'Covered seating', 'Shaded seating']);
        for (const item of list) assert.ok(clay(item.icon), item.icon);
    });
    it('leaves out what a right-now update already shows', () => {
        const list = listedComforts(venue, { offerings, updates: [{ kind: 'heaters' }, { kind: 'umbrellas' }] });
        assert.deepEqual(list.map(item => item.key), ['fireplace', 'shaded']);
    });
    it('guesses nothing', () => {
        assert.deepEqual(listedComforts({ heating: 'no fireplace' }), []);
        assert.deepEqual(listedComforts(null), []);
    });
});

describe('live features', () => {
    const now = Date.parse('2026-10-19T00:00:00Z');
    it('gives every update kind its map pin glow', () => {
        for (const kind of Object.keys(UPDATE_KINDS)) assert.ok(updateFeature(kind), kind);
        assert.equal(updateFeature('nope'), null);
    });
    it('shows at most two medallions on a row, and none once they end', () => {
        let updates = startAreaUpdate([], { area: { id: 'a', name: 'Terrace', kind: 'open' }, kind: 'umbrellas', now });
        updates = startAreaUpdate(updates, { area: { id: 'a', name: 'Terrace', kind: 'open' }, kind: 'heaters', now });
        updates = startAreaUpdate(updates, { area: { id: 'b', name: 'Lounge', kind: 'inside' }, kind: 'fireplace', now });
        assert.deepEqual(liveRowFeatures({ areaUpdates: updates }, now).map(item => item.feature), ['fireplace', 'heaters']);
        assert.deepEqual(liveRowFeatures({ areaUpdates: updates }, now + 5 * 3600000), []);
        assert.deepEqual(liveRowFeatures(null, now), []);
    });
});

describe('uvView and airView', () => {
    it('follows the World Health Organization’s UV steps', () => {
        assert.deepEqual([0, 2.4, 2.6, 5, 6, 7.9, 10.4, 11].map(value => uvView(value).label),
            ['Low', 'Low', 'Moderate', 'Moderate', 'High', 'Very high', 'Very high', 'Extreme']);
        assert.equal(uvView(4.6).value, 5);
        assert.equal(uvView(30).position, 1);
        for (const bad of [null, undefined, NaN, -1, '5']) assert.equal(uvView(bad), null);
    });
    it('keeps the air label and shows its PM2.5', () => {
        const air = airView({ label: 'Good', pm25: 17.6 });
        assert.deepEqual([air.label, air.value, air.index], ['Good', 18, 1]);
        assert.ok(air.position > 0.25 && air.position < 0.5);
        assert.equal(airView({ label: 'Good' }).value, null);
        assert.equal(airView({ label: '–' }), null);
        assert.equal(airView(), null);
    });
});
