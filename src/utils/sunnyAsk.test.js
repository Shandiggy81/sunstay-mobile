import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { asksAboutTonight, asksForFoodOrDrink, foodAndDrinkVenues, isVisitOnlyPlace, noMatchReply, sunnyMaySpeakOfSun } from './sunnyAsk.js';
import { buildQuickReplies, chipForText } from './sunnyQuickReplies.js';
import { suggestVenuesForTag } from './sunnySuggestions.js';
import { buildSunnyContext } from './sunnyTools.js';
import { sunnyFocusVenues } from './venueAmenities.js';
import { MELBOURNE_CBD, venueSunForecast } from './venueSun.js';

// The live rows behind the complaint (29 Dec 2026): places to visit, with no
// typeCategory, whose open sites score high for sun.
const NGV = { id: 'dv-29', venueName: 'NGV International', suburb: 'Southbank', vibe: 'Art gallery', typeCategory: null, typeLabel: 'Art gallery', tags: ['Free Entry'], lat: -37.8226, lng: 144.9689 };
const ACMI = { id: 'dv-30', venueName: 'ACMI', suburb: 'CBD', vibe: 'Screen culture museum', typeCategory: null, typeLabel: 'Screen culture museum', tags: ['Free Entry'], lat: -37.8175, lng: 144.9691 };
const FED = { id: 'dv-31', venueName: 'Federation Square', suburb: 'CBD', vibe: 'Public square', typeCategory: null, typeLabel: 'Public square', tags: ['Free Entry'], lat: -37.818, lng: 144.9691 };
// Rows without a typeCategory that are still somewhere to drink.
const BREWERY = { id: 'dv-04', venueName: 'CBCo Brewing', suburb: 'Port Melbourne', typeCategory: null, typeLabel: 'Brewery', tags: ['Beer Garden'], lat: -37.83, lng: 144.93 };
const STANDARD = { id: 'dv-23', venueName: 'The Standard', suburb: 'Fitzroy', typeCategory: null, typeLabel: 'Pub & bar', tags: ['Beer Garden', 'Outdoor Seating'], lat: -37.80, lng: 144.98 };
const FITZ_CAFE = { id: 'fz-1', venueName: 'Fitzroy Courtyard Cafe', suburb: 'Fitzroy', typeCategory: 'Bar', typeLabel: 'Cafe & Bar', tags: ['Outdoor Seating'], lat: -37.799, lng: 144.979 };
const ROOFTOP = { id: 'cbd-1', venueName: 'Good Heavens Rooftop', suburb: 'CBD', typeCategory: 'Bar', typeLabel: 'Rooftop bar', tags: ['Rooftop', 'Views'], lat: -37.812, lng: 144.965 };
const HOTEL = { id: 'h-1', venueName: 'City Hotel', suburb: 'CBD', typeCategory: 'Hotel', typeLabel: 'Hotel', tags: [], lat: -37.814, lng: 144.963 };
const VENUES = [NGV, ACMI, FED, BREWERY, STANDARD, FITZ_CAFE, ROOFTOP, HOTEL];
const LANDMARKS = new Set(['dv-29', 'dv-30', 'dv-31']);

// The landmarks score highest, as they did live.
const SCORE = { 'dv-29': 98, 'dv-30': 97, 'dv-31': 96, 'dv-04': 70, 'dv-23': 80, 'fz-1': 75, 'cbd-1': 85, 'h-1': 60 };
const scoreFor = (venue) => SCORE[venue.id] ?? null;
// Every venue has sun from 10am to 4pm and a "Long lunch" moment, landmarks too.
const visibleById = VENUES.map((v) => ({ id: v.id, name: v.venueName, lat: v.lat, lng: v.lng, sun_hour_fraction: Array.from({ length: 24 }, (_, h) => (h >= 10 && h < 16 ? 1 : 0)) }));
const sunMomentsById = new Map(VENUES.map((v) => [v.id, ['lunch']]));

// 29 Dec 2026 is daylight time in Melbourne (UTC+11). 12:30pm and 9pm local:
const NOON = new Date(Date.UTC(2026, 11, 29, 1, 30));
const NINE_PM = new Date(Date.UTC(2026, 11, 29, 10, 0));
const OFFSET = 11 * 3600;

