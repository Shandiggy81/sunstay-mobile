import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readChatWeather } from './chatWeather.js';
import { headerWeatherSummary } from './headerWeatherSummary.js';
import { sunnyAdvice } from './sunnyAdvice.js';
import { sunnyGreeting, sunnyWeatherLine } from './sunnyGreeting.js';
import { buildQuickReplies } from './sunnyQuickReplies.js';
import { buildSunnyContext } from './sunnyTools.js';
import { citySkyNow, listSunStatus, MELBOURNE_CBD, venueSunForecast } from './venueSun.js';

// Sunny's rain words against the top bar's and the list's, in the three
// weathers #328 checked: one sky-now verdict, worded the same everywhere.

// 27 Nov 2026 is daylight time in Melbourne (UTC+11). 3:30pm local:
const NOW = new Date(Date.UTC(2026, 10, 27, 4, 30));
const OFFSET = 11 * 3600;

/**
 * WeatherContext weather for 27 Nov at the CBD: one forecast slot for every
 * hour, and a current reading taken in hour `index` (weatherService marks it
 * with hourly._currentIndex).
 */
function cityWeather({ reading = {}, slot = {}, index = 15 } = {}) {
    const time = Array.from({ length: 24 }, (_, h) => `2026-11-27T${String(h).padStart(2, '0')}:00`);
    const s = { rain: 0, code: 3, cloud: 100, ...slot };
    return {
        source: 'open-meteo',
        main: { temp: 14, humidity: 90 },
        weather: [{ main: 'Clouds', description: 'overcast' }],
        clouds: { all: 100 },
        precipitation: 0,
        precipProbability: s.rain,
        utcOffsetSeconds: OFFSET,
        ...reading,
        hourly: {
            time,
            precipitation_probability: time.map(() => s.rain),
            weather_code: time.map(() => s.code),
            cloud_cover: time.map(() => s.cloud),
            _tzOffsetSeconds: OFFSET,
            _currentIndex: index,
        },
    };
}

const CLEAR_READING = { weather: [{ main: 'Clear', description: 'clear sky' }], clouds: { all: 5 } };
const RAINING_READING = { precipitation: 1.6, weather: [{ main: 'Rain', description: 'rain showers' }] };

const WEATHERS = {
    clear: cityWeather({ reading: CLEAR_READING, slot: { rain: 0, code: 0, cloud: 5 } }),
    // A dry reading in an hour forecast at 55%: the top bar said "Rain likely"
    // while Sunny, counting rain from 60%, said nothing about it.
    likely: cityWeather({ slot: { rain: 55 } }),
    raining: cityWeather({ reading: RAINING_READING, slot: { rain: 90, code: 63 } }),
};

/** Everything Sunny says about the weather, for one weather. */
function sunnyWords(weather, { now = NOW, hour = 15 } = {}) {
    const chips = buildQuickReplies(weather, hour, { now });
    const context = buildSunnyContext({ forecast: venueSunForecast({ venue: MELBOURNE_CBD, weather, now }), weather, now });
    return {
        line: sunnyWeatherLine(weather, { now }),
        greeting: sunnyGreeting(weather, { now }),
        tooltip: sunnyAdvice(weather, { now }).text,
        chips,
        sunnyAnswer: chips.find((chip) => chip.intent === 'sunny').response,
        rainNow: context.forecastToday?.rainNow,
    };
}

const said = (words) => [words.line, words.greeting, words.tooltip, words.sunnyAnswer, words.rainNow ?? ''].join(' | ');

