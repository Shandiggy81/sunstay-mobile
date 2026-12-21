import test from 'node:test';
import assert from 'node:assert/strict';
import { stayDateWeather } from './stayDateWeather.js';

const venue = { lat: -37.8136, lng: 144.9631, timeZone: 'Australia/Melbourne' };
const today = '2026-12-21';
const weather = { source: 'open-meteo', daily: {
    time: [today, '2026-12-22'], weather_code: [0, 61],
    temperature_2m_min: [0, 14], temperature_2m_max: [25, 22],
} };
const sample = { venue, weather, today, date: today };

test('only the selected date uses its own forecast, including genuine zero', () => {
    assert.deepEqual(stayDateWeather(sample), { status: 'forecast', condition: 'Clear', min: 0, max: 25 });
    assert.deepEqual(stayDateWeather({ ...sample, date: '2026-12-22' }), { status: 'forecast', condition: 'Rain', min: 14, max: 22 });
    assert.equal(stayDateWeather({ ...sample, date: '2026-12-30' }).status, 'future');
    assert.equal(stayDateWeather({ ...sample, date: '2026-12-20' }).status, 'past');
});

test('does not present regional, demo, missing or broken data as a forecast', () => {
    assert.equal(stayDateWeather({ ...sample, venue: { lat: -33.86, lng: 151.21 } }).status, 'unsupported');
    assert.equal(stayDateWeather({ ...sample, weather: { ...weather, source: 'demo' } }).status, 'unavailable');
    assert.equal(stayDateWeather({ ...sample, unavailable: true }).status, 'unavailable');
    assert.equal(stayDateWeather({ ...sample, weather: { ...weather, daily: { ...weather.daily, weather_code: [null] } } }).status, 'unavailable');
    assert.equal(stayDateWeather({ ...sample, date: '2026-02-31' }).status, 'unavailable');
});
