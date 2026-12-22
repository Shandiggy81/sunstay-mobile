import test from 'node:test';
import assert from 'node:assert/strict';
import { FORECAST_RANGE_DAYS, stayDateWeather, stayForecastText, typicalMonthLabel } from './stayDateWeather.js';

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

test('inside a week, a day the app has not loaded says when its forecast shows; only past a week is too early', () => {
    assert.equal(FORECAST_RANGE_DAYS, 7);
    assert.deepEqual(stayDateWeather({ ...sample, date: '2026-12-23' }), { status: 'later', leadDays: 1 });
    assert.equal(stayDateWeather({ ...sample, date: '2026-12-28' }).status, 'later');
    assert.equal(stayDateWeather({ ...sample, date: '2026-12-29' }).status, 'future');
    // Too early needs no data, so a failed or loading forecast cannot hide it.
    for (const state of [{ weather: null }, { weather: null, loading: true }, { unavailable: true }]) {
        assert.equal(stayDateWeather({ ...sample, ...state, date: '2027-07-15' }).status, 'future');
    }
    // A demo or stale forecast never promises when one will show.
    assert.equal(stayDateWeather({ ...sample, weather: { ...weather, source: 'demo' }, date: '2026-12-23' }).status, 'unavailable');
    assert.equal(stayDateWeather({ ...sample, today: '2026-12-25', date: '2026-12-26' }).status, 'unavailable');
});

test('each state has its own words, and none reads as a chance of sun or a promise', () => {
    assert.deepEqual(stayForecastText({ status: 'forecast', condition: 'Rain', min: 14, max: 22 }),
        { text: 'Rain · 14–22°C', detail: 'Central Melbourne, whole day. Not a balcony forecast.' });
    assert.deepEqual(stayForecastText({ status: 'future' }), { text: 'Too early for a forecast', detail: 'Check closer to the date.' });
    assert.deepEqual(stayForecastText({ status: 'later', leadDays: 1 }), { text: 'No forecast shown yet', detail: 'It shows here from the day before.' });
    assert.equal(stayForecastText({ status: 'later', leadDays: 3 }).detail, 'It shows here from 3 days before.');
    assert.equal(stayForecastText({ status: 'later', leadDays: 0 }).detail, 'It shows here on the day.');
    assert.equal(stayForecastText({ status: 'unavailable' }).text, 'Forecast unavailable');
    assert.equal(stayForecastText(undefined).text, 'Forecast unavailable');
    for (const status of ['future', 'later', 'loading', 'past', 'unavailable', 'unsupported']) {
        const { text, detail } = stayForecastText({ status, leadDays: 1 });
        assert.doesNotMatch(`${text} ${detail ?? ''}`, /%|chance|likely|probab|guarant|sunny/i, status);
    }
});

test('typical weather is named for the month of the date, never as a forecast', () => {
    assert.equal(typicalMonthLabel('2027-07-15'), 'Typical weather in July');
    assert.equal(typicalMonthLabel('2026-12-31'), 'Typical weather in December');
    assert.equal(typicalMonthLabel('2027-02-31'), 'Typical weather');
});