/** WeatherContext weather for 29 Dec at the CBD, the same slot every hour, read in hour `index`. */
function cityWeather({ reading, slot, index = 12 }) {
    const time = Array.from({ length: 24 }, (_, h) => `2026-12-29T${String(h).padStart(2, '0')}:00`);
    return {
        source: 'open-meteo',
        main: { temp: 22, humidity: 50 },
        precipitation: 0,
        precipProbability: slot.rain,
        utcOffsetSeconds: OFFSET,
        ...reading,
        hourly: {
            time,
            precipitation_probability: time.map(() => slot.rain),
            weather_code: time.map(() => slot.code),
            cloud_cover: time.map(() => slot.cloud),
            _tzOffsetSeconds: OFFSET,
            _currentIndex: index,
        },
    };
}
const CLEAR = cityWeather({ reading: { weather: [{ main: 'Clear', description: 'clear sky' }], clouds: { all: 5 } }, slot: { rain: 0, code: 0, cloud: 5 } });
const OVERCAST = cityWeather({ reading: { weather: [{ main: 'Clouds', description: 'overcast clouds' }], clouds: { all: 100 } }, slot: { rain: 0, code: 3, cloud: 100 } });

const ids = (venues) => venues.map((v) => v.id);
const contextFor = (text, { weather = CLEAR, now = NOON } = {}) => {
    const forecast = venueSunForecast({ venue: MELBOURNE_CBD, weather, now });
    return buildSunnyContext({
        visibleById, venues: VENUES, sunMomentsById, forecast, weather, now,
        place: sunnyFocusVenues(text, VENUES),
        foodOrDrink: asksForFoodOrDrink(text),
        withSun: sunnyMaySpeakOfSun(text, forecast),
    });
};

describe('isVisitOnlyPlace', () => {
    it('picks out galleries, museums and squares, but keeps breweries, pubs, cafes and stays', () => {
        assert.deepEqual(VENUES.filter(isVisitOnlyPlace).map((v) => v.id), ['dv-29', 'dv-30', 'dv-31']);
        assert.equal(isVisitOnlyPlace({ typeCategory: null, typeLabel: 'Live music and theatre venue' }), true);
        assert.equal(isVisitOnlyPlace({ typeCategory: null, typeLabel: 'Beer garden & food trucks' }), false);
        assert.equal(isVisitOnlyPlace({ typeCategory: null }), false, 'no type at all is not called a landmark');
        assert.equal(isVisitOnlyPlace(null), false);
        assert.deepEqual(ids(foodAndDrinkVenues(VENUES)), ['dv-04', 'dv-23', 'fz-1', 'cbd-1', 'h-1']);
    });

    it('reads what an ask is after', () => {
        for (const ask of ['Lunch in Fitzroy', 'Somewhere outdoors for a drink', 'Rooftop bar tonight', 'coffee?']) assert.equal(asksForFoodOrDrink(ask), true, ask);
        for (const ask of ['Sunny spot right now', 'Which galleries by the river are worth a look?']) assert.equal(asksForFoodOrDrink(ask), false, ask);
        assert.equal(asksAboutTonight('Rooftop bar tonight'), true);
        assert.equal(asksAboutTonight('late lunch in the sun'), false);
    });
});

