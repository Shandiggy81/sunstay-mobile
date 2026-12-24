/**
 * The line under the headline at the top of a venue's card: the sun, once.
 *
 * It is the condition the list row and the card's header use (sunCondition.js).
 * Where that condition is only a state the headline already gives ("Cloudy"
 * under "Cloudy and calm"), it says the next useful thing instead.
 */

const NO_FORECAST = 'The forecast does not cover this hour yet';
const THROUGH_CLOUD = 'Some sun through the cloud';
const withoutStop = text => text.replace(/\.$/, '');

// "No more sun" speaks for every hour of daylight left, so each of them needs its sky and its wind.
const restIsForecast = model => model.lanes.every(lane => lane.hour <= model.selectedHour
    || lane.sky === 'night' || (lane.sky !== 'unknown' && lane.windKmh != null));

/**
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {ReturnType<import('./sunCondition.js').sunCondition>|null} condition the same model's condition
 * @returns {string}
 */
export function sunLine(model, condition) {
    if (!model || !condition || condition.state === 'unknown') return NO_FORECAST;
    const { state, text, short } = condition;
    if (!model.verdict || text !== short || state === 'sun' || state === 'part') return text;
    const { sunSentence } = model.verdict;
    if (state === 'dark') return 'The sun has set';
    // Only without a sunrise time to give: the hour's own first light.
    if (state === 'dawn' || sunSentence.startsWith(THROUGH_CLOUD)) return withoutStop(sunSentence);
    return restIsForecast(model) ? 'No more sun today' : text;
}
