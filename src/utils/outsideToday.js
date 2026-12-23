/**
 * The venue card's "outside" block: one verdict for sun and wind together,
 * and today's sun and wind drawn on a single time axis.
 *
 * It adds no new source of truth. The sky for each hour is the card's own sun
 * forecast (venueSunForecast), the shade is the venue's sun windows or scored
 * hourly curve, and the wind rows are the same ones the Wind & comfort panel
 * shows. This file only lines them up by venue-local hour, so the headline,
 * the strip and the tiles cannot disagree with the rest of the card.
 */
import { compassPoint } from './comfortDisplay.js';
import { PART_SUN_FRACTION, SUN_CURVE_SLOTS } from './microclimate.js';
import { outdoorHourStates, outdoorSlot, outdoorVerdict } from './outdoorVerdict.js';
import { formatHour, slotForecastShare } from './sunForecastState.js';
import { windBand, windWord } from './venueConditionChips.js';
import { venueHour, venueTimeParts } from './venueTime.js';
import { rowWindKmh } from './windComfortView.js';
import { toWindKmh, windDegrees } from './windUnits.js';
import { venueDayBounds } from './balconySunEngine.js';
import { generateHourlyForecast, getComfortZone, getVenueWindExposure, getWindWarning, measuredWindOptions, readWindSpeed, resolveVenueWindFactor } from '../data/windIntelligence.js';

const HOURS_IN_DAY = 24;
const WIND_LEVELS = Object.freeze(['green', 'light', 'yellow', 'orange', 'red']);
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const clamp01 = value => Math.min(1, Math.max(0, value));

/** The verdict's wind level for a speed at the venue, on the list chip's bands. */
export function verdictWindLevel(kmh) {
    const band = windBand(kmh);
    return band == null ? null : WIND_LEVELS[band];
}

function localHour(value, timeZone) {
    const ms = value instanceof Date ? value.getTime() : finite(value);
    if (ms == null || Number.isNaN(ms)) return null;
    try { return venueHour(new Date(ms), timeZone); } catch { return null; }
}

/**
 * How much sun each venue-local hour gets on a clear day, 0 to 1.
 *
 * Today's windows come first: the stored skyline against today's sun path,
 * the same windows as the card's sun moments, so the day and the moments
 * agree. The year-round curve stands in when there are no windows, and
 * without either the shade is unknown. (The score ring still reads the curve
 * until the server follow-up.)
 *
 * @param {{ windows?: Array<{start: Date|number, end: Date|number}>|null, curve?: Array<number|null>|null, timeZone?: string }} input
 * @returns {{ source: 'windows'|'curve'|null, hours: Array<number|null> }}
 */
export function shadeByHour({ windows = null, curve = null, timeZone = 'Australia/Melbourne' } = {}) {
    if (Array.isArray(windows)) {
        const spans = windows
            .map(window => [localHour(window?.start, timeZone), localHour(window?.end, timeZone)])
            .filter(([start, end]) => start != null && end != null && end > start);
        // No windows at all is an answer too: the buildings block the sun all day.
        return {
            source: 'windows',
            hours: Array.from({ length: HOURS_IN_DAY }, (_, hour) => clamp01(spans.reduce(
                (sum, [start, end]) => sum + Math.max(0, Math.min(end, hour + 1) - Math.max(start, hour)), 0))),
        };
    }
    if (Array.isArray(curve) && curve.length === SUN_CURVE_SLOTS) {
        const hours = curve.map(value => (value == null || finite(Number(value)) == null ? null : clamp01(Number(value))));
        if (hours.some(value => value != null)) return { source: 'curve', hours };
    }
    return { source: null, hours: Array(HOURS_IN_DAY).fill(null) };
}

/**
 * The wind rows that belong to one venue-local day. A forecast that starts
 * part-way through today runs on into tomorrow, and tomorrow's 9am must not
 * be drawn as this morning's.
 *
 * @param {Array<{ time?: Date }>} rows generateHourlyForecast() rows
 * @param {string} dayKey venue-local YYYY-MM-DD
 * @param {string} [timeZone]
 */
export function rowsForLocalDay(rows, dayKey, timeZone = 'Australia/Melbourne') {
    if (!Array.isArray(rows) || typeof dayKey !== 'string') return [];
    return rows.filter((row) => {
        if (!(row?.time instanceof Date) || Number.isNaN(row.time.getTime())) return false;
        try { return venueTimeParts(row.time, timeZone).date === dayKey; } catch { return false; }
    });
}

