import test from 'node:test';
import assert from 'node:assert/strict';
import { listRowSunLine } from './listRowSunLine.js';
import { isNightAt, listSunStatus, MELBOURNE_CBD, venueSunForecast } from './venueSun.js';

test('café day total takes precedence over the open-sky sun chip', () => {
    assert.equal(listRowSunLine({ rowSunLine: '8h 11m sun today', sunText: 'Sunny until 1pm', windText: 'Calm' }), '8h 11m sun today · Calm');
    assert.equal(listRowSunLine({ rowSunLine: 'No direct sun today', windText: 'Light wind' }), 'No direct sun today · Light wind');
});
test('other rows join existing words without the old Now prefix', () => {
    assert.equal(listRowSunLine({ sunText: 'Now: Sunny until 1pm', windText: 'Light wind' }), 'Sunny until 1pm · Light wind');
    assert.equal(listRowSunLine({ rowSunLine: ' ', sunText: ' Sun has set ', windText: ' Now: Calm ' }), 'Sun has set · Calm');
});
test('building-shaded and sun-moment rows never show the open-sky sun text', () => {
    // A café row whose shaded day is still loading shows the wind alone, not "Sunny until 1pm".
    assert.equal(listRowSunLine({ rowSunLine: null, sunText: 'Sunny until 1pm', windText: 'Calm', openSkyHidden: true }), 'Calm');
    assert.equal(listRowSunLine({ rowSunLine: '8h 11m sun today', sunText: 'Sunny until 1pm', windText: 'Calm', openSkyHidden: true }), '8h 11m sun today · Calm');
    assert.equal(listRowSunLine({ sunText: 'Sunny until 1pm', windText: 'Light wind', openSkyHidden: true }), 'Light wind');
    assert.equal(listRowSunLine({ sunText: 'Sunny until 1pm', openSkyHidden: true }), null);
});
test('missing parts do not produce dangling separators or invented claims', () => {
    assert.equal(listRowSunLine({ sunText: 'Sun times unavailable' }), 'Sun times unavailable');
    assert.equal(listRowSunLine({ windText: 'Breezy' }), 'Breezy');
    assert.equal(listRowSunLine(), null);
    assert.equal(listRowSunLine({ rowSunLine: null, sunText: 'Now: ', windText: '' }), null);
    assert.equal(listRowSunLine({ sunText: 0, windText: {} }), null);
});
test('a row whose badge says rain leaves the rain word out of its line, so it says it once', () => {
    assert.equal(listRowSunLine({ sunText: 'Rain · no more sun today', windText: 'Calm', rainInBadge: true }), 'No more sun today · Calm');
    assert.equal(listRowSunLine({ sunText: 'Rain likely · sun from 3pm', windText: 'Light wind', rainInBadge: true }), 'Sun from 3pm · Light wind');
    assert.equal(listRowSunLine({ sunText: 'Now: Rain likely · sun from 3pm', rainInBadge: true }), 'Sun from 3pm');
    // No rain badge (a dry hour on the time control): the line keeps its word.
    assert.equal(listRowSunLine({ sunText: 'Rain likely · sun from 3pm', windText: 'Calm' }), 'Rain likely · sun from 3pm · Calm');
    // Lines without a rain word are untouched: a café's clear-day hours, or sun now with rain picked later.
    assert.equal(listRowSunLine({ rowSunLine: '4h 59m sun today', windText: 'Calm', rainInBadge: true }), '4h 59m sun today · Calm');
    assert.equal(listRowSunLine({ sunText: 'Sunny until 1pm', windText: 'Calm', rainInBadge: true }), 'Sunny until 1pm · Calm');
    assert.equal(listRowSunLine({ sunText: 'Rain · no more sun today', openSkyHidden: true, rainInBadge: true }), null);
});

test('a row whose badge says Night leaves "After dark" out of its line, so it says it once', () => {
    assert.equal(listRowSunLine({ sunText: 'After dark', windText: 'Calm', nightInBadge: true }), 'Calm');
    assert.equal(listRowSunLine({ sunText: 'Now: After dark', windText: 'Light wind', nightInBadge: true }), 'Light wind');
    // No wind words: no line at all, never a dangling separator.
    assert.equal(listRowSunLine({ sunText: 'After dark', nightInBadge: true }), null);
    // The badge shows a score (an earlier hour on the time control): the line keeps its words.
    assert.equal(listRowSunLine({ sunText: 'After dark', windText: 'Calm' }), 'After dark · Calm');
    // Before sunrise the line is a time, and a café's line is its clear-day hours: both stay.
    assert.equal(listRowSunLine({ sunText: 'Sun up 6:31am', windText: 'Calm', nightInBadge: true }), 'Sun up 6:31am · Calm');
    assert.equal(listRowSunLine({ rowSunLine: '13h 2m sun today', sunText: 'After dark', windText: 'Calm', nightInBadge: true }), '13h 2m sun today · Calm');
    // A daytime line beside a Night badge (night picked on the time control) has nothing to drop.
    assert.equal(listRowSunLine({ sunText: 'Sunny · until 7pm', windText: 'Calm', nightInBadge: true }), 'Sunny · until 7pm · Calm');
});

test('the Night badge and the line read the same night from listSunStatus', () => {
    // 9pm and 5am in Melbourne on 19 Oct 2026 (UTC+11); sunrise and sunset need no weather.
    const at = iso => venueSunForecast({ venue: MELBOURNE_CBD, weather: null, now: new Date(iso) });
    const night = at('2026-10-19T10:00:00Z');
    assert.equal(isNightAt(night), true);
    assert.equal(listRowSunLine({ sunText: listSunStatus(night).text, windText: 'Calm', nightInBadge: true }), 'Calm');
    const dawn = at('2026-10-18T18:00:00Z');
    assert.equal(isNightAt(dawn), true);
    assert.equal(listRowSunLine({ sunText: listSunStatus(dawn).text, windText: 'Calm', nightInBadge: true }), 'Sun up 6:31am · Calm');
});
