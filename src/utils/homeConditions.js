import { finiteOrNull } from './finiteOrNull.js';
import { normaliseTag } from './venueOfferings.js';
import { warmthForVenue } from './tonightFeel.js';
import { rainClauseWord } from './skyNow.js';
import { citySkyNow } from './venueSun.js';
import { EXTREME_HEAT_FEELS_C } from '../data/windIntelligence.js';

/**
 * What the weather is doing right now, for the home sheet. A grey, wet, very hot,
 * cold or windy day should lead with somewhere comfortable, not "0 in full sun".
 *
 * Wet is the shared sky-now verdict (skyNow.js): rain in the current reading
 * or a rainy forecast hour, the same rule the list and the cards word.
 * The rest reads the normalised Open-Meteo object from weatherService
 * (apparentTemp in °C, windKmh and windGusts in km/h). Demo, unavailable or
 * errored weather gives null, so nothing is claimed without a real forecast.
 */
export const COLD_FEELS_LIKE = 10;
export const WINDY_KMH = 30;
export const WINDY_GUSTS_KMH = 50;
export const GREY_CLOUD_PCT = 85;

/**
 * Extreme heat while the sun is up: the list, the chat and Sunny's advice all
 * turn to shade on this one rule. After dark there is no sun to hide from, so a
 * hot night keeps the usual night order and words.
 */
export function extremeHeatNow(weather) {
    const feels = finiteOrNull(weather?.apparentTemp ?? weather?.main?.feels_like);
    return weather?.isDay !== false && feels != null && feels >= EXTREME_HEAT_FEELS_C;
}

/**
 * @param {object|null} weather WeatherContext weather
 * @param {{ now?: Date, sky?: ReturnType<typeof citySkyNow> }} [options] `sky` when the caller already has it
 * @returns {'wet'|'hot'|'cold'|'windy'|'grey'|'fair'|null}
 */
export function homeConditions(weather, { now = new Date(), sky } = {}) {
    if (!weather || weather.source === 'demo' || weather.unavailable || weather.error) return null;
    const precipitation = finiteOrNull(weather.precipitation);
    const probability = finiteOrNull(weather.precipProbability);
    const feels = finiteOrNull(weather.apparentTemp ?? weather.main?.feels_like);
    const wind = finiteOrNull(weather.windKmh);
    const gusts = finiteOrNull(weather.windGusts);
    const main = weather.weather?.[0]?.main;
    if (precipitation == null && probability == null && feels == null && wind == null && gusts == null && !main) return null;

    const verdict = sky === undefined ? citySkyNow(weather, { now }) : sky;
    if (verdict?.rain) return 'wet';
    // Before wind: a hot northerly is a reason for shade, not only for shelter.
    if (extremeHeatNow(weather)) return 'hot';
    if (feels != null && feels <= COLD_FEELS_LIKE) return 'cold';
    if ((wind ?? 0) >= WINDY_KMH || (gusts ?? 0) >= WINDY_GUSTS_KMH) return 'windy';
    // A dull daytime sky: "0 in full sun" is true but reads like bad news.
    // The overcast code is the one the weather pill shows (already adjusted for
    // how much sunlight gets through), so the headline agrees with the pill.
    const cloud = finiteOrNull(weather.cloudCoverPct ?? weather.clouds?.all);
    const overcast = weather.weather?.[0]?.description === 'overcast';
    if (weather.isDay !== false && (overcast || (cloud ?? 0) >= GREY_CLOUD_PCT || main === 'Fog')) return 'grey';
    return 'fair';
}

/**
 * Each declared comfort fact on its own, so the comfort tier and the reason
 * shown for it come from the same facts. Never a live status.
 */
function declaredComfort(venue) {
    const warmth = warmthForVenue(venue).map(item => item.icon);
    const heating = normaliseTag(venue?.heating);
    const tags = new Set((Array.isArray(venue?.tags) ? venue.tags : []).map(normaliseTag));
    return {
        fireplace: warmth.includes('fireplace') || venue?.hasFireplace === true,
        indoorWarmth: warmth.includes('indoor-warmth'),
        heatedIndoors: heating === 'indoor only',
        heaters: warmth.includes('heater'),
        shaded: tags.has('shaded'),
        covered: tags.has('covered') || tags.has('undercover'),
        indoorSeating: tags.has('indoor') || tags.has('indoors'),
        enclosed: tags.has('enclosed'),
        rainCover: (finiteOrNull(venue?.shielding?.rainCover) ?? 0) > 80,
        cosy: venue?.hasCozy === true || tags.has('cozy') || tags.has('cosy'),
        windbreak: (finiteOrNull(venue?.shielding?.windbreak) ?? 0) > 70,
    };
}

