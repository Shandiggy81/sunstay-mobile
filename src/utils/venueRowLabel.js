import { conditionDetail } from './sunCondition.js';

/**
 * A venue list row's accessible name.
 *
 * The row's button shows the venue's name, its type and suburb, its sun line and
 * any reason lines. The name says those first, word for word and in the same
 * order, so it passes Label in Name (WCAG 2.5.3, see labelInName.js). Then come
 * the facts the button doesn't show: the stay's sun moment, a café's clear-day
 * sun, the wind speed, outdoor spaces, the sun condition where the line leaves it
 * to a Night or Rain badge, feels-like and access. "Venue:" leads, so the rows
 * are easy to tell from other buttons. No sun score: guests get the condition.
 *
 * Text values are what the row renders, or null when it renders nothing.
 *
 * @param {object} row
 * @param {string} row.venueName
 * @param {string|null} [row.subtitle] Type and suburb, e.g. "Cafe · Melbourne".
 * @param {string|null} [row.sunLine] The visible sun line, e.g. "In the sun until 8pm · Light wind".
 * @param {Array<string|null>} [row.notes] Visible reason lines, in screen order.
 * @param {string|null} [row.stayBadge] A stay's sun-moment badge, shown below the button.
 * @param {string|null} [row.clearDay] A café's clear-day sun as shown under the row, e.g. "Clear day: 3h 3m sun".
 * @param {number|null} [row.windKmh]
 * @param {string[]} [row.outdoor] Outdoor-space words, e.g. "Beer garden".
 * @param {{ state: string, text: string, spoken?: string, short?: string }|null} [row.condition]
 *   sunCondition() at the list's time. Said only when the sun line leaves it out, beside the
 *   row's Night or Rain badge, which screen readers skip.
 * @param {number|null} [row.feelsLike]
 * @param {string[]} [row.amenities]
 * @returns {string}
 */
export function venueRowLabel({
    venueName,
    subtitle = null,
    sunLine = null,
    notes = [],
    stayBadge = null,
    clearDay = null,
    windKmh = null,
    outdoor = [],
    condition = null,
    feelsLike = null,
    amenities = [],
} = {}) {
    const parts = [
        `Venue: ${text(venueName) || 'Unnamed venue'}`,
        text(subtitle),
        text(sunLine),
        ...notes.map(text),
        text(stayBadge),
        text(clearDay),
        Number.isFinite(windKmh) ? `Wind ${windKmh} km/h` : '',
        ...outdoor.map(text),
        conditionPhrase(condition, sunLine),
        Number.isFinite(feelsLike) ? `Feels like ${feelsLike} degrees Celsius` : '',
        amenities.map(text).filter(Boolean).join(', '),
    ].map(part => part.replace(/[.\s]+$/u, '')).filter(Boolean);
    return `${parts.join('. ')}.`;
}

function text(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function conditionPhrase(condition, sunLine) {
    const shown = text(condition?.text);
    if (!shown) return '';
    const line = text(sunLine);
    if (line.includes(shown)) return '';
    // Beside its badge the line keeps the time ("Sun from 4pm", "Sunrise 6:02am"), so the name adds the state words alone.
    const detail = conditionDetail(condition);
    if (detail && line.toLowerCase().includes(detail.toLowerCase())) return text(condition.short) || shown;
    return text(condition.spoken) || shown;
}
