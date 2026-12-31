/**
 * What the Wind & comfort panel shows, worked out away from React so it can be
 * tested: the comfort scale and the venue's wind factor in plain words.
 * WindToday's day graph uses windToday.js.
 */
import { COMFORT_ZONE_LIMITS } from '../data/windIntelligence.js';

const SCALE_MIN = -5, SCALE_MAX = 45;
const COMFORT_LEVELS = ['cold', 'cool', 'mild', 'warm', 'hot', 'extreme'];
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const percent = degrees => Math.max(0, Math.min(100, ((degrees - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100));

/**
 * The feels-like scale from −5° to 45°. Segments use the same limits as
 * getComfortZone, so the marker always sits in the zone the label names.
 */
export function comfortScale(feelsLike) {
    const edges = [SCALE_MIN, ...COMFORT_ZONE_LIMITS, SCALE_MAX];
    const value = finite(feelsLike);
    return {
        segments: COMFORT_LEVELS.map((level, index) => ({ level, start: percent(edges[index]), end: percent(edges[index + 1]) })),
        position: value === null ? null : percent(value),
    };
}

export { freshMicroclimate } from '../data/windIntelligence.js';

const TYPE_WORDS = {
    rooftop: 'rooftop', floating: 'on the water', waterfront: 'waterfront', open_park: 'open ground',
    beer_garden: 'beer garden', courtyard: 'courtyard', streetside: 'street seating', indoor: 'indoors',
    cafe: 'café', hotel: 'hotel',
};

// Where the shelter dot sits on a 0–100 scale: straight lines between the step
// edges, so the dot always lands in the quarter its `step` names.
const SHELTER_POINTS = Object.freeze([[0, 0], [0.34, 25], [0.67, 50], [1.05, 75], [1.5, 100]]);

function shelterPosition(value) {
    if (value <= 0) return 0;
    for (let i = 1; i < SHELTER_POINTS.length; i += 1) {
        const [x1, y1] = SHELTER_POINTS[i];
        if (value <= x1) {
            const [x0, y0] = SHELTER_POINTS[i - 1];
            return Math.round(y0 + ((value - x0) / (x1 - x0)) * (y1 - y0));
        }
    }
    return 100;
}

/**
 * The wind factor in plain words: what share of the open-air wind reaches the
 * venue, and where that figure came from. `position` (0–100) places the
 * sheltered-to-exposed dot; `illustrative` passes the venue's flag through.
 */
export function windFactorView({ factor, source, type, note = null, illustrative = false } = {}) {
    const value = finite(factor);
    if (value === null) return null;
    const headline = value > 1.05 ? 'Wind funnels through here'
        : value >= 0.67 ? 'Open to the wind'
            : value >= 0.34 ? 'Partly sheltered' : 'Sheltered spot';
    // A fully exposed venue is common in the measured rows, and "about 100%" reads oddly.
    const percent = Math.max(5, Math.round((value * 100) / 5) * 5);
    const share = value > 1.05
        ? `Wind speeds up to about ${(Math.round(value * 10) / 10).toFixed(1)}× here`
        : percent >= 100 ? 'All of the open-air wind reaches here'
            : `About ${percent}% of the open-air wind reaches here`;
    const sourceLabel = source === 'profile' ? (illustrative ? 'Illustrative wind profile for this venue' : 'From this venue’s wind profile')
        : source === 'measured' ? 'Estimated from the buildings around it'
            : `Estimated from the kind of venue${TYPE_WORDS[type] ? ` (${TYPE_WORDS[type]})` : ''}`;
    return {
        headline, share, sourceLabel, note: typeof note === 'string' && note.trim() ? note.trim() : null,
        // Which of the four steps (sheltered → funnels wind) the venue sits on.
        step: value > 1.05 ? 3 : value >= 0.67 ? 2 : value >= 0.34 ? 1 : 0,
        position: shelterPosition(value),
        estimated: source === 'type',
        illustrative: Boolean(illustrative),
    };
}

/**
 * The wind here now against the wind in the open, in a sentence. A gap under
 * 3 km/h is about the same, and without both speeds it gives the share.
 */
export function shelterLine({ openKmh, hereKmh, share }) {
    const open = finite(openKmh), here = finite(hereKmh);
    if (open === null || here === null) return `${share}.`;
    if (open < 6 && here < 6) return `Hardly any wind right now: ${here} km/h here.`;
    if (Math.abs(open - here) < 3) return `About the same as out in the open: ${here} km/h here now.`;
    const word = here > open ? 'Windier' : here >= open * 0.67 ? 'A bit calmer' : here >= open * 0.34 ? 'Calmer' : 'Much calmer';
    return `${word} than out in the open: ${here} km/h here now, ${open} km/h out there.`;
}

export const WIND_FACTOR_STEPS = Object.freeze(['Sheltered', 'Partly sheltered', 'Open', 'Funnels wind']);

/** km/h at the venue for one forecast row; the regional wind only when no exposure was worked out. */
export function rowWindKmh(row) {
    const here = finite(row?.windExposure?.effectiveWindMs);
    if (here !== null) return Math.round(here * 3.6);
    return finite(row?.wind);
}

/** "Feels 8° cooler than the 20° air" — only when the gap is worth a sentence. */
export function feelsLikeGap(actual, feelsLike) {
    const air = finite(actual), feels = finite(feelsLike);
    if (air === null || feels === null) return null;
    const gap = Math.round(air - feels);
    if (Math.abs(gap) < 2) return null;
    return `Feels ${Math.abs(gap)}°C ${gap > 0 ? 'cooler' : 'warmer'} than the ${Math.round(air)}°C air`;
}