/**
 * The venue's own declared comfort facts. Never a live status and never
 * guessed: most venues have an indoor area, but only declared facts count.
 */
export function venueComfort(venue) {
    const f = declaredComfort(venue);
    const indoorWarm = f.fireplace || f.indoorWarmth || f.heatedIndoors;
    const outdoorHeat = f.heaters;
    const sheltered = indoorWarm || f.cosy || f.covered || f.indoorSeating || f.enclosed || f.rainCover;
    const windbreak = sheltered || f.windbreak;
    return { indoorWarm, outdoorHeat, sheltered, windbreak };
}

// What each fact says on a list row: the venue's own attribute, using the
// labels "What this venue offers" and the Shelter panel already use. Never a
// conclusion the data can't support ("dry", "lit", "sheltered from the wind").
// Frozen and shared, so a memoised list row sees the same object each render.
const REASONS = Object.freeze(Object.fromEntries(Object.entries({
    fireplace: { text: 'Fireplace', icon: 'fireplace' },
    indoorWarmth: { text: 'Warm indoor space', icon: 'indoor-warmth' },
    heatedIndoors: { text: 'Heated indoors', icon: 'indoor-warmth' },
    heaters: { text: 'Outdoor heaters', icon: 'heater' },
    shaded: { text: 'Shaded seating', icon: 'shaded' },
    covered: { text: 'Covered seating', icon: 'umbrella' },
    indoorSeating: { text: 'Indoor seating', icon: 'indoor-warmth' },
    enclosed: { text: 'Enclosed area', icon: 'pergola' },
    rainCover: { text: 'Rain cover', icon: 'umbrella' },
    cosy: { text: 'Cosy', icon: 'indoor-warmth' },
    windbreak: { text: 'Windbreak', icon: 'wind-sheltered' },
}).map(([key, reason]) => [key, Object.freeze({ key, ...reason })])));
const WARM_INSIDE = ['fireplace', 'indoorWarmth', 'heatedIndoors'];
const SHELTER = ['covered', 'indoorSeating', 'enclosed', 'rainCover', 'cosy'];
// Strongest first: the facts behind the higher comfort tier lead.
const REASON_ORDER = Object.freeze({
    wet: [...WARM_INSIDE, ...SHELTER],
    hot: ['indoorSeating', 'shaded', 'covered'],
    cold: [...WARM_INSIDE, 'heaters'],
    windy: [...WARM_INSIDE, ...SHELTER, 'windbreak'],
});

/**
 * Why a venue leads the list in this weather: the declared fact behind its
 * comfortTier ("Fireplace", "Covered seating", "Outdoor heaters"), or null
 * when it has none for this condition. Null exactly when comfortTier is 0, so
 * a row never shows a reason the ranking didn't use.
 * @returns {Readonly<{ key: string, text: string, icon: string }>|null} shared, frozen
 */
export function comfortReason(venue, kind) {
    const order = REASON_ORDER[kind];
    if (!order) return null;
    const facts = declaredComfort(venue);
    const key = order.find(name => facts[name]);
    return key ? REASONS[key] : null;
}

/**
 * The reason for a list row: comfortReason, left out when the venue's live
 * note already says it ("Fireplace lit now" beside "Fireplace"). `live` is
 * liveWarmth(), the venue's own switches from the partner preview.
 */
export function rowComfortReason(venue, kind, { fireplaceOn = false, heatersOn = false } = {}) {
    const reason = comfortReason(venue, kind);
    if (reason?.key === 'fireplace' && fireplaceOn === true) return null;
    if (reason?.key === 'heaters' && heatersOn === true) return null;
    return reason;
}

const COMFORT_KINDS = ['wet', 'hot', 'cold', 'windy'];

