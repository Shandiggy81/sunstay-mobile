import { sceneStretches } from './clayScene.js';
import { modelSky, sliderHours, sliderTrack } from './sunSlider.js';

/**
 * The first answer on a venue's card (VenueAnswer.jsx): a headline, the sun in
 * one line, and the time slider in the day's colours, for now or the hour the
 * guest picks. All of it comes from the card's own day model.
 */

const NO_FORECAST = 'The forecast does not cover this hour yet';
const THROUGH_CLOUD = 'Some sun through the cloud';
const withoutStop = text => text.replace(/\.$/, '');

// "No more sun" speaks for every hour of daylight left, so each of them needs its sky and its wind.
const restIsForecast = model => model.lanes.every(lane => lane.hour <= model.selectedHour
    || lane.sky === 'night' || (lane.sky !== 'unknown' && lane.windKmh != null));

/**
 * The line under the headline: the sun, once. It is the condition the list row
 * and the card's header use (sunCondition.js). Where that condition is only a
 * state the headline already gives ("Cloudy" under "Cloudy and calm"), it says
 * the next useful thing instead.
 *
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

/**
 * @param {ReturnType<import('./outsideToday.js').outsideToday>} model
 * @param {ReturnType<import('./sunCondition.js').sunCondition>|null} condition the same model's condition
 * @param {{ windows?: Array<{ start: Date, end: Date }>|null, timeZone?: string }} [day] today's building windows, as the picture has them
 * @returns {null | { isNow: boolean, when: string, spokenWhen: string, headline: string|null, state: string|null, line: string,
 *   slider: { range: { start: number, end: number }, value: number, valueText: string,
 *     track: ReturnType<typeof sliderTrack>, hours: ReturnType<typeof sliderHours> } }}
 *   `headline` is null while there is no wind to judge
 */
export function outsideAnswer(model, condition, { windows = null, timeZone } = {}) {
    if (!model) return null;
    const { range, sunriseHour: sunrise, sunsetHour: sunset } = model;
    return {
        isNow: model.isNow,
        when: model.isNow ? 'Now' : model.timeLabel,
        spokenWhen: model.whenLabel,
        headline: model.verdict?.headline ?? null,
        state: model.verdict?.state ?? null,
        line: sunLine(model, condition),
        slider: {
            range,
            value: model.selectedHour,
            valueText: model.spoken,
            track: sliderTrack(range, { stretches: sceneStretches(model, { windows, timeZone }), sunrise, sunset, skyAt: modelSky(model) }),
            hours: sliderHours(range),
        },
    };
}
