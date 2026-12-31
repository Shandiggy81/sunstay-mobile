import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chatTempText, chatUvText, readChatWeather } from './chatWeather.js';

// Shape returned by weatherService.fetchOpenMeteoWeatherLive.
const live = {
  main: { temp: 13.4 },
  uvi: 3.2,
  clouds: { all: 40 },
  cloudCoverPct: 40,
  weather: [{ main: 'Clouds', description: 'partly cloudy' }],
  windKmh: 18,
  precipitation: 0,
  source: 'open-meteo',
};

describe('readChatWeather', () => {
  it('reads the fields WeatherContext provides', () => {
    const cw = readChatWeather(live);
    assert.deepEqual(cw, { available: true, temp: 13, uv: 3, cloud: 40, windKmh: 18, rain: null, extremeHeat: false });
    assert.equal(chatTempText(cw), '13°C');
    assert.equal(chatUvText(cw), "UV's at 3 right now");
  });

  it("reads rain from the top bar's verdict, not a rule of its own", () => {
    // Rain in the reading (a rain or drizzle code, or any amount) is "raining".
    assert.equal(readChatWeather({ ...live, weather: [{ main: 'Drizzle', description: 'light drizzle' }] }).rain, 'raining');
    assert.equal(readChatWeather({ ...live, precipitation: 0.4 }).rain, 'raining');
    assert.equal(readChatWeather({ ...live, precipitation: 0.1 }).rain, 'raining', 'the chat used to need 0.2 mm');
    // A dry reading with a 50%+ chance is only "likely"; the chat used to ignore it.
    assert.equal(readChatWeather({ ...live, precipProbability: 55 }).rain, 'likely');
    assert.equal(readChatWeather({ ...live, precipProbability: 45 }).rain, null);
    assert.equal(readChatWeather({ ...live, source: 'demo', precipitation: 3 }).rain, null);
  });

  it('returns nulls, not fake defaults, when values are missing', () => {
    const cw = readChatWeather({ source: 'open-meteo', weather: [] });
    assert.equal(cw.available, false);
    assert.equal(cw.temp, null);
    assert.equal(cw.uv, null);
    assert.equal(chatTempText(cw), null);
    assert.equal(chatUvText(cw), "UV isn't available right now");
  });

  it('treats the demo fallback, unavailable weather and no weather as unavailable', () => {
    assert.equal(readChatWeather({ ...live, source: 'demo' }).available, false);
    assert.equal(readChatWeather({ ...live, unavailable: true }).available, false);
    assert.equal(readChatWeather(null).available, false);
  });

  it('ignores the never-set weather.current fields', () => {
    const cw = readChatWeather({ current: { temp: 20, uvIndex: 0 } });
    assert.equal(cw.temp, null);
    assert.equal(cw.uv, null);
  });
});
