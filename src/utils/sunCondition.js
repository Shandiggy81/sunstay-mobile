import { outsideToday, shadeByHour } from './outsideToday.js';
import { sceneStretches, sceneTitle } from './clayScene.js';
import { outdoorSunSummary } from './outdoorSunSummary.js';
import { skyNow } from './skyNow.js';
import { formatHour } from './sunForecastState.js';

/**
 * The guest-facing sun condition at the chosen time: the words that replace the
 * old 0–100 sun score on list rows, the venue card's sticky header and screen
 * reader names.
 *
 * It is the card's own scene title (clayScene.js `sceneTitle`) for the card's
 * own day model (outsideToday.js), so a list row and its card say the same words
 * for the same venue and hour: "In the sun until 7:26pm", "Part sun until 4pm",
 * "In shade · sun from 2pm", "Cloudy · sun from 4pm", "After dark". In rain it
 * adds when the sun comes back to the seats, if it does today: "Rain likely ·
 * sun from 4pm". Without a forecast for that hour it says "Forecast unavailable"
 * and guesses nothing. The reading, thresholds and weather behind it are unchanged.
 *
 * @module utils/sunCondition
 */

export const FORECAST_UNAVAILABLE = 'Forecast unavailable';

const ICONS = Object.freeze({
    sun: 'sun', part: 'sun-cloud', shade: 'shaded', cloud: 'cloud', rain: 'rain', dawn: 'night', dark: 'night',
});

// The state's words without a time, for a narrow header; the full text, with its time, is on the card.
const SHORT = Object.freeze({
    sun: 'In the sun', part: 'Part sun', shade: 'In shade', cloud: 'Cloudy', dawn: 'Before sunrise', dark: 'After dark',
});

const condition = (state, text, short = SHORT[state] ?? text) => Object.freeze({
    state, text, spoken: text.replaceAll(' · ', ', '), short, icon: ICONS[state] ?? null,
});

export const UNAVAILABLE = condition('unknown', FORECAST_UNAVAILABLE);
export const AFTER_DARK = condition('dark', 'After dark');

// The first later hour with sun on the seats, before dark, or null.
function sunBackHour(model) {
    const states = Array.isArray(model?.hourStates) ? model.hourStates : [];
    for (let hour = (model?.selectedHour ?? states.length) + 1; hour < states.length; hour += 1) {
        if (states[hour] === 'sun' || states[hour] === 'part') return hour;
        if (states[hour] === 'dark') return null;
    }
    return null;
}

// "Raining" is only for rain falling now (#328); a rainy forecast hour is "Rain likely".
function rainCondition(model, raining) {
    const words = raining ? 'Raining' : 'Rain likely';
    const back = sunBackHour(model);
    return condition('rain', back == null ? words : `${words} · sun from ${formatHour(back)}`, words);
}

/**
 * What a condition says after its state's words: "sun from 4pm" for "Rain likely ·
 * sun from 4pm", "sunrise 6:02am" for "Before sunrise · sunrise 6:02am", or ''.
 *
 * @param {{ text: string, short: string }|null} value
 * @returns {string}
 */
export function conditionDetail(value) {
    const text = typeof value?.text === 'string' ? value.text : '';
    const lead = `${value?.short ?? ''} · `;
    return value?.short && text.startsWith(lead) ? text.slice(lead.length) : '';
}

/**
 * The condition for a day model's chosen hour, in the card's words.
 *
 * @param {ReturnType<typeof outsideToday>} model
 * @param {{ windows?: Array<{ start: Date|number, end: Date|number }>|null, timeZone?: string }} [options]
 *   the same building windows the card's scene uses, so a time sharpens to the same minute
 * @returns {Readonly<{ state: 'sun'|'part'|'shade'|'cloud'|'rain'|'dawn'|'dark'|'unknown', text: string, spoken: string, short: string, icon: string|null }>}
 */
export function sunCondition(model, { windows = null, timeZone } = {}) {
    const hour = model?.selectedHour;
    const state = Number.isInteger(hour) && Array.isArray(model.hourStates) ? model.hourStates[hour] ?? null : null;
    if (!state || !Object.hasOwn(ICONS, state)) return UNAVAILABLE;
    if (state === 'rain') return rainCondition(model, model.raining);
    const title = sceneTitle(model, { stretches: sceneStretches(model, { windows, timeZone }) });
    return title ? condition(state, title.text) : UNAVAILABLE;
}

const asDate = value => {
    const date = value instanceof Date ? value : Number.isFinite(value) ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};

/**
 * cardSunWindows() output (minute-rounded epoch ms, as a café row keeps it) as
 * the day outdoorSunSummary() reads, with Date windows. Null without windows.
 */
function summaryDay(sunDay) {
    if (!sunDay || !Array.isArray(sunDay.windows)) return null;
    const windows = sunDay.windows
        .map(window => ({ start: asDate(window?.start), end: asDate(window?.end) }))
        .filter(window => window.start && window.end);
    return { windows, sunrise: asDate(sunDay.sunrise), sunset: asDate(sunDay.sunset) };
}

/**
 * A venue's condition from what a list row has: the card's day model built from
 * the inputs the card passes (the venue's sun forecast, today's building windows
 * or the hourly sun curve, and the venue's sun reading for now), worked out
 * without the wind, which the condition does not use.
 *
 * `night` and `rain` are the row's badge, read from the city forecast at the
 * chosen time so the whole list turns to Night or Rain together; the words then
 * follow the badge rather than one venue's minute of sunset.
 *
 * @param {object} input
 * @param {object|null} input.forecast venueSunForecast() for the venue
 * @param {Array<number|null>|null} [input.curve] the profile's sun_hour_fraction
 * @param {object|null} [input.sunDay] today's building windows, cardSunWindows() shape (café rows)
 * @param {number|null} [input.sunFraction] resolveSunFraction(entry, null): the venue's reading for now, 0 to 1
 * @param {number|null} [input.selectedMinutes] the time control, or null for now
 * @param {string} [input.timeZone]
 * @param {boolean} [input.night] the row's Night badge
 * @param {'raining'|'likely'|null} [input.rain] the row's rain badge
 * @param {Date} [input.now]
 */
export function venueSunCondition({
    forecast, curve = null, sunDay = null, sunFraction = null, selectedMinutes = null,
    timeZone, night = false, rain = null, now = new Date(),
} = {}) {
    const day = summaryDay(sunDay);
    const windows = day ? day.windows : null;
    // The card's "Sun now" for a venue with building windows; the open sky otherwise.
    const summary = day ? outdoorSunSummary({ daily: day, forecast, now, timeZone }) : null;
    const model = forecast ? outsideToday({
        forecast,
        shade: shadeByHour({ windows, curve, timeZone }),
        windRows: [],
        live: { sunKind: (summary ?? forecast.now)?.kind ?? null, rain: skyNow(forecast)?.rain ?? null, sunFraction },
        selectedMinutes,
    }) : null;
    if (night) {
        const atNight = sunCondition(model, { windows, timeZone });
        return atNight.state === 'dawn' || atNight.state === 'dark' ? atNight : AFTER_DARK;
    }
    if (rain === 'raining' || rain === 'likely') return rainCondition(model, rain === 'raining');
    return sunCondition(model, { windows, timeZone });
}