// The moment-by-moment reading for "now" beats the hour's average: a venue in
// its sun window at 3:10pm is in the sun, even if the hour as a whole is 60%.
// Only when the shade is the year-round curve does the score's own reading for
// now set how strong that sun is, so "sunny" or "part sun" matches the number
// beside it. Today's windows already answer it, as the sun moments do.
function applyLiveSun(entry, sunKind, sunFraction, rainLikely = false) {
    if (sunKind === 'night') return { ...entry, isDaylight: false, skyKnown: true };
    if (sunKind === 'sun') return { ...entry, isDaylight: true, skyKnown: true, rain: false, sunFraction: Math.max(sunFraction ?? 1, PART_SUN_FRACTION), skyClearness: null };
    if (sunKind === 'shaded') return { ...entry, isDaylight: true, skyKnown: true, rain: false, sunFraction: 0, skyClearness: null };
    if (sunKind === 'cloud') return { ...entry, isDaylight: true, skyKnown: true, rain: false, sunFraction: Math.max(entry.sunFraction, PART_SUN_FRACTION), skyClearness: 0 };
    if (sunKind === 'rain') return { ...entry, isDaylight: true, skyKnown: true, rain: true, rainLikely };
    return entry;
}

/**
 * @param {object} input
 * @param {object|null} input.forecast venueSunForecast() result: the sky for each local hour, sunrise, sunset and now
 * @param {{ hours: Array<number|null> }|null} [input.shade] shadeByHour() result
 * @param {Array<object>} [input.windRows] generateHourlyForecast() rows covering the venue's local day
 * @param {{ sunKind?: string|null, rain?: 'raining'|'likely'|null, sunFraction?: number|null, windKmh?: number|null, feelsLike?: number|null, windFrom?: number|null, windSource?: string|null }|null} [input.live]
 *   what the card already shows for this moment, so "now" matches its tiles. `sunFraction` is the sun score's reading for now (0 to 1), if the venue has one;
 *   it is used only when the shade is the year-round curve.
 *   `rain` is the sky-now verdict's rain: 'likely' words a rainy now as forecast, not as falling
 * @param {number|null} [input.selectedMinutes] the app's time-of-day slider (minutes past local midnight), or null for now
 * @returns {null | {
 *   isNow: boolean, nowHour: number, selectedHour: number, timeLabel: string, whenLabel: string, spoken: string,
 *   shadeSource: 'windows'|'curve'|null,
 *   verdict: null | { state: string, headline: string, sunSentence: string, feelsSentence: string },
 *   range: { start: number, end: number }, sunriseHour: number|null, sunsetHour: number|null, marker: number,
 *   lanes: Array<{ hour: number, label: string, sun: string, sky: 'sun'|'cloud'|'rain'|'night'|'unknown', share: number,
 *     forecast: number|null, windKmh: number|null, windBand: number|null, estimated: boolean }>,
 *   hourStates: Array<'sun'|'part'|'shade'|'cloud'|'rain'|'dawn'|'dark'|null>, the verdict's state for each local hour
 *     without the wind (now from the live reading; null where the sky isn't known), for the clay scene,
 *   raining: boolean, rain falling now (the live reading says so), not forecast rain,
 *   readout: { windWord: string|null, windKmh: number|null, feelsLike: number|null, rainChance: number|null, estimated: boolean,
 *     windFrom: number|null, windPoint: string|null }, `windFrom` in degrees and `windPoint` its compass point ('SW'),
 *   extremeHeatHours: number[], hours from now classified extreme by the comfort scale (visit advice only),
 *   slots: Array<{ hour: number, label: string, words: string, good: boolean }>, from now to the end of the day
 *     (dark, dawn and unknown-sky hours left out, and hours with no wind forecast skipped),
 * }} null when there is no hourly sky to draw
 */
