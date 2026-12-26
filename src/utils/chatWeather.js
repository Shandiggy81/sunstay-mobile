/**
 * What Sunny's chat can truthfully say about the weather, read from the
 * WeatherContext object (weatherService: main.temp, uvi, cloudCoverPct /
 * clouds.all, weather[0].main). Missing values are null, never a default:
 * the chat used to read weather.current.*, which is never set, so it always
 * said 20°C and UV 0.
 *
 * Rain is the sky-now verdict the top bar, home sheet, list and cards word
 * (citySkyNow, skyNow.js), not a rule of the chat's own: `rain` is 'raining'
 * only with rain in the current reading, 'likely' when the reading is dry but
 * this hour's forecast is rain, otherwise null.
 *
 * `extremeHeat` is the home list's rule too: a feels-like at or over 34°.
 */

import { chatWindKmh } from './windUnits.js';
import { citySkyNow } from './venueSun.js';
import { EXTREME_HEAT_FEELS_C } from '../data/windIntelligence.js';

const finite = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * @param {object|null} weather WeatherContext weather
 * @param {{ now?: Date, sky?: ReturnType<typeof citySkyNow> }} [options] `sky` when the caller already has it
 */
export function readChatWeather(weather, { now = new Date(), sky } = {}) {
  const empty = { available: false, temp: null, uv: null, cloud: null, windKmh: null, rain: null, extremeHeat: false };
  if (!weather || typeof weather !== 'object' || weather.unavailable || weather.source === 'demo') return empty;

  const temp = finite(weather.main?.temp) ?? finite(weather.temp);
  const uv = finite(weather.uvi) ?? finite(weather.uvIndex);
  const cloud = finite(weather.cloudCoverPct) ?? finite(weather.clouds?.all);
  const feels = finite(weather.apparentTemp) ?? finite(weather.main?.feels_like);
  const verdict = sky === undefined ? citySkyNow(weather, { now }) : sky;

  return {
    available: temp != null || uv != null || cloud != null,
    temp: temp == null ? null : Math.round(temp),
    uv: uv == null ? null : Math.round(uv),
    cloud,
    windKmh: chatWindKmh(weather),
    rain: verdict?.rain ?? null,
    extremeHeat: feels != null && feels >= EXTREME_HEAT_FEELS_C,
  };
}

/** "13°C", or null when the temperature is unknown. */
export function chatTempText(cw) {
  return cw?.temp == null ? null : `${cw.temp}°C`;
}

/** "UV's at 3 right now" / "UV isn't available right now". */
export function chatUvText(cw) {
  return cw?.uv == null ? "UV isn't available right now" : `UV's at ${cw.uv} right now`;
}