/**
 * Comfort tier for a condition; higher sorts first. 'fair' (and null) gives
 * every venue 0, so the sun order is untouched on a fine day.
 * - wet:   warm indoors 2, sheltered 1. Outdoor heaters alone don't keep you dry.
 * - hot:   indoor seating 2, shaded or covered seating 1. Never a fireplace or heaters.
 * - cold:  warm indoors 2, outdoor heaters 1.
 * - windy: sheltered or behind a windbreak 1.
 */
export function comfortTier(venue, kind, live = null) {
    if (!COMFORT_KINDS.includes(kind)) return 0;
    const active = live?.activeKinds ?? [];
    if (kind === 'hot') {
        if (active.includes('aircon')) return 3;
        const facts = declaredComfort(venue);
        return facts.indoorSeating ? 2 : facts.shaded || facts.covered ? 1 : 0;
    }
    if (kind === 'cold' && active.some(k => ['fireplace', 'heaters', 'firepit'].includes(k))) return 3;
    if (kind === 'wet' && active.includes('shelter')) return 3;
    if (kind === 'windy' && active.includes('blinds')) return 2;
    const c = venueComfort(venue);
    if (kind === 'wet') return c.indoorWarm ? 2 : c.sheltered ? 1 : 0;
    if (kind === 'cold') return c.indoorWarm ? 2 : c.outdoorHeat ? 1 : 0;
    return c.windbreak ? 1 : 0;
}

/**
 * The number the list sorts by before the comfort tiers: the sun reading, or in
 * extreme heat its opposite, so the least sunny places lead. An unknown reading
 * is undefined and sinks to the end either way.
 */
export function sunOrderScore(score, kind) {
    if (!Number.isFinite(score)) return undefined;
    return kind === 'hot' ? -score : score;
}

/**
 * Stable re-rank: comfort tier first, the incoming (sun) order within a tier.
 * Returns the same array when nothing would change.
 */
export function rankForConditions(venues, kind, features) {
    if (!Array.isArray(venues) || venues.length < 2 || !COMFORT_KINDS.includes(kind)) return venues;
    const tiers = venues.map((venue, index) => ({ venue, index, tier: comfortTier(venue, kind, features?.[venue.id]) }));
    if (tiers.every(entry => entry.tier === 0)) return venues;
    return tiers.sort((a, b) => b.tier - a.tier || a.index - b.index).map(entry => entry.venue);
}

/**
 * The clause after the venue count on the home sheet, or null to keep the
 * existing sun clause. Counts the same tiers as the sort, including active reports.
 * `rain` is the sky-now verdict's rain ('raining' | 'likely'): a wet clause
 * says "raining" only with rain in the current reading, else "rain likely".
 */
export function conditionsClause(venues, kind, { rain = null, features } = {}) {
    if (kind !== 'grey' && !COMFORT_KINDS.includes(kind)) return null;
    // A grey day keeps the sun order but counts the same cosy venues as a wet one.
    const countKind = kind === 'grey' ? 'wet' : kind;
    const n = (Array.isArray(venues) ? venues : []).filter(venue => comfortTier(venue, countKind, features?.[venue.id]) > 0).length;
    const lead = { wet: rainClauseWord(rain), hot: 'very hot', cold: 'chilly out', windy: 'windy', grey: 'overcast' }[kind];
    if (n === 0) return lead;
    const what = { wet: 'cosy and dry', hot: 'with shade', cold: 'with heating', windy: 'sheltered', grey: 'cosy' }[kind];
    return `${lead} · ${n.toLocaleString('en-AU')} ${what}`;
}

const SORT_LABELS = { wet: 'Cosy and dry first', hot: 'Shade first', cold: 'Warmest first', windy: 'Sheltered first' };

/** The list's sort chip when comfort leads the order, or null for "Sunniest first". */
export function comfortSortLabel(venues, kind, features) {
    if (!SORT_LABELS[kind]) return null;
    // In extreme heat the whole order turns to shade, declared or not.
    if (kind === 'hot') return SORT_LABELS.hot;
    return (Array.isArray(venues) ? venues : []).some(venue => comfortTier(venue, kind, features?.[venue.id]) > 0) ? SORT_LABELS[kind] : null;
}