export function outsideToday(input = {}) {
    const { forecast, shade = null, windRows = [], live = null, selectedMinutes = null } = input ?? {};
    const sky = Array.isArray(forecast?.hours) && forecast.hours.length === HOURS_IN_DAY ? forecast.hours : null;
    const nowDecimal = finite(forecast?.nowHour);
    if (!sky || nowDecimal == null || !forecast.hasHourly) return null;

    const nowHour = Math.min(HOURS_IN_DAY - 1, Math.max(0, Math.floor(nowDecimal)));
    const hourOf = minutes => Math.floor((((Math.round(minutes) % 1440) + 1440) % 1440) / 60);
    const picked = finite(selectedMinutes);
    // Only no selection follows the clock; 8 pm is still a pick after sunset.
    const isNow = picked == null;
    const selectedHour = isNow ? nowHour : hourOf(picked);

    const rowByHour = new Map();
    for (const row of Array.isArray(windRows) ? windRows : []) {
        if (Number.isInteger(row?.hour) && !rowByHour.has(row.hour)) rowByHour.set(row.hour, row);
    }
    const liveSource = live?.windSource ?? null;

    const sunrise = finite(forecast.sunriseHour);
    const sunset = finite(forecast.sunsetHour);
    const hasSunTimes = sunrise != null && sunset != null && sunrise < sunset;
    // An hour is daylight when most of it is, so "full sun until 8pm" never
    // runs an hour past an 8:05pm sunset.
    const daylightAt = (hour, slot) => (hasSunTimes ? hour + 0.5 >= sunrise && hour + 0.5 < sunset : slot?.kind !== 'night');

    const base = sky.map((slot, hour) => {
        const row = rowByHour.get(hour) ?? null;
        const windKmh = row ? toWindKmh(rowWindKmh(row)) : null;
        return {
            hour,
            isDaylight: daylightAt(hour, slot),
            // 'day' is daylight with no forecast for the hour: the sky is not known.
            skyKnown: slot?.kind !== 'day',
            rain: slot?.kind === 'rain',
            sunFraction: finite(shade?.hours?.[hour]) ?? 1,
            skyClearness: slot?.kind === 'cloud' ? 0 : null,
            // So the words never deny the sun a cloudy hour still gets (outdoorVerdict.js).
            forecastShare: slotForecastShare(slot),
            windKmh,
            windLevel: verdictWindLevel(windKmh),
            feelsLike: finite(row?.feelsLike),
            windFrom: windDegrees(row?.windDirection),
            rainChance: finite(slot?.rainChance),
            // Not this venue's own shelter figure, or no forecast for the hour.
            estimated: Boolean(row) && (row.source === 'estimate'
                || (liveSource != null && liveSource !== 'type' && row.windExposure?.source === 'type')),
        };
    });

    // "Now" uses what the card already shows for this moment.
    const withLive = base.map((entry) => {
        if (entry.hour !== nowHour || !live) return entry;
        const windKmh = toWindKmh(live.windKmh) ?? entry.windKmh;
        // With today's windows as the shade, the score's year-round reading is left out (see applyLiveSun).
        const sunFraction = shade?.source === 'windows' || finite(live.sunFraction) == null ? null : clamp01(live.sunFraction);
        return applyLiveSun({
            ...entry,
            windKmh,
            windLevel: verdictWindLevel(windKmh),
            feelsLike: finite(live.feelsLike) ?? entry.feelsLike,
            windFrom: live.windFrom === undefined ? entry.windFrom : windDegrees(live.windFrom),
            estimated: toWindKmh(live.windKmh) == null ? entry.estimated : false,
        }, live.sunKind ?? null, sunFraction, live.rain === 'likely');
    });

    // The strip draws each hour's sun even where the wind is missing.
    const withoutWind = entry => ({ ...entry, windKmh: 0, feelsLike: 0, windLevel: 'green', windFrom: null });
    const sunStates = outdoorHourStates(base.map(withoutWind));
    const liveStates = outdoorHourStates(withLive);
    // The clay scene's state for each hour: the verdict's own, with now from the card's live reading, worked out
    // without the wind so a missing wind forecast (#338) never blanks the picture. Null where the sky isn't known.
    const hourStates = outdoorHourStates(withLive.map(withoutWind))
        .map((state, hour) => {
            const entry = !isNow && hour === selectedHour ? base[hour] : withLive[hour];
            if (entry.isDaylight && !entry.skyKnown) return null;
            return !isNow && hour === selectedHour ? sunStates[hour] : state;
        });

    // One night hour either side of the daylight, widened to hold now and the chosen hour.
    const lit = base.filter(entry => entry.isDaylight).map(entry => entry.hour);
    const firstLight = lit.length ? lit[0] : 6;
    const lastLight = lit.length ? lit[lit.length - 1] : 20;
    const start = Math.min(nowHour, selectedHour, Math.max(0, firstLight - 1));
    const end = Math.max(nowHour, selectedHour, Math.min(HOURS_IN_DAY - 1, lastLight + 1));

    const lanes = [];
    for (let hour = start; hour <= end; hour += 1) {
        const entry = base[hour];
        lanes.push({
            hour,
            label: formatHour(hour),
            sun: entry.isDaylight && !entry.skyKnown ? 'unknown' : sunStates[hour] ?? 'unknown',
            // The sky alone, before any shade, for the clay scene and the wind chart's night hours.
            sky: !entry.isDaylight ? 'night' : !entry.skyKnown ? 'unknown' : entry.rain ? 'rain' : sky[hour]?.kind === 'cloud' ? 'cloud' : 'sun',
            // How much of the hour this spot is in direct sun on a clear day, 0 to 1: the same reading as `sun`.
            share: entry.isDaylight ? clamp01(entry.sunFraction) : 0,
            // How much of that clear-sky sun the forecast expects (sunForecastState.js); null when the sky isn't forecast.
            forecast: entry.isDaylight ? slotForecastShare(sky[hour]) : 0,
            windKmh: entry.windKmh == null ? null : Math.round(entry.windKmh),
            windBand: windBand(entry.windKmh),
            estimated: entry.estimated,
        });
    }

    const selectedHours = isNow ? withLive : base;
    const at = selectedHours[selectedHour];
    const result = at.isDaylight && !at.skyKnown ? null : outdoorVerdict({ hours: selectedHours, index: selectedHour });
    // Every daylight hour from now on that has a reading. An hour with no wind
    // forecast (#338) is a gap in the day, not its end.
    const slots = [];
    for (let hour = nowHour; hour < withLive.length; hour += 1) {
        const state = liveStates[hour];
        if (state == null || state === 'dark' || state === 'dawn' || !withLive[hour].skyKnown) continue;
        const slot = outdoorSlot(withLive[hour], state);
        slots.push(hour === nowHour ? { ...slot, label: 'Now' } : slot);
    }
    const timeLabel = formatHour(selectedHour);

    return {
        isNow,
        nowHour,
        selectedHour,
        date: forecast.date ?? null,
        timezone: forecast.timezone ?? null,
        timeLabel,
        whenLabel: isNow ? 'Right now' : `At ${timeLabel}`,
        // null: the venue's surroundings are not mapped, so the sun lane is the sky alone.
        shadeSource: shade?.source ?? null,
        spoken: result ? `${isNow ? 'Now' : timeLabel}: ${result.verdict}` : (isNow ? 'Now' : timeLabel),
        verdict: result
            ? { state: result.state, headline: result.verdict, sunSentence: result.sunSentence, feelsSentence: result.feelsSentence }
            : null,
        range: { start, end },
        // Local decimal hours, or null: the day graph rises from sunrise and sets at sunset.
        sunriseHour: hasSunTimes ? sunrise : null,
        sunsetHour: hasSunTimes ? sunset : null,
        marker: (selectedHour - start + 0.5) / (end - start + 1),
        lanes,
        hourStates,
        // "Raining" is only for rain falling now (#328); forecast rain is "Rain likely".
        raining: isNow && hourStates[selectedHour] === 'rain' && live?.rain === 'raining',
        readout: {
            windWord: windWord(at.windKmh),
            windKmh: at.windKmh == null ? null : Math.round(at.windKmh),
            feelsLike: at.feelsLike == null ? null : Math.round(at.feelsLike),
            rainChance: at.rainChance == null ? null : Math.round(at.rainChance),
            estimated: at.estimated,
            windFrom: at.windFrom,
            windPoint: compassPoint(at.windFrom),
        },
        // Forecast rows carry the comfort category calculated before rounding.
        // For the live hour, prefer the card's live reading when present.
        extremeHeatHours: withLive.slice(nowHour).filter(entry => {
            const liveReading = entry.hour === nowHour && finite(live?.feelsLike) != null;
            const category = liveReading ? null : rowByHour.get(entry.hour)?.comfort?.level;
            return (category ?? getComfortZone(entry.feelsLike).level) === 'extreme';
        }).map(entry => entry.hour),
        slots,
    };
}

