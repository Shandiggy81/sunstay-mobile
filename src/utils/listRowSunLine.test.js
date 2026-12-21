import test from 'node:test';
import assert from 'node:assert/strict';
import { listRowSunLine } from './listRowSunLine.js';
import { FORECAST_UNAVAILABLE, UNAVAILABLE } from './sunCondition.js';

// sunCondition() shapes: `short` is the state's words without a time.
const SHORT = { sun: 'In the sun', part: 'Part sun', shade: 'In shade', cloud: 'Cloudy', dawn: 'Before sunrise', dark: 'After dark' };
const c = (state, text, short = SHORT[state] ?? text) => ({ state, text, short });

test('the hour’s sun condition, then the wind', () => {
    assert.equal(listRowSunLine({ condition: c('sun', 'In the sun until 7:26pm'), windText: 'Calm' }), 'In the sun until 7:26pm · Calm');
    assert.equal(listRowSunLine({ condition: c('shade', 'In shade · sun from 2pm'), windText: ' Light wind ' }), 'In shade · sun from 2pm · Light wind');
    assert.equal(listRowSunLine({ condition: c('cloud', 'Cloudy') }), 'Cloudy');
});

test('a café row still loading its building windows, or a sun-moment row, shows the wind alone', () => {
    assert.equal(listRowSunLine({ condition: c('sun', 'In the sun until 4pm'), windText: 'Calm', hidden: true }), 'Calm');
    assert.equal(listRowSunLine({ condition: c('sun', 'In the sun until 4pm'), hidden: true }), null);
});

test('a row beside a Night or Rain badge leaves those words out, so it says them once', () => {
    assert.equal(listRowSunLine({ condition: c('dark', 'After dark'), windText: 'Calm', inBadge: true }), 'Calm');
    assert.equal(listRowSunLine({ condition: c('rain', 'Raining'), windText: 'Light wind', inBadge: true }), 'Light wind');
    assert.equal(listRowSunLine({ condition: c('rain', 'Rain likely'), inBadge: true }), null);
    // When the sun comes back today is not a repeat, so the line keeps it.
    assert.equal(listRowSunLine({ condition: c('rain', 'Rain likely · sun from 4pm', 'Rain likely'), windText: 'Calm', inBadge: true }), 'Sun from 4pm · Calm');
    assert.equal(listRowSunLine({ condition: c('rain', 'Raining · sun from 4pm', 'Raining'), windText: 'Calm', inBadge: true }), 'Sun from 4pm · Calm');
    // Without the badge the line keeps them.
    assert.equal(listRowSunLine({ condition: c('dark', 'After dark'), windText: 'Calm' }), 'After dark · Calm');
    assert.equal(listRowSunLine({ condition: c('rain', 'Rain likely'), windText: 'Calm' }), 'Rain likely · Calm');
});

test('before sunrise the line keeps the time beside the Night badge', () => {
    assert.equal(listRowSunLine({ condition: c('dawn', 'Before sunrise · sunrise 6:31am'), windText: 'Calm', inBadge: true }), 'Sunrise 6:31am · Calm');
    assert.equal(listRowSunLine({ condition: c('dawn', 'Before sunrise'), windText: 'Calm', inBadge: true }), 'Calm');
    assert.equal(listRowSunLine({ condition: c('dawn', 'Before sunrise · sunrise 6:31am'), windText: 'Calm' }), 'Before sunrise · sunrise 6:31am · Calm');
});

test('says the forecast is unavailable rather than inventing a condition', () => {
    assert.equal(listRowSunLine({ condition: UNAVAILABLE }), FORECAST_UNAVAILABLE);
    assert.equal(listRowSunLine({ condition: UNAVAILABLE, inBadge: true }), FORECAST_UNAVAILABLE);
});

test('missing parts never leave a dangling separator', () => {
    assert.equal(listRowSunLine({ windText: 'Breezy' }), 'Breezy');
    assert.equal(listRowSunLine(), null);
    assert.equal(listRowSunLine({ condition: c('sun', ' '), windText: '' }), null);
    assert.equal(listRowSunLine({ condition: { state: 'sun', text: 0 }, windText: {} }), null);
});
