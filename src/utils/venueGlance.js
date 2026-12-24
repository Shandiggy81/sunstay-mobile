import { UPDATE_KINDS, currentAreaUpdates } from './areaUpdates.js';
import { PIN_FEATURES } from './pinFeatures.js';
import { warmthForVenue } from './tonightFeel.js';

/**
 * The venue card's first answers, in as few words as they need: the sun now or
 * the next sun, the best time outside, and the comforts the venue lists. Every
 * value comes from what the card already works out below (sunCondition.js,
 * windToday.js goodTimes, areaUpdates.js), so the two can't disagree.
 */

const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The sun tile, from now's condition.
 * @param {ReturnType<import('./sunCondition.js').sunCondition>|null} condition
 * @returns {null | { tone: 'sun'|'later'|'none', icon: string, label: string, value: string, note: string|null }}
 */
export function sunGlance(condition) {
    if (!condition || condition.state === 'unknown') return null;
    const { state, text, short, icon } = condition;
    // What follows the state's words: "until 4pm", "sun from 2pm", "sunrise 6:31am", or nothing.
    const rest = text.startsWith(short) ? text.slice(short.length).replace(/^ · /, '').trim() : '';
    if (state === 'sun' || state === 'part') {
        const until = rest.startsWith('until ');
        return { tone: 'sun', icon, label: 'Sun now', value: until ? capital(rest) : short, note: until ? short : 'For the rest of the day' };
    }
    if (state === 'dawn') {
        const sunrise = rest.replace(/^sunrise /, '');
        return { tone: 'later', icon: 'morning-sun', label: 'Sunrise', value: sunrise || short, note: sunrise ? short : null };
    }
    if (state === 'dark') return { tone: 'none', icon, label: 'Sun', value: short, note: 'The sun has set' };
    if (rest.startsWith('sun from ')) {
        return { tone: 'later', icon, label: 'Next sun', value: `From ${rest.slice('sun from '.length)}`, note: `${short} now`.replace('Rain likely now', 'Rain likely first') };
    }
    return { tone: 'none', icon, label: 'Sun today', value: short, note: 'No more sun in today’s forecast' };
}

/**
 * The best-time tile, from the wind section's good times. Most venues' hours are
 * plain text the app can't check against, so the tile promises only the weather;
 * with checked trading hours it can say when to visit. On a holiday whose
 * closing time isn't known there is no best time to give, whatever the weather.
 * @param {ReturnType<import('./windToday.js').goodTimes>|null} times
 * @returns {null | { tone: 'sun'|'none', label: string, value: string, note: string|null }} null when nothing can be judged
 */
export function bestGlance(times, { hoursChecked = false, closingUnknown = false } = {}) {
    if (!times) return null;
    const label = hoursChecked ? 'Best time to visit' : 'Best weather outside';
    if (times.best) return { tone: 'sun', label, value: times.best.range, note: times.best.brief };
    if (closingUnknown) return { tone: 'none', label, value: 'Check today’s hours', note: 'Holiday closing time isn’t confirmed' };
    if (times.why === 'unknown') return null;
    return { tone: 'none', label, value: 'None left today', note: times.why === 'heat' ? 'Extreme heat forecast' : 'No calm, sunny hours to come' };
}

// What a venue can list, in the order guests ask about it. `kinds` are the
// right-now updates that already say the same thing with more detail.
const LISTED = Object.freeze([
    { key: 'fireplace', feature: 'fireplace', icon: 'fireplace', label: 'Fireplace', kinds: ['fireplace'] },
    { key: 'heaters', feature: 'heaters', icon: 'heater', label: 'Outdoor heaters', kinds: ['heaters'] },
    { key: 'covered', feature: 'umbrellas', icon: 'umbrella', label: 'Covered seating', kinds: ['umbrellas', 'blinds', 'shelter'] },
    { key: 'shaded', feature: 'shelter', icon: 'shaded', label: 'Shaded seating', kinds: [] },
    { key: 'indoor warmth', feature: 'heaters', icon: 'indoor-warmth', label: 'Warm inside', kinds: [] },
]);
const WARMTH_KEYS = Object.freeze({ fireplace: 'fireplace', heater: 'heaters', 'indoor-warmth': 'indoor warmth' });

