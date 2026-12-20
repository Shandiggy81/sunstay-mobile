import test from 'node:test';
import assert from 'node:assert/strict';
import { homeMapCovered, homePreviewLabel, showHomeSunny } from './homeChrome.js';
const now = new Date('2026-10-19T00:00:00Z'); // 11am Melbourne

test('home time button follows existing presets and arbitrary preview minutes', () => {
    const label = minutes => homePreviewLabel({ minutes, now, weather: null });
    assert.equal(label(null), 'Now');
    assert.equal(label(660), '11am');
    assert.equal(homePreviewLabel({ minutes: 1200, now: new Date('2026-12-18T10:34:00Z') }), '8pm');
    assert.equal(label(720), 'Lunch');
    assert.equal(label(900), 'Arvo');
    assert.equal(label(870), '2:30pm');
    assert.equal(homePreviewLabel({ minutes: 1125, now, weather: { source: 'open-meteo', sys: { sunset: new Date('2026-10-19T08:44:00Z').getTime() / 1000 } } }), 'Golden hour');
    assert.equal(homePreviewLabel({ minutes: 870, now: new Date('2026-10-03T23:45:00Z') }), '2:30pm');
});
test('Sunny appears only on unobscured home', () => {
    assert.equal(showHomeSunny({}), true);
    assert.equal(showHomeSunny({ sheetExpanded: true, isMobile: false }), true);
    for (const flag of ['chatOpen', 'venueOpen', 'sheetExpanded', 'filtersOpen']) assert.equal(showHomeSunny({ [flag]: true }), false);
});

test('on a phone anything over the map covers it; on a laptop only a sun report does', () => {
    assert.equal(homeMapCovered({}), false);
    for (const flag of ['chatOpen', 'venueOpen', 'sheetExpanded', 'filtersOpen']) {
        assert.equal(homeMapCovered({ [flag]: true }), true, flag);
        assert.equal(homeMapCovered({ [flag]: true, isMobile: false }), false, `${flag} beside the map`);
    }
    assert.equal(homeMapCovered({ reportOpen: true }), true);
    assert.equal(homeMapCovered({ reportOpen: true, isMobile: false }), true);
});
