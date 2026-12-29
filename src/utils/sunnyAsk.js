/**
 * What a guest's ask to Sunny is after, and which venues fit it.
 *
 * A few rows are places to visit rather than places to eat or drink: a
 * gallery, a museum, a public square, a concert hall (NGV International,
 * ACMI, Federation Square). Their open sites score high for sun, so they
 * used to top every "lunch" and "sunny spot" answer. Live rows of this kind
 * have no typeCategory; venues to eat, drink or stay all have one.
 */

// A type label that still says food or drink, for the few rows without a typeCategory (dv-04 "Brewery").
const FOOD_OR_DRINK_LABEL = /\b(bars?|pubs?|brew(ery|eries|ing)?|beer|restaurants?|caf(e|é)s?|coffee|food|bistro|dining|tavern|wine|cocktails?|kitchen|eatery)\b/i;

/** True for a place to visit, not to eat, drink or stay: a gallery, museum, square or concert hall. */
export function isVisitOnlyPlace(venue) {
    if (!venue || typeof venue !== 'object') return false;
    if (String(venue.typeCategory ?? '').trim()) return false;
    const label = `${venue.typeLabel ?? ''} ${venue.vibe ?? ''}`;
    if (!label.trim()) return false;
    return !FOOD_OR_DRINK_LABEL.test(label);
}

/** The venues that are somewhere to eat, drink or stay. */
export function foodAndDrinkVenues(venues) {
    return (Array.isArray(venues) ? venues : []).filter((venue) => venue && !isVisitOnlyPlace(venue));
}

const FOOD_OR_DRINK_ASK = /\b(lunch(es|time)?|brunch|breakfast|brekk?(ie|y)|dinner|tea|eat(s|ing)?|food|bite|meal|feed|coffee|cafes?|latte|drinks?|drinking|beers?|pints?|schooners?|wines?|cocktails?|spritz|bars?|pubs?|rooftop bars?|beer gardens?|knock ?off)\b/i;

/** Whether the ask is for somewhere to eat or drink. */
export function asksForFoodOrDrink(text) {
    return FOOD_OR_DRINK_ASK.test(String(text ?? ''));
}

const TONIGHT_ASK = /\b(tonight|tonite|this evening|evening|night|after dark|dinner)\b/i;

/** Whether the ask is about tonight, when there is no sun to promise. */
export function asksAboutTonight(text) {
    return TONIGHT_ASK.test(String(text ?? ''));
}

/**
 * Whether Sunny may be told when venues get sun: only with today's hourly
 * forecast, while the sun is up, for an ask that isn't about tonight.
 * Without that, a sun window would come from the buildings alone and could
 * promise sun under cloud, at night or with no forecast at all.
 *
 * @param {string} text the guest's latest message
 * @param {object|null} forecast deriveSunForecast() result
 */
export function sunnyMaySpeakOfSun(text, forecast) {
    if (asksAboutTonight(text)) return false;
    if (!forecast?.hasHourly || !Array.isArray(forecast.hours)) return false;
    return forecast.now?.kind !== 'night';
}

/**
 * Sunny's answer, worked out on the phone, when nothing listed has every
 * feature the guest asked for (sunnyFocusVenues() found `amenityMatches: 0`).
 * It says so instead of offering venues that don't have them. Null when
 * something matches, or the ask named no feature.
 *
 * @param {{ label: string|null, asked: string[], amenityMatches: number|null }|null} focus
 */
export function noMatchReply(focus) {
    if (focus?.amenityMatches !== 0 || !Array.isArray(focus.asked) || !focus.asked.length) return null;
    const words = focus.asked.map((label) => String(label).toLowerCase());
    const bar = words.includes('bar');
    const features = new Intl.ListFormat('en-AU').format(words.filter((w) => w !== 'bar'));
    const what = [features, bar ? 'bar' : 'spot'].filter(Boolean).join(' ');
    const where = focus.label ? ` in ${focus.label}` : '';
    return `I can't see a ${what}${where} listed on the map, so I won't guess. Try another suburb, or check with the venue.`;
}
