/**
 * The words in the key beside Ask Sunny while Rain or Wind is on.
 *
 * Rain: the radar is a measurement, so it carries the time of its own scan, and
 * the forecast sits on a separate, labelled line. An empty map is explained
 * without claiming it's dry.
 *
 * Wind: the speed, gusts and direction are the header's own reading, so the two
 * can't disagree, and always the wind now, whatever the time control says. The
 * map is a city-wide forecast; it can't tell one street from the next.
 */
import { clockTime } from './areaUpdates.js';
import { describeWind } from './headerWeatherSummary.js';
import { presentWind } from './presentWind.js';
import { directionName } from './roomProfiles.js';
import { hourlyStrip } from './venueSun.js';
import { windOpacity } from './weatherLayers.js';
import { RAIN_BANDS, WIND_BANDS, rainOutlook, windScalePosition } from './weatherScales.js';

const NAMES = { rain: 'Rain radar', wind: 'Wind map' };
const ICONS = { rain: 'rain', wind: 'windsock' };
const BLANK = { state: 'info', title: null, stamp: null, detail: null, from: null, arrow: null, scale: null, marker: null, note: null, forecast: null };
// Fainter than this, the streaks can't be seen against the streets.
const BARELY_VISIBLE = 0.1;

const RAIN_SCALE = {
    label: `Rain colours. ${RAIN_BANDS.map(band => `${band.label}: ${band.colour}, ${band.rate}`).join('. ')}.`,
    bands: RAIN_BANDS.map(({ key, label, paint }) => ({ key, label, paint: `linear-gradient(90deg, ${paint[0]}, ${paint[1]})` })),
    ends: null,
};
const windScale = night => ({
    label: `Wind colours by speed. ${WIND_BANDS.map((band, i) => `${band.label}: ${i === WIND_BANDS.length - 1 ? `${band.from} km/h and up` : `${band.from} to ${band.to} km/h`}`).join('. ')}.`,
    bands: WIND_BANDS.map(band => ({ key: band.key, label: band.label, paint: band[night ? 'night' : 'day'] })),
    ends: WIND_BANDS.map(band => band.from),
});

function windView(weather, { zoom, night, at }) {
    const { speedKmh, speedLabel, gustKmh } = presentWind(weather);
    const word = describeWind(speedKmh);
    const from = weather?.windDirection ?? weather?.wind?.deg;
    // Weather services often disagree about which way a calm wind blows, so an arrow could point against the streaks.
    const known = word != null && word !== 'Calm' && Number.isFinite(from);
    const upClose = windOpacity(zoom) <= BARELY_VISIBLE;
    const time = at ? clockTime(at) : null;
    return {
        title: word ? `${word} now` : 'Wind now',
        stamp: 'Forecast',
        detail: speedLabel && gustKmh > speedKmh ? `${speedLabel}, gusts to ${gustKmh}` : speedLabel,
        from: known ? `From the ${directionName(from).toLowerCase()}` : null,
        arrow: known ? (from + 180) % 360 : null,
        scale: windScale(night),
        marker: windScalePosition(speedKmh),
        note: upClose
            ? 'City-wide wind. Buildings change it street by street. Zoom out for the map.'
            : `City-wide wind${time ? ` at ${time}` : ''}, not street by street.`,
    };
}

/**
 * @param {{ layer: 'rain' | 'wind' | null, status: string, weather: object | null, zoom?: number, night?: boolean,
 *   time?: { layer: string, at: Date } | null, now?: Date }} input
 *   `time` is the moment the layer on the map shows, from the weather service's own list of times.
 * @returns {null | { layer: string, icon: string, state: 'info' | 'loading' | 'problem', title: string, stamp: string | null,
 *   detail: string | null, from: string | null, arrow: number | null, marker: number | null, note: string | null, forecast: string | null,
 *   scale: null | { label: string, bands: Array<{ key: string, label: string, paint: string }>, ends: number[] | null } }}
 *   `arrow` is where the wind is going, in degrees clockwise from north. `marker` is the wind now along the scale, 0 to 1.
 */
export function weatherLayerKey({ layer, status, weather, zoom, night = false, time = null, now = new Date() }) {
    // A paused map has its own message, with the Resume map button in it.
    if (!layer || status === 'paused') return null;
    const name = NAMES[layer], blank = { ...BLANK, layer, icon: ICONS[layer] };
    if (status === 'unavailable') return { ...blank, state: 'problem', title: `${name} isn't available right now` };
    if (status === 'failed') return { ...blank, state: 'problem', title: `${name} didn't load`, detail: 'Turn it off and on to try again.' };
    const at = time?.layer === layer ? time.at : null;
    if (layer === 'wind') return { ...blank, ...windView(weather, { zoom, night, at }) };
    if (status !== 'ready') return { ...blank, state: 'loading', title: 'Loading rain radar...' };
    const scanned = at ? clockTime(at) : null;
    return {
        ...blank, title: name, scale: RAIN_SCALE,
        stamp: scanned ? `Observed ${scanned}` : 'Observed',
        detail: scanned ? 'No colour means no rain.' : 'Scan time not given. No colour means no rain.',
        forecast: rainOutlook(hourlyStrip(weather, { now })),
    };
}