/**
 * The one sentence under the card's sun picture. For now it is the card's own
 * sun sentence (today's windows, to the minute) with the feels line; for a
 * chosen hour, that hour's sun and feels lines. Where the scene's title names
 * the hour's sun time ("In the sun until 7:26pm", "Before sunrise · sunrise
 * 6:02am"), the hour's sun line goes: its whole hour ("Full sun until 8pm.")
 * would give the guest a second, different time.
 *
 * @param {ReturnType<typeof outsideToday>} model
 * @param {string} nowSentence the card's sun sentence for now
 * @param {{ at: number|null }|null} [title] sceneTitle() result for the same hour
 * @returns {string}
 */
export function cardSunSentence(model, nowSentence, title = null) {
    if (!model) return nowSentence;
    if (model.isNow) return [nowSentence, model.verdict?.feelsSentence].filter(Boolean).join(' ');
    if (model.verdict) {
        const sun = title?.at != null ? null : model.verdict.sunSentence;
        return [sun, model.verdict.feelsSentence].filter(Boolean).join(' ');
    }
    return 'The forecast does not cover this hour yet.';
}

/**
 * The wind at one venue for every hour of its local day, with the factor and
 * exposure for this moment: the same rows the Wind & comfort panel builds,
 * started at local midnight. The card and the list rows both read this.
 *
 * @param {{ weather: object|null, venue: object, microclimate?: object|null, dayKey: string|null, timeZone?: string }} input
 *   `weather` is WeatherContext's live weather; `dayKey` the venue-local YYYY-MM-DD
 * @returns {null | { rows: object[], direction: number|null, openAirKmh: number|null, gustKmh: number|null,
 *   factor: object, exposure: object, warning: object }}
 *   `gustKmh` is now's gust at the venue (null without a gust reading); `warning` is getWindWarning() for now
 */
