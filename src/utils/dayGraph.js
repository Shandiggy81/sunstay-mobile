/**
 * What the shared sun graph (SunWindowsGraph) and wind ribbon are given, on
 * list rows, venue cards, stays, the booking demo and the partner preview.
 * It adds no new source of truth: the hours are outsideToday's, the sky is the
 * card's own forecast, and the sun windows are the card's own.
 */
import { venueDayBounds } from './balconySunEngine.js';
import { sceneStretches } from './clayScene.js';
import { deriveSunForecast } from './sunForecastState.js';
import { venueTimeAt } from './venueTime.js';
import { WIND_BANDS } from './weatherScales.js';

const DEFAULT_TIME_ZONE = 'Australia/Melbourne';
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const HIDES_SUN = new Set(['cloud', 'rain']);

/** A local hour (0 to 24, decimals allowed) on a venue's day as an instant, or null for an hour that day skips. */
function hourInstant(dayKey, hour, timeZone) {
    try {
        return hour >= 24 ? +venueDayBounds(dayKey, timeZone).end : +venueTimeAt(dayKey, Math.max(0, hour), timeZone);
    } catch { return null; }
}

/**
 * The hours the forecast hides the sun, as spans for the graph. Hours without
 * a forecast are left out rather than guessed.
 *
 * @param {{ hours?: Array<{ hour?: number, kind?: string }> }|null} forecast venueSunForecast() for the day drawn
 * @param {{ dayKey: string|null, timeZone?: string }} day
 * @returns {Array<{ start: number, end: number, kind: 'cloud'|'rain' }>}
 */
export function forecastSpans(forecast, { dayKey, timeZone = DEFAULT_TIME_ZONE } = {}) {
    if (!dayKey || !Array.isArray(forecast?.hours)) return [];
    const runs = [];
    forecast.hours.forEach((slot, index) => {
        if (!HIDES_SUN.has(slot?.kind)) return;
        const hour = slot.hour ?? index;
        const last = runs.at(-1);
        if (last && last.kind === slot.kind && last.to === hour) last.to = hour + 1;
        else runs.push({ from: hour, to: hour + 1, kind: slot.kind });
    });
    return runs.flatMap(({ from, to, kind }) => {
        const start = hourInstant(dayKey, from, timeZone), end = hourInstant(dayKey, to, timeZone);
        return start == null || end == null || end <= start ? [] : [{ start, end, kind }];
    });
}

/**
 * The same spans for a date with no card forecast of its own (the booking
 * demo): the loaded hourly forecast for that date, or none past its last day.
 * It reads the hours only, so today's current reading never lands on another date.
 */
export function dateForecastSpans({ weather, date, sunrise = null, sunset = null, timeZone = DEFAULT_TIME_ZONE } = {}) {
    const midnight = date ? hourInstant(date, 0, timeZone) : null;
    if (midnight == null || !Array.isArray(weather?.hourly?.time)) return [];
    const forecast = deriveSunForecast({
        hourly: weather.hourly, timeZone, now: new Date(midnight),
        sunrise: sunrise == null ? undefined : new Date(sunrise), sunset: sunset == null ? undefined : new Date(sunset),
    });
    return forecastSpans(forecast, { dayKey: date, timeZone });
}

/**
 * The day model as the sun graph's own input, on the same hours as the wind
 * under it. `now` is the middle of a chosen hour, or the real time for now.
 *
 * @param {ReturnType<typeof import('./outsideToday.js').outsideToday>} model
 * @param {{ dayKey: string|null, timeZone?: string, windows?: Array<object>|null, forecast?: object|null, now?: Date|number|null }} day
 * @returns {null | object} SunWindowsGraph props
 */
export function dayModelSun(model, { dayKey, timeZone = DEFAULT_TIME_ZONE, windows = null, forecast = null, now = null } = {}) {
    if (!model || !dayKey || !model.lanes?.length) return null;
    const at = hour => hourInstant(dayKey, hour, timeZone);
    const axisStart = at(model.range.start), axisEnd = at(model.range.end + 1);
    if (axisStart == null || axisEnd == null) return null;
    return {
        windows: sceneStretches(model, { windows, timeZone })
            .map(({ start, end }) => ({ start: at(start), end: at(end) }))
            .filter(({ start, end }) => start != null && end != null && end > start),
        date: dayKey,
        timezone: timeZone,
        axisStart,
        axisEnd,
        sunrise: model.sunriseHour == null ? null : at(model.sunriseHour),
        sunset: model.sunsetHour == null ? null : at(model.sunsetHour),
        weather: forecastSpans(forecast, { dayKey, timeZone }),
        now: model.isNow && now != null ? now : at(model.selectedHour + 0.5),
        markerLabel: model.isNow ? 'Now' : model.timeLabel,
    };
}

/**
 * The day's wind as one ribbon under the sun graph: a stretch per wind word,
 * placed along the same hours (0 to 100%). Hours with no wind forecast are gaps.
 *
 * @param {{ lanes?: Array<{ hour: number, windBand: number|null }> }|null} model
 * @returns {Array<{ left: number, width: number, band: number, colour: string }>|null}
 */
export function windRibbon(model) {
    const lanes = Array.isArray(model?.lanes) ? model.lanes : [];
    if (!lanes.some(lane => finite(lane.windBand) != null)) return null;
    const step = 100 / lanes.length;
    const runs = [];
    lanes.forEach(({ windBand }, index) => {
        if (finite(windBand) == null) return;
        const last = runs.at(-1);
        if (last && last.band === windBand && last.to === index) last.to = index + 1;
        else runs.push({ from: index, to: index + 1, band: windBand });
    });
    return runs.map(({ from, to, band }) => ({ left: from * step, width: (to - from) * step, band, colour: WIND_BANDS[band].day }));
}
