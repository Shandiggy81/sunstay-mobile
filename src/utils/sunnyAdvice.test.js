import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sunnyAdvice } from './sunnyAdvice.js';
import { headerWeatherSummary } from './headerWeatherSummary.js';
import { presentWind } from './presentWind.js';

const live = (overrides = {}) => ({
    main: { temp: 27.4, humidity: 40 },
    weather: [{ main: 'Clear', description: 'clear sky' }],
    clouds: { all: 5 },
    wind: { speed: 3 },
    precipProbability: 5,
    ...overrides,
});

describe('sunnyAdvice', () => {
    it('quotes exactly the temperature the header shows', () => {
        const weather = live();
        const header = headerWeatherSummary(weather, { windView: presentWind(weather) });
        const advice = sunnyAdvice(weather);
        assert.equal(header.temperature, '27°');
        assert.ok(advice.text.startsWith('27°'), advice.text);
        assert.equal(advice.basis, 'live');
    });

    it('never invents 22° when weather is the demo fallback', () => {
        const demo = live({ main: { temp: 22 }, source: 'demo', unavailable: true });
        const advice = sunnyAdvice(demo);
        assert.equal(advice.basis, 'unavailable');
        assert.doesNotMatch(advice.text, /\d+°/);
    });

    it('does not invent a reading when the temperature is missing', () => {
        const advice = sunnyAdvice(live({ main: {} }));
        assert.equal(advice.basis, 'unavailable');
        assert.doesNotMatch(advice.text, /\d+°/);
    });

    it('shows a loading line before weather arrives', () => {
        assert.equal(sunnyAdvice(null).basis, 'loading');
    });

    it('does not call a rainy day perfect for a stroll', () => {
        const advice = sunnyAdvice(live({ weather: [{ main: 'Rain', description: 'light rain' }], precipProbability: 80 }));
        assert.equal(advice.text, '27° and raining. A cosy spot with heaters suits today.');
        assert.doesNotMatch(advice.text, /sunny|stroll/i);
    });

    it('says rain is likely from a 50% chance, as the header does, and never "wet" without rain in the reading', () => {
        const likely = live({ precipProbability: 55 });
        assert.equal(headerWeatherSummary(likely).condition, 'Rain likely');
        assert.equal(sunnyAdvice(likely).text, '27° with rain likely. A cosy spot with heaters suits today.');
        assert.match(sunnyAdvice(live({ precipProbability: 45 })).text, /^27° and sunny/);
    });

    it('warns about storms before anything else', () => {
        const advice = sunnyAdvice(live({ weather: [{ main: 'Thunderstorm' }], wind: { speed: 15 } }));
        assert.match(advice.text, /storms/);
    });

    it('suggests shelter when it is windy', () => {
        const advice = sunnyAdvice(live({ windKmh: 38 }));
        assert.match(advice.text, /windy/);
    });

    it('handles hot, chilly and cloudy days', () => {
        assert.match(sunnyAdvice(live({ main: { temp: 34 } })).text, /^34° and hot/);
        assert.match(sunnyAdvice(live({ main: { temp: 9 } })).text, /chilly 9°/);
        assert.match(sunnyAdvice(live({ weather: [{ main: 'Clouds' }], clouds: { all: 85 } })).text, /cloudy/);
    });

    it('uses the same sky wording as the header', () => {
        // Open-Meteo "mostly clear" arrives as main "Clouds"; the header shows "Mostly clear".
        const advice = sunnyAdvice(live({ main: { temp: 17 }, weather: [{ main: 'Clouds', description: 'mostly clear' }], clouds: { all: 30 } }));
        assert.match(advice.text, /^17° and sunny/);
        const overcast = sunnyAdvice(live({ main: { temp: 17 }, weather: [{ main: 'Clouds', description: 'overcast' }], clouds: { all: 40 } }));
        assert.match(overcast.text, /cloudy/);
    });

    it('never calls a clear night sunny', () => {
        const advice = sunnyAdvice(live({ isDay: false, main: { temp: 18 } }));
        assert.equal(advice.text, '18° and a clear night. Good for a heated courtyard or rooftop.');
        assert.doesNotMatch(advice.text, /sunny/i);
    });

    it('points to warmth, not sun, on a chilly or cloudy night', () => {
        const chilly = sunnyAdvice(live({ isDay: false, main: { temp: 9 } }));
        assert.match(chilly.text, /chilly 9° tonight/);
        assert.doesNotMatch(chilly.text, /sunny/i);
        const cloudy = sunnyAdvice(live({ isDay: false, weather: [{ main: 'Clouds' }], clouds: { all: 85 } }));
        assert.match(cloudy.text, /cloudy tonight/);
        assert.doesNotMatch(cloudy.text, /sun windows/);
    });

    it('keeps daytime advice when the day flag is missing', () => {
        assert.match(sunnyAdvice(live()).text, /and sunny/);
        assert.match(sunnyAdvice(live({ isDay: true })).text, /and sunny/);
    });

    it('a venue pro tip wins over weather', () => {
        const advice = sunnyAdvice(live(), { proTip: '  Grab the corner table at 3pm. ' });
        assert.equal(advice.text, 'Pro tip: Grab the corner table at 3pm.');
        assert.equal(advice.basis, 'tip');
    });

    it('ignores a blank pro tip', () => {
        assert.equal(sunnyAdvice(live(), { proTip: '   ' }).basis, 'live');
    });
});

describe('extreme heat', () => {
    it('is about shade, even on a windy day', () => {
        const { text } = sunnyAdvice(live({ main: { temp: 38, feels_like: 37 }, apparentTemp: 37, windKmh: 45 }));
        assert.match(text, /very hot\. Somewhere shaded or inside/);
        const night = sunnyAdvice(live({ main: { temp: 34, feels_like: 36 }, apparentTemp: 36, windKmh: 10, isDay: false }));
        assert.match(night.text, /hot night/);
    });
});