export function venueDayWind({ weather, venue, microclimate = null, dayKey, timeZone = 'Australia/Melbourne' } = {}) {
    if (!weather?.hourly || !dayKey) return null;
    const temp = finite(weather.main?.temp);
    if (temp == null) return null;
    const windMs = readWindSpeed(weather.wind?.speed);
    const direction = windDegrees(weather.windDirection ?? weather.wind?.deg);
    const gustKmh = toWindKmh(weather.windGusts);
    const gustMs = gustKmh == null ? null : gustKmh / 3.6;
    const measured = measuredWindOptions(microclimate, direction);
    let dayStart;
    try { dayStart = venueDayBounds(dayKey, timeZone).start; } catch { return null; }
    const rows = generateHourlyForecast(temp, windMs, finite(weather.main?.humidity), venue, direction, gustMs,
        { hourly: weather.hourly, utcOffsetSeconds: weather.utcOffsetSeconds, now: dayStart, ...measured });
    const exposure = getVenueWindExposure(windMs, venue, direction, gustMs, measured);
    const gustHereMs = finite(exposure.effectiveGustMs);
    return {
        // Only today's hours: a forecast that starts mid-day runs on into tomorrow.
        rows: rowsForLocalDay(rows, dayKey, timeZone),
        direction,
        openAirKmh: windMs === null ? null : Math.round(windMs * 3.6),
        gustKmh: gustHereMs !== null && gustHereMs > 0 ? Math.round(gustHereMs * 3.6) : null,
        factor: resolveVenueWindFactor(venue, { direction, ...measured }),
        exposure,
        warning: getWindWarning(windMs, venue, direction, gustMs, measured),
    };
}

const MINI_SUN = Object.freeze({ sun: '#f59e0b', part: '#fde68a', shade: '#e2e8f0', cloud: '#cbd5e1', rain: '#64748b', dawn: '#334155', dark: '#334155', unknown: '#f1f5f9' });
const MINI_WIND = Object.freeze(['#e2e8f0', '#cbd5e1', '#94a3b8', '#475569', '#0f172a']);

function bands(colors) {
    const step = 100 / colors.length;
    const stops = colors.map((color, i) => `${color} ${(i * step).toFixed(2)}% ${((i + 1) * step).toFixed(2)}%`);
    return `linear-gradient(to right, ${stops.join(', ')})`;
}

/**
 * A list row's miniature of the card's strip: the day's sun over its wind, as
 * two CSS backgrounds, with where the chosen hour sits (0 to 1).
 *
 * @param {ReturnType<typeof outsideToday>} model
 * @returns {null | { sun: string, wind: string|null, marker: number }}
 */
export function miniStrip(model) {
    const lanes = model?.lanes;
    if (!Array.isArray(lanes) || lanes.length === 0) return null;
    const hasWind = lanes.some(lane => lane.windBand != null);
    return {
        sun: bands(lanes.map(lane => MINI_SUN[lane.sun] ?? MINI_SUN.unknown)),
        wind: hasWind ? bands(lanes.map(lane => (lane.windBand == null ? '#f1f5f9' : MINI_WIND[lane.windBand]))) : null,
        marker: model.marker,
    };
}