describe("Sunny's six asks, on fixed data", () => {
    it('1. Lunch in Fitzroy: Fitzroy first, and no gallery, museum or square to pick from', () => {
        const text = 'Lunch in Fitzroy';
        const clearChips = buildQuickReplies(CLEAR, 12, { now: NOON });
        assert.equal(chipForText(text, clearChips), null, 'a suburb goes to chat-sunny');
        const ctx = contextFor(text);
        assert.deepEqual(ctx.visibleVenues.slice(0, 2).map((v) => v.id), ['dv-23', 'fz-1']);
        assert.equal(ctx.placeAsked, 'Fitzroy');
        assert.equal(ctx.visibleVenues.some((v) => LANDMARKS.has(v.id)), false);
        assert.equal(ctx.visibleVenues[0].sunWindow, '10am–4pm', 'sun times still go with a clear forecast');
    });

    it('2. Somewhere outdoors for a drink: the beer-garden chip, with no landmark picks', () => {
        const chip = chipForText('Somewhere outdoors for a drink', buildQuickReplies(CLEAR, 16, { now: NOON }));
        assert.equal(chip?.intent, 'after-work');
        const picks = suggestVenuesForTag(VENUES, chip.tag, scoreFor);
        assert.deepEqual(ids(picks), ['dv-23', 'dv-04']);
        // At noon there is no after-work chip, so the ask goes to chat-sunny.
        assert.equal(chipForText('Somewhere outdoors for a drink', buildQuickReplies(CLEAR, 12, { now: NOON })), null);
        const ctx = contextFor('Somewhere outdoors for a drink');
        assert.equal(ctx.visibleVenues.some((v) => LANDMARKS.has(v.id)), false);
        assert.equal(ctx.visibleVenues[0].id, 'dv-04');
    });

    it('3. Sunny spot right now, clear: best sun now, from venues to sit at', () => {
        const chip = chipForText('Sunny spot right now', buildQuickReplies(CLEAR, 12, { now: NOON }));
        assert.equal(chip?.intent, 'sunny');
        assert.match(chip.response, /These are getting the best sun right now\.$/);
        assert.deepEqual(ids(suggestVenuesForTag(VENUES, chip.tag, scoreFor)), ['cbd-1', 'dv-23', 'fz-1']);
    });

    it('4. Sunny spot right now, overcast: says cloud is blocking the sun, never "best sun right now"', () => {
        const chip = chipForText('Sunny spot right now', buildQuickReplies(OVERCAST, 12, { now: NOON }));
        assert.equal(chip?.intent, 'sunny');
        assert.equal(chip.response, 'Cloud is blocking the sun right now. These get the best sun when it clears.');
        const lunch = buildQuickReplies(OVERCAST, 12, { now: NOON }).find((c) => c.intent === 'lunch');
        assert.equal(lunch.response, 'Cloud is blocking the sun right now. These get the best sun when it clears.');
    });

    it('5. Rooftop bar tonight: no sun times or sun moments for Sunny to promise, and no landmarks', () => {
        const text = 'Rooftop bar tonight';
        assert.equal(chipForText(text, buildQuickReplies(CLEAR, 18, { now: NOON })), null, '"tonight" goes to chat-sunny');
        const ctx = contextFor(text);
        assert.equal(ctx.visibleVenues.some((v) => LANDMARKS.has(v.id)), false);
        assert.equal(ctx.visibleVenues.some((v) => 'sunWindow' in v || 'sunMoments' in v), false);
        const atNight = contextFor('Rooftop bar', { now: NINE_PM });
        assert.equal(atNight.visibleVenues.some((v) => 'sunWindow' in v || 'sunMoments' in v), false, 'after sunset either way');
    });

    it('6. No matches: says so, with no venues offered', () => {
        const focus = sunnyFocusVenues('wheelchair accessible bar in Fitzroy', VENUES);
        assert.equal(focus.amenityMatches, 0);
        assert.equal(noMatchReply(focus), "I can't see a wheelchair accessible bar in Fitzroy listed on the map, so I won't guess. Try another suburb, or check with the venue.");
        assert.equal(noMatchReply(sunnyFocusVenues('dog friendly in Fitzroy', [{ ...STANDARD, tags: ['Dog friendly'] }])), null, 'a match goes on to Sunny');
        assert.equal(noMatchReply(sunnyFocusVenues('Lunch in Fitzroy', VENUES)), null, 'no feature asked');
    });
});

describe('where the sun stays out of it', () => {
    it('keeps sun times out without an hourly forecast, at night or for tonight', () => {
        const forecast = venueSunForecast({ venue: MELBOURNE_CBD, weather: CLEAR, now: NOON });
        assert.equal(sunnyMaySpeakOfSun('lunch', forecast), true);
        assert.equal(sunnyMaySpeakOfSun('lunch', null), false);
        assert.equal(sunnyMaySpeakOfSun('drinks tonight', forecast), false);
        assert.equal(sunnyMaySpeakOfSun('lunch', venueSunForecast({ venue: MELBOURNE_CBD, weather: CLEAR, now: NINE_PM })), false);
    });

    it('still sends landmarks when the ask is not for food or drink', () => {
        const ctx = contextFor('Which galleries by the river are worth a look?');
        assert.deepEqual(ctx.visibleVenues.filter((v) => LANDMARKS.has(v.id)).map((v) => v.id).sort(), ['dv-29', 'dv-30', 'dv-31']);
    });

    it('never says "best sun right now" at night or when the sky is unknown', () => {
        const night = buildQuickReplies(CLEAR, 21, { now: NINE_PM }).find((c) => c.intent === 'sunny');
        assert.equal(night.response, "The sun's down for today. These get the best sun tomorrow.");
        const unknown = buildQuickReplies({ main: { temp: 20 }, source: 'open-meteo' }, 12, { now: NOON }).find((c) => c.intent === 'sunny');
        assert.doesNotMatch(unknown.response, /best sun/);
        assert.match(unknown.response, /Here are a few spots worth a look\.$/);
        const noWeather = buildQuickReplies(null, 12, { now: NOON }).find((c) => c.intent === 'sunny');
        assert.doesNotMatch(noWeather.response, /best sun/);
    });
});
