import test from 'node:test';
import assert from 'node:assert/strict';
import { venueStatTiles } from './venueStatTiles.js';
import { windChip } from './venueConditionChips.js';
import { formatGuestDate } from './balconySunEngine.js';

const forecast = { sunriseHour: 6, sunsetHour: 19, nowHour: 12, now: { kind: 'sun' }, sunUntil: 15, hasHourly: true };

test('three tiles show forecast words, sheltered wind and feels-like in Celsius, and no sun score', () => {
  const venue = { tags: ['Rooftop'] };
  const weather = { wind: { speed: 7 } };
  const tiles = venueStatTiles({ venue, weather, forecast, feelsLike: 15.2, score: 82.6 });
  const wind = windChip(venue, weather);
  assert.deepEqual(tiles, [
    { label: 'Sun now', icon: 'sun', value: 'Sun until 3pm' },
    { label: 'Wind here', icon: 'windsock', value: wind.text, note: `${wind.kmh} km/h` },
    { label: 'Feels like', icon: 'jacket', value: '15°C' },
  ]);
  assert.doesNotMatch(JSON.stringify(tiles), /score|out of 100|\b83\b/i);
});

test('shade and cloud icons follow the venue forecast, with warm thermometer', () => {
  for (const kind of ['shaded', 'cloud']) {
    const tiles = venueStatTiles({ forecast: { ...forecast, now: { kind } }, feelsLike: 20 });
    assert.equal(tiles[0].icon, kind);
    if (kind === 'shaded') assert.equal(tiles[0].value, 'Shaded now');
    assert.equal(tiles[2].icon, 'thermometer');
  }
});

test('missing data never fabricates weather or numbers', () => {
  const tiles = venueStatTiles({ feelsLike: null });
  assert.equal(tiles.length, 3);
  assert.equal(tiles[0].value, 'Sun times unavailable');
  assert.equal(tiles[1].value, 'Unavailable');
  assert.equal(tiles[1].note, null);
  assert.equal(tiles[2].value, '–');
});

test('comparison calendar dates retain their day regardless of room timezone', () => {
  assert.equal(formatGuestDate('2026-10-15T12:00:00Z', 'UTC'), 'Thu 15 Oct');
});

test('rain and cloud are the sky, not the sun', () => {
  // "Raining" needs rain in the current reading; a rainy forecast hour alone is "Rain likely" with its chance.
  const rain = venueStatTiles({ forecast: { ...forecast, now: { kind: 'rain', rain: 'raining', rainChance: 90 } }, feelsLike: 9 });
  assert.deepEqual(rain[0], { label: 'Right now', icon: 'rain', value: 'Raining' });
  assert.equal(rain[2].value, '9°C');
  const likely = venueStatTiles({ forecast: { ...forecast, now: { kind: 'rain', rain: 'likely', rainChance: 95 } } });
  assert.deepEqual(likely[0], { label: 'Right now', icon: 'rain', value: 'Rain likely · 95%' });
  assert.equal(venueStatTiles({ forecast: { ...forecast, now: { kind: 'rain' } } })[0].value, 'Rain likely');
  const cloud = venueStatTiles({ forecast: { ...forecast, now: { kind: 'cloud' } } });
  assert.deepEqual(cloud[0], { label: 'Right now', icon: 'cloud', value: 'Cloudy' });
  // The building-shaded summary's own kind wins over the city forecast.
  const shadedSummary = venueStatTiles({ forecast: { ...forecast, now: { kind: 'rain', rain: 'likely', rainChance: 80 } }, sunNow: { kind: 'rain', statText: 'Rain likely' } });
  assert.equal(shadedSummary[0].label, 'Right now');
  assert.equal(shadedSummary[0].value, 'Rain likely · 80%');
});
