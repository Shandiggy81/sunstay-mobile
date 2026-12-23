import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CONDITION_CLAUSE_ICONS, homeSheetClause, homeSummaryLabel, mapHomeSummary, slimClause } from './mapHomeSummary.js';
import { nameContainsLabel } from './labelInName.js';

test('home count uses the same rounded full-sun threshold as pins', () => {
    assert.deepEqual(mapHomeSummary([100, 75, 74.6, 74, 50, 0, null]), { total: 7, known: 6, fullSun: 3, partSun: 2 });
});
test('unknown scores and empty listings make no full-sun claim', () => {
    assert.deepEqual(mapHomeSummary([null, undefined, NaN, Infinity]), { total: 4, known: 0, fullSun: 0, partSun: 0 });
    assert.deepEqual(mapHomeSummary([]), { total: 0, known: 0, fullSun: 0, partSun: 0 });
});
test('night says after dark instead of a zero full-sun count', async () => {
    const { homeSunClause } = await import('./mapHomeSummary.js');
    const summary = mapHomeSummary([0, 0, 0]);
    assert.equal(homeSunClause(summary, 'night'), 'after dark');
    assert.equal(homeSunClause(summary, 'clear'), 'little direct sun now');
    assert.equal(homeSunClause(mapHomeSummary([100, 80]), null), '2 in full sun');
    assert.equal(homeSunClause(mapHomeSummary([null]), 'night'), null);
});

test('a patchy day leads with some sun, never "0 in full sun"', async () => {
    const { homeSunClause } = await import('./mapHomeSummary.js');
    assert.equal(homeSunClause(mapHomeSummary([60, 55, 74.4, 30]), null), '3 with some sun');
    assert.equal(homeSunClause(mapHomeSummary([90, 60]), null), '1 in full sun', 'full sun still wins');
    assert.equal(homeSunClause(mapHomeSummary(Array(1200).fill(60)), null), '1,200 with some sun');
    assert.equal(homeSunClause(mapHomeSummary([10, 49.4]), null), 'little direct sun now');
});

test('the home sheet clause icon matches its words', () => {
    const cosy = [{ hasCozy: true }, {}];
    const sunny = mapHomeSummary([100, 90, 60]);
    // The weather condition leads, day or night.
    assert.deepEqual(homeSheetClause({ venues: cosy, condition: 'wet', summary: sunny, rain: 'raining' }), { text: 'raining · 1 cosy and dry', icon: 'rain' });
    assert.deepEqual(homeSheetClause({ venues: cosy, condition: 'wet', summary: sunny, night: true, rain: 'likely' }), { text: 'rain likely · 1 cosy and dry', icon: 'rain' });
    assert.deepEqual(homeSheetClause({ venues: [], condition: 'cold', summary: sunny }), { text: 'chilly out', icon: 'jacket' });
    assert.deepEqual(homeSheetClause({ venues: [], condition: 'windy', summary: sunny }), { text: 'windy', icon: 'windsock' });
    assert.deepEqual(homeSheetClause({ venues: [], condition: 'grey', summary: sunny }), { text: 'overcast', icon: 'cloud' });
    // Fair weather falls back to the sun clause.
    assert.deepEqual(homeSheetClause({ venues: [], condition: 'fair', summary: sunny, night: true }), { text: 'after dark', icon: 'night' });
    assert.deepEqual(homeSheetClause({ venues: [], condition: 'fair', summary: sunny }), { text: '2 in full sun', icon: 'sun' });
    assert.deepEqual(homeSheetClause({ venues: [], condition: null, summary: mapHomeSummary([60, 55]) }), { text: '2 with some sun', icon: 'sun-cloud' });
    assert.deepEqual(homeSheetClause({ venues: [], condition: null, summary: mapHomeSummary([10]) }), { text: 'little direct sun now', icon: 'sun-cloud' });
});

test('no condition and no known scores: no clause and no icon', () => {
    assert.equal(homeSheetClause({ venues: [], condition: null, summary: mapHomeSummary([null]) }), null);
    assert.equal(homeSheetClause({ venues: [], condition: 'fair', summary: mapHomeSummary([]), night: true }), null);
});

test('every home sheet clause icon has a clay file', () => {
    for (const icon of [...Object.values(CONDITION_CLAUSE_ICONS), 'night', 'sun', 'sun-cloud']) {
        assert.ok(existsSync(new URL(`../assets/clay/${icon}.webp`, import.meta.url)), `missing ${icon}.webp`);
    }
});

test('homeSummaryLabel says the count and clause it shows, then that it opens the list', () => {
    const label = homeSummaryLabel({ mode: 'sun', count: '1,087 venues', clause: '391 in full sun' });
    assert.equal(label, '1,087 venues, 391 in full sun. Show venue list');
    assert.equal(nameContainsLabel(label, '1,087 venues 391 in full sun'), true);
    assert.equal(homeSummaryLabel({ mode: 'sun', count: '1 venue', clause: null }), '1 venue. Show venue list');
    assert.equal(homeSummaryLabel({ mode: 'sun', count: 'Loading venues…', clause: '' }), 'Loading venues. Show venue list');
    assert.equal(homeSummaryLabel({ mode: 'sun' }), 'Show venue list');
});

test('homeSummaryLabel leaves the clause out where the sheet does, and keeps After Dark as it was', () => {
    // The sheet shows the clause in Sun mode only.
    assert.equal(homeSummaryLabel({ mode: 'other', count: '12 venues', clause: 'after dark' }), '12 venues. Show venue list');
    const night = homeSummaryLabel({ mode: 'after-dark', count: '12 venues', clause: 'after dark' });
    assert.equal(night, "Show tonight's events");
    assert.equal(nameContainsLabel(night, "Tonight's events"), true);
});

test('the slim line drops the weather word its icon already shows, and keeps the rest', () => {
    assert.equal(slimClause('raining · 36 cosy and dry'), '36 cosy and dry');
    assert.equal(slimClause('rain likely · 1,200 cosy and dry'), '1,200 cosy and dry');
    assert.equal(slimClause('chilly out · 5 with heating'), '5 with heating');
    // Nothing after the weather word, or no weather word at all: say it as it is.
    for (const whole of ['raining', '391 in full sun', 'little direct sun now', 'after dark']) assert.equal(slimClause(whole), whole);
    assert.equal(slimClause(null), null);
    assert.equal(slimClause(undefined), null);
});
