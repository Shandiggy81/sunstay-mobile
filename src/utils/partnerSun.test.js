import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardSunSentence } from './outsideToday.js';
import { partnerDayModel, partnerSunLine } from './partnerSun.js';
import { sunSentence } from './venueSun.js';

// A Melbourne summer-time day (UTC+11), as in outsideToday.test.js.
const OFFSET = 39600;
const DAY = '2026-11-12';
const pad = value => String(value).padStart(2, '0');
const at = (hour, minute = 0) => new Date(`${DAY}T${pad(hour)}:${pad(minute)}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'], lat: -37.8136, lng: 144.9631, timeZone: 'Australia/Melbourne' };
const OPEN = Array(36).fill(0);
const WALLED = Array(36).fill(89);
const GARDEN = { label: 'beer garden', icon: 'beer-garden' };
const TERRACE = { label: 'terrace', icon: 'courtyard-terrace' };

function hourlyBlock({ cloud = () => 10, rainChance = () => 5, code = () => 1, rain = () => 0 } = {}) {
    const time = [];
    for (let i = 0; i < 48; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${pad(i % 24)}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(cloud), precipitation_probability: series(rainChance), weather_code: series(code), precipitation: series(rain),
        temperature_2m: series(() => 20), wind_speed_10m: series(() => 20), wind_direction_10m: series(() => 350),
        wind_gusts_10m: series(() => 30), relative_humidity_2m: series(() => 50),
    };
}
const weatherFor = (hourly, extra = {}) => ({
    main: { temp: 20, humidity: 50 }, wind: { speed: 20 / 3.6, deg: 350 }, windGusts: 30, hourly, utcOffsetSeconds: OFFSET, ...extra,
});
const CLEAR = weatherFor(hourlyBlock());
const RAINY = weatherFor(hourlyBlock({ cloud: () => 100, rainChance: () => 90, code: () => 63, rain: () => 1.6 }), { precipitation: 1.6 });

describe('partnerDayModel', () => {
    it('hands the wind section the guest card’s inputs', () => {
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, now: at(11) });
        assert.ok(day.wind.rows.length > 0);
        assert.equal(typeof day.wind.now.kmh, 'number');
        assert.equal(partnerDayModel({ venue: VENUE, weather: null, horizon: OPEN, now: at(11) }).wind, null);
    });

    it("the Sun tab gets the guest card's scene and sentence", () => {
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, now: at(14) });
        assert.equal(day.scene.state, day.model.hourStates[day.model.selectedHour]);
        assert.equal(day.sentence, cardSunSentence(day.model, day.summary?.sentence ?? sunSentence(day.forecast), day.scene?.title));
    });

    it('draws the guest card’s day for the venue: the hill, and the sun tile’s words', () => {
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, now: at(11) });
        assert.ok(day.model, 'the hill model');
        assert.equal(day.model.isNow, true);
        assert.equal(day.model.selectedHour, 11);
        assert.equal(day.model.shadeSource, 'windows');
        assert.equal(day.summary.state, 'sun-now');
        assert.match(day.summary.statText, /^Sun until \d{1,2}(:\d{2})?(am|pm)$/);
        assert.equal(day.model.lanes.find(lane => lane.hour === 11).sky, 'sun');
    });

    it('reads today’s skyline before the year-round curve, as the guest card does', () => {
        const microclimate = { sun_hour_fraction: Array(24).fill(0.2) };
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, microclimate, now: at(11) });
        assert.equal(day.model.shadeSource, 'windows');
        assert.equal(day.model.verdict.state, 'sun');
        assert.equal(partnerDayModel({ venue: VENUE, weather: CLEAR, microclimate, now: at(11) }).model.shadeSource, 'curve');
    });

    it('follows the app’s time of day, like the guest card’s slider', () => {
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: OPEN, now: at(11), selectedMinutes: 16 * 60 });
        assert.equal(day.model.isNow, false);
        assert.equal(day.model.selectedHour, 16);
        // The summary stays about now: the sun line on Today never moves with the slider.
        assert.equal(day.summary.state, 'sun-now');
    });

    it('buildings that block the sun all day read as shaded, with the space’s own icon', () => {
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: WALLED, now: at(11) });
        assert.equal(day.summary.statText, 'Shaded today');
        assert.deepEqual(partnerSunLine({ space: GARDEN, summary: day.summary }),
            { icon: 'beer-garden', text: 'Beer garden · Shaded today', state: 'no-sun', kind: 'shaded' });
    });

    it('rain in the reading leads, with the rain icon', () => {
        const day = partnerDayModel({ venue: VENUE, weather: RAINY, horizon: OPEN, now: at(11) });
        assert.equal(day.sky.kind, 'rain');
        const line = partnerSunLine({ space: TERRACE, summary: day.summary });
        assert.equal(line.icon, 'rain');
        assert.match(line.text, /^Terrace · (Raining|Rain likely)$/);
    });

    it('demo, unavailable or failed weather is not drawn as a forecast', () => {
        for (const input of [
            { weather: { ...CLEAR, source: 'demo' } },
            { weather: { ...CLEAR, unavailable: true } },
            { weather: CLEAR, weatherUnavailable: true },
            { weather: null },
        ]) {
            const day = partnerDayModel({ venue: VENUE, horizon: OPEN, now: at(11), ...input });
            assert.equal(day.model, null);
        }
    });

    it('without a stored horizon the hill still draws, but Today has no sun line', () => {
        const day = partnerDayModel({ venue: VENUE, weather: CLEAR, horizon: null, now: at(11) });
        assert.ok(day.model);
        assert.equal(day.summary, null);
        assert.equal(partnerSunLine({ space: GARDEN, summary: day.summary }), null);
    });

    it('no coordinates or no usable time zone: no day', () => {
        assert.equal(partnerDayModel({ venue: { ...VENUE, lat: null }, weather: CLEAR, now: at(11) }), null);
        assert.equal(partnerDayModel({ venue: { ...VENUE, lng: '' }, weather: CLEAR, now: at(11) }), null);
        assert.equal(partnerDayModel({ venue: { ...VENUE, timeZone: 'Not/A_Zone' }, weather: CLEAR, now: at(11) }), null);
        assert.equal(partnerDayModel({ venue: null }), null);
    });
});

describe('partnerSunLine', () => {
    const summary = { state: 'sun-now', kind: 'sun', statText: 'Sun until 4:10pm' };

    it('names the space and uses the guest card’s short sun text', () => {
        assert.deepEqual(partnerSunLine({ space: GARDEN, summary }), { icon: 'sun', text: 'Beer garden · Sun until 4:10pm', state: 'sun-now', kind: 'sun' });
        assert.equal(partnerSunLine({ space: TERRACE, summary: { state: 'after-sunset', kind: 'night', statText: 'Sun has set' } }).icon, 'night');
        assert.equal(partnerSunLine({ space: TERRACE, summary: { state: 'sun-now', kind: 'cloud', statText: 'Cloudy now' } }).icon, 'cloud');
    });

    it('has no line for shared spaces, room balconies, no space or no modelled day', () => {
        assert.equal(partnerSunLine({ space: { label: 'pool area', icon: 'umbrella', communal: true }, summary }), null);
        assert.equal(partnerSunLine({ space: { label: 'balcony', icon: 'sunny-balcony', room: { name: 'King' } }, summary }), null);
        assert.equal(partnerSunLine({ space: null, summary }), null);
        assert.equal(partnerSunLine({ space: GARDEN, summary: null }), null);
        assert.equal(partnerSunLine(), null);
    });
});