describe("Sunny's rain words follow the top bar's verdict", () => {
    it('reads the same verdict as the top bar and the list', () => {
        for (const [name, rain] of [['clear', null], ['likely', 'likely'], ['raining', 'raining']]) {
            assert.equal(citySkyNow(WEATHERS[name], { now: NOW })?.rain ?? null, rain, name);
            assert.equal(readChatWeather(WEATHERS[name], { now: NOW }).rain, rain, name);
        }
        assert.equal(headerWeatherSummary(WEATHERS.clear, { now: NOW }).condition, 'Clear sky');
        assert.equal(headerWeatherSummary(WEATHERS.likely, { now: NOW }).condition, 'Rain likely');
        assert.equal(headerWeatherSummary(WEATHERS.raining, { now: NOW }).condition, 'Rain showers');
        const list = (weather) => listSunStatus(venueSunForecast({ venue: MELBOURNE_CBD, weather, now: NOW })).text;
        assert.match(list(WEATHERS.clear), /^Sunny · until/);
        assert.equal(list(WEATHERS.likely), 'Rain likely · no more sun today');
        assert.equal(list(WEATHERS.raining), 'Rain · no more sun today');
    });

    it('says nothing about rain under a clear sky', () => {
        const words = sunnyWords(WEATHERS.clear);
        assert.equal(words.line, 'Melbourne now: 14°, mostly clear');
        assert.equal(words.greeting, "G'day! I'm Sunny. What kind of spot are you after?");
        assert.equal(words.tooltip, '14° and sunny. Great for an outdoor table.');
        assert.equal(words.sunnyAnswer, "Ripper! UV isn't available right now. These are getting the best sun right now.");
        assert.equal(words.rainNow, undefined);
        assert.deepEqual(words.chips.slice(0, 4).map((chip) => chip.intent), ['after-work', 'sunny', 'rooftop', 'cloudy']);
        assert.doesNotMatch(said(words), /rain|wet/i);
    });

    it('says "rain likely", never "raining", when only the forecast has rain', () => {
        const words = sunnyWords(WEATHERS.likely);
        assert.equal(words.line, 'Melbourne now: 14°, rain likely');
        assert.equal(words.greeting, "G'day! I'm Sunny. Rain is likely, so I'd pick somewhere cosy and covered. What are you after?");
        assert.equal(words.tooltip, '14° with rain likely. A cosy spot with heaters suits today.');
        assert.equal(words.sunnyAnswer, 'Rain likely right now. These get the best sun when it clears.');
        assert.equal(words.rainNow, 'rain likely');
        assert.deepEqual(words.chips.slice(0, 4).map((chip) => chip.intent), ['after-work', 'indoor', 'sunny', 'cloudy']);
        assert.doesNotMatch(said(words), /raining|wet|getting the best sun/i);
    });

    it('says "raining" only with rain in the current reading', () => {
        const words = sunnyWords(WEATHERS.raining);
        assert.equal(words.line, 'Melbourne now: 14°, raining');
        assert.equal(words.greeting, "G'day! I'm Sunny. It's raining, so I'd pick somewhere cosy and covered. What are you after?");
        assert.equal(words.tooltip, '14° and raining. A cosy spot with heaters suits today.');
        assert.equal(words.sunnyAnswer, 'Raining right now. These get the best sun when it clears.');
        assert.equal(words.rainNow, 'raining');
        assert.deepEqual(words.chips.slice(0, 4).map((chip) => chip.intent), ['after-work', 'indoor', 'sunny', 'cloudy']);
        assert.doesNotMatch(said(words), /likely|getting the best sun/i);
    });

    it('drops a rainy reading from an earlier hour, as the top bar does', () => {
        // Weather is fetched once per page load: at 3:30pm the 2pm reading's rain no longer counts.
        const stale = cityWeather({ reading: RAINING_READING, slot: { rain: 10 }, index: 14 });
        assert.equal(headerWeatherSummary(stale, { now: NOW }).condition, 'Overcast');
        const words = sunnyWords(stale);
        assert.equal(words.line, 'Melbourne now: 14°, cloudy');
        assert.doesNotMatch(said(words), /rain|wet|storm/i);
    });

    it('keeps the rain words after dark, like the top bar', () => {
        // 10:30pm, with the reading taken at 10pm.
        const night = new Date(Date.UTC(2026, 10, 27, 11, 30));
        const weather = { ...cityWeather({ reading: RAINING_READING, slot: { rain: 90, code: 63 }, index: 22 }), isDay: false };
        assert.equal(headerWeatherSummary(weather, { now: night }).condition, 'Rain showers');
        const words = sunnyWords(weather, { now: night, hour: 22 });
        assert.equal(words.line, 'Melbourne now: 14°, raining');
        assert.match(words.greeting, /It's raining/);
        assert.equal(words.tooltip, '14° and raining. A cosy spot with heaters suits tonight.');
        assert.equal(words.rainNow, 'raining');
    });

    it('rewords every chip answer that promises sun while it rains', () => {
        for (const [hour, intent, rest] of [[8, 'morning', 'Here are a few good coffee spots.'], [12, 'lunch', 'These get the best sun when it clears.']]) {
            const clear = buildQuickReplies(WEATHERS.clear, hour, { now: NOW })[0];
            assert.equal(clear.intent, intent);
            assert.match(clear.response, /sun/);
            assert.equal(buildQuickReplies(WEATHERS.likely, hour, { now: NOW })[0].response, `Rain likely right now. ${rest}`);
            assert.equal(buildQuickReplies(WEATHERS.raining, hour, { now: NOW })[0].response, `Raining right now. ${rest}`);
        }
        // Answers with no sun promise keep their words in rain.
        for (const hour of [16, 19]) {
            assert.equal(buildQuickReplies(WEATHERS.raining, hour, { now: NOW })[0].response, buildQuickReplies(WEATHERS.clear, hour, { now: NOW })[0].response);
        }
        const answers = buildQuickReplies(WEATHERS.raining, 15, { now: NOW }).map((chip) => chip.response).join(' | ');
        assert.doesNotMatch(answers, /getting the best sun|bit of sun/);
    });

    it('takes a verdict the caller already has', () => {
        const sky = citySkyNow(WEATHERS.likely, { now: NOW });
        assert.equal(readChatWeather(WEATHERS.clear, { sky }).rain, 'likely');
        assert.equal(readChatWeather(WEATHERS.raining, { sky: null }).rain, null);
        assert.equal(sunnyWeatherLine(WEATHERS.clear, { sky }), 'Melbourne now: 14°, rain likely');
    });
});
