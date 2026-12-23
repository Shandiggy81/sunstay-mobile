import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SUN_RATINGS, facingWord, forecastEffect, seasonSun, sunEdges, sunMinutes, sunRating } from './outdoorSun.js';
import { demoSunDay } from './bookingDemo.js';
import { dateForecastSpans } from './dayGraph.js';
import { BOOKING_DEMO_LISTINGS } from '../data/bookingDemoListings.js';

const listing = id => BOOKING_DEMO_LISTINGS.find(item => item.id === id);

describe('sunRating', () => {
    it('names the hours of direct sun, and never a number out of 100', () => {
        assert.deepEqual([0, 1, 179, 180, 359, 360, 900].map(m => sunRating(m).key), ['none', 'little', 'little', 'good', 'good', 'lots', 'lots']);
        for (const bad of [null, undefined, NaN, -1, '200']) assert.equal(sunRating(bad), null);
    });
    it('places the marker inside its own step', () => {
        for (let minutes = 0; minutes <= 960; minutes += 7) {
            const { index, position } = sunRating(minutes);
            assert.ok(position > index / SUN_RATINGS.length && position < (index + 1) / SUN_RATINGS.length, `${minutes}`);
        }
    });
});

describe('sunEdges and facingWord', () => {
    it('says who gets the sunrise and who gets the sunset', () => {
        const east = sunEdges(demoSunDay(listing('first-light'), '2026-10-27'));
        assert.equal(east.sunrise.gets, true);
        assert.equal(east.sunrise.note, 'You get the sunrise');
        assert.equal(east.sunset.gets, false);
        assert.match(east.sunset.note, /^Sun here until 1[12]:\d\dpm$/);
        const west = sunEdges(demoSunDay(listing('amber-roof'), '2026-10-27'));
        assert.equal(west.sunset.note, 'You get the sunset');
        assert.match(west.sunrise.note, /^Sun here from 1:\d\dpm$/);
    });
    it('claims neither when no sun reaches the space', () => {
        const none = sunEdges({ windows: [], sunrise: Date.parse('2026-10-26T19:20:00Z'), sunset: Date.parse('2026-10-27T08:50:00Z'), timezone: 'Australia/Melbourne' });
        assert.deepEqual([none.sunrise.gets, none.sunrise.note, none.sunset.gets, none.sunset.note], [false, 'No direct sun', false, 'No direct sun']);
        assert.equal(sunEdges(null), null);
    });
    it('names the direction, or the open sky', () => {
        assert.deepEqual([90, 270, 0, null, undefined].map(facingWord), ['East', 'West', 'North', 'Open sky', 'Open sky']);
    });
});

describe('seasonSun', () => {
    it('models all four southern seasons and marks the chosen date’s', () => {
        const courtyard = listing('garden-loft');
        const seasons = seasonSun('2026-12-28', day => sunMinutes(demoSunDay(courtyard, day)));
        assert.deepEqual(seasons.map(s => s.key), ['summer', 'autumn', 'winter', 'spring']);
        assert.deepEqual(seasons.filter(s => s.chosen).map(s => s.key), ['summer']);
        assert.equal(Math.max(...seasons.map(s => s.share)), 1);
        for (const season of seasons) assert.ok(season.minutes > 0, season.key);
    });
    it('is left out when any season can’t be modelled', () => {
        assert.equal(seasonSun('2026-12-28', () => null), null);
        assert.equal(seasonSun('soon', () => 10), null);
        assert.deepEqual(seasonSun('2026-07-01', () => 0).map(s => s.share), [0, 0, 0, 0]);
    });
});

describe('the forecast against the clear-day sun', () => {
    it('speaks only for a date the forecast covers', () => {
        for (const status of ['future', 'later', 'loading', 'unavailable', 'past', 'unsupported']) assert.equal(forecastEffect({ status, condition: 'Rain' }), null);
        assert.match(forecastEffect({ status: 'forecast', condition: 'Showers' }), /^Rain is forecast/);
        assert.match(forecastEffect({ status: 'forecast', condition: 'Overcast' }), /^Cloud is forecast/);
        assert.match(forecastEffect({ status: 'forecast', condition: 'Partly Cloudy' }), /^Some cloud/);
        assert.match(forecastEffect({ status: 'forecast', condition: 'Clear' }), /^A clear sky/);
    });
    it('hatches only the chosen date’s own hours', () => {
        const day = '2026-10-20';
        const time = Array.from({ length: 48 }, (_, i) => `2026-10-${19 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`);
        const wet = i => i >= 24 && [15, 16].includes(i % 24);
        const weather = { hourly: { time, cloud_cover: time.map((_, i) => wet(i) ? 95 : 5), weather_code: time.map((_, i) => wet(i) ? 63 : 0),
            precipitation_probability: time.map((_, i) => wet(i) ? 90 : 0), precipitation: time.map((_, i) => wet(i) ? 2 : 0) } };
        const sun = demoSunDay(listing('amber-roof'), day);
        const spans = date => dateForecastSpans({ weather, date, sunrise: sun.sunrise, sunset: sun.sunset });
        assert.deepEqual(spans(day), [{ start: Date.parse('2026-10-20T04:00:00Z'), end: Date.parse('2026-10-20T06:00:00Z'), kind: 'rain' }]);
        assert.deepEqual(spans('2026-10-19'), []);
        assert.deepEqual(spans('2026-10-25'), [], 'no forecast for that date');
        assert.deepEqual(dateForecastSpans({ date: day }), []);
    });
});