/**
 * Warmth, shade and shelter the venue lists, for the row of clay tiles. Listed
 * means the venue has it, not that it's on: anything running now is left to the
 * live updates.
 * @param {object|null} venue
 * @param {{ offerings?: Array<{ key: string }>, updates?: Array<{ kind: string }> }} [input]
 */
export function listedComforts(venue, { offerings = [], updates = [] } = {}) {
    const has = new Set(warmthForVenue(venue).map(item => WARMTH_KEYS[item.icon]));
    for (const { key } of offerings) if (key === 'covered' || key === 'shaded') has.add(key);
    const running = new Set(updates.map(update => update.kind));
    return LISTED.filter(item => has.has(item.key) && !item.kinds.some(kind => running.has(kind)))
        .map(({ key, feature, icon, label }) => ({ key, feature, icon, label }));
}

const FEATURE_BY_KIND = new Map(PIN_FEATURES.flatMap(({ key, kinds }) => kinds.map(kind => [kind, key])));

/** The glow a right-now update takes: the map pin's own feature colours. */
export function updateFeature(kind) {
    return FEATURE_BY_KIND.get(kind) ?? null;
}

/**
 * What a list row shows for a venue with something switched on: up to two clay
 * medallions, the same as its map pin.
 */
export function liveRowFeatures(liveFeatures, now = Date.now()) {
    const running = currentAreaUpdates(liveFeatures?.areaUpdates, now);
    return PIN_FEATURES.flatMap(({ key, kinds }) => {
        const update = running.find(entry => kinds.includes(entry.kind));
        return update ? [{ feature: key, icon: UPDATE_KINDS[update.kind].icon }] : [];
    }).slice(0, 2);
}

const UV_STEPS = Object.freeze([
    { from: 0, label: 'Low', advice: 'Most people don’t need sun protection.' },
    { from: 3, label: 'Moderate', advice: 'Sun protection recommended: hat, sunscreen, shade.' },
    { from: 6, label: 'High', advice: 'Hat, sunscreen and shade, especially around midday.' },
    { from: 8, label: 'Very high', advice: 'Skin burns quickly. Pick a table in the shade.' },
    { from: 11, label: 'Extreme', advice: 'Skin burns in minutes. Stay out of direct sun.' },
].map(Object.freeze));

// PM2.5 in µg/m³, with useOpenAQ.js's own words.
const AIR_STEPS = Object.freeze([
    { from: 0, label: 'Pristine' }, { from: 10, label: 'Good' }, { from: 25, label: 'Moderate' }, { from: 50, label: 'Poor' },
].map(Object.freeze));

/** Where a value sits on a scale of equal steps, 0–1: part-way through its step, and never past the end. */
function stepPosition(steps, index, value, top) {
    const end = steps[index + 1]?.from ?? top;
    const inside = Math.min(1, Math.max(0, (value - steps[index].from) / (end - steps[index].from)));
    return (index + inside) / steps.length;
}

/** The UV index on the World Health Organization's five steps, or null without a reading. */
export function uvView(uvIndex) {
    if (typeof uvIndex !== 'number' || !Number.isFinite(uvIndex) || uvIndex < 0) return null;
    const value = Math.round(uvIndex);
    const index = UV_STEPS.findLastIndex(step => value >= step.from);
    return { value, ...UV_STEPS[index], index, position: stepPosition(UV_STEPS, index, value, 14), steps: UV_STEPS };
}

/** The next hours' average PM2.5 on the air scale. `label` is the hook's word, so the two agree. */
export function airView({ label, pm25 = null } = {}) {
    const index = AIR_STEPS.findIndex(step => step.label === label);
    if (index < 0) return null;
    const known = typeof pm25 === 'number' && Number.isFinite(pm25);
    return { label, value: known ? Math.round(pm25) : null, index, position: known ? stepPosition(AIR_STEPS, index, pm25, 100) : (index + 0.5) / AIR_STEPS.length, steps: AIR_STEPS };
}
