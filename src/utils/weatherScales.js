/**
 * The colours of the map's two weather layers and the words that explain them.
 * The map and its key both read these bands, so a colour always means what the
 * key says. The layers' own values are never changed, only how they're painted.
 */

/**
 * Rain by radar reflectivity (dBZ), the value the radar measures. The rates are
 * the standard Marshall-Palmer estimate (Z = 200 R^1.6): about 3, 12 and
 * 50 mm an hour at 30, 40 and 50 dBZ.
 */
export const RAIN_BANDS = Object.freeze([
    { key: 'light', label: 'Light', from: 10, to: 30, rate: 'up to 3 mm an hour', colour: 'pale blue', paint: ['#a5d8ff', '#6fb8f5'] },
    { key: 'moderate', label: 'Moderate', from: 30, to: 40, rate: '3 to 12 mm an hour', colour: 'deep blue', paint: ['#2b7fe8', '#1746b5'] },
    { key: 'heavy', label: 'Heavy', from: 40, to: 50, rate: '12 to 50 mm an hour', colour: 'red', paint: ['#f04438', '#d11f1f'] },
    { key: 'extreme', label: 'Extreme', from: 50, to: 87, rate: 'over 50 mm an hour', colour: 'deep red to purple', paint: ['#9b1230', '#6b1fa8'] },
]);

/**
 * Wind by speed in km/h, split where the header's own words change
 * (describeWind), so "Breezy" up top is the gold in the key, on the map and in
 * every wind graph. Neighbouring colours stay apart for colour-blind eyes.
 */
export const WIND_BANDS = Object.freeze([
    { key: 'calm', label: 'Calm', from: 0, to: 6, day: '#38bdf8', night: '#a5d8ff' },
    { key: 'light', label: 'Light', from: 6, to: 20, day: '#0369a1', night: '#3b9fe0' },
    { key: 'breezy', label: 'Breezy', from: 20, to: 30, day: '#e0a800', night: '#f2c230' },
    { key: 'windy', label: 'Windy', from: 30, to: 40, day: '#e0480b', night: '#f4772e' },
    { key: 'strong', label: 'Strong', from: 40, to: 61.2, day: '#9f1239', night: '#e23d6d' },
]);

// A band ends just short of where the next one starts, so its edge stays crisp.
const EDGE = 0.01;
const CLEAR = 'rgba(0,0,0,0)';

/** Colour stops for the rain part of the radar layer, in dBZ. Below 10 dBZ stays clear, as in the library's own scale. */
export const RAIN_STOPS = Object.freeze([
    0, CLEAR, RAIN_BANDS[0].from - EDGE, CLEAR,
    ...RAIN_BANDS.flatMap(({ from, to, paint }, i) => [from, paint[0], i < RAIN_BANDS.length - 1 ? to - EDGE : to, paint[1]]),
]);

/**
 * The wind data's own full range in metres per second (120 miles an hour). The
 * library always places a wind speed along this, whatever range the colours are
 * given: with 0 to 17, 46 km/h was painted as 15.
 */
export const WIND_RANGE = Object.freeze({ min: 0, max: 53.64 });

/** Colour stops for the wind layers, in metres per second (the layers' own unit). */
const windStops = tone => Object.freeze(WIND_BANDS.flatMap((band, i) => [
    band.from / 3.6, band[tone], i < WIND_BANDS.length - 1 ? band.to / 3.6 - EDGE : WIND_RANGE.max, band[tone],
]));
export const WIND_STOPS = Object.freeze({ day: windStops('day'), night: windStops('night') });

/** Where a wind speed sits along the key's equal-width bands, 0 to 1; null without a speed. */
export function windScalePosition(kmh) {
    if (!Number.isFinite(kmh) || kmh < 0) return null;
    const i = WIND_BANDS.findIndex(band => kmh < band.to);
    if (i < 0) return 1;
    const { from, to } = WIND_BANDS[i];
    return (i + (kmh - from) / (to - from)) / WIND_BANDS.length;
}

// The same 50% the sky wording calls "Rain likely" (skyNow.js).
const LIKELY = 50;

/**
 * The forecast beside the radar: when rain is next likely. It is Open-Meteo's
 * hourly forecast, never the radar carried forward.
 * @param {Array<{ label: string, isNow: boolean, rainChance: number | null }>} hours hourlyStrip()
 */
export function rainOutlook(hours) {
    const known = (hours ?? []).filter(hour => Number.isFinite(hour.rainChance));
    if (known.length === 0) return null;
    const next = known.find(hour => hour.rainChance >= LIKELY);
    if (next) return `Rain likely ${next.isNow ? 'this hour' : `about ${next.label}`} (${next.rainChance}%)`;
    const top = known.reduce((a, b) => (b.rainChance > a.rainChance ? b : a));
    return `Rain not likely in the next ${known.length} hours (${top.rainChance}% at most)`;
}
