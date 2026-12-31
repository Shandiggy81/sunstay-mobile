import { sunTier } from './sunPin.js';
import { conditionsClause } from './homeConditions.js';

/** Count existing map-pin tiers; missing scores never become a sun claim. */
export function mapHomeSummary(scores) {
    const known = scores.filter(Number.isFinite);
    return {
        total: scores.length,
        known: known.length,
        fullSun: known.filter(score => sunTier(Math.round(score)) === 'full').length,
        partSun: known.filter(score => sunTier(Math.round(score)) === 'part').length,
    };
}

/**
 * The sun clause after the venue count on the home sheet. At night the full-sun
 * count is always 0, which reads like bad news, so say "after dark" instead.
 * On a patchy day nothing may reach full sun while plenty get some, so lead
 * with that; with neither, say so plainly rather than "0 in full sun".
 * No known scores means no sun claim at all (null).
 */
export function homeSunClause(summary, forecastKind) {
    if (!summary || summary.known <= 0) return null;
    if (forecastKind === 'night') return 'after dark';
    const fmt = n => n.toLocaleString('en-AU');
    if (summary.fullSun > 0) return `${fmt(summary.fullSun)} in full sun`;
    if (summary.partSun > 0) return `${fmt(summary.partSun)} with some sun`;
    return 'little direct sun now';
}

/** Clay icon beside each weather condition's clause (homeConditions kinds). */
export const CONDITION_CLAUSE_ICONS = Object.freeze({ wet: 'rain', hot: 'thermometer', cold: 'jacket', windy: 'windsock', grey: 'cloud' });

/**
 * The home sheet's clause and the clay icon beside it, picked together so the
 * icon always matches the words: rain beside "raining" or "rain likely", night
 * beside "after dark", and the sun only beside a full-sun count. A wet, cold,
 * windy or grey condition leads; otherwise the sun clause. Null with nothing to say.
 * `rain` is the sky-now verdict's rain (skyNow.js), which picks the wet wording.
 * @returns {{ text: string, icon: string } | null}
 */
export function homeSheetClause({ venues, condition, summary, night = false, rain = null, features }) {
    const conditionText = conditionsClause(venues, condition, { rain, features });
    if (!condition && rain) return { text: rain === 'raining' ? 'raining' : 'rain likely', icon: 'rain' };
    if (conditionText) return { text: conditionText, icon: CONDITION_CLAUSE_ICONS[condition] };
    const text = homeSunClause(summary, night ? 'night' : null);
    if (!text) return null;
    return { text, icon: night ? 'night' : summary.fullSun > 0 ? 'sun' : 'sun-cloud' };
}

/**
 * The clause for the one-line sheet while Rain or Wind is on. "raining · 36 cosy
 * and dry" doesn't fit a phone, and the icon beside it already shows the weather,
 * so only the part after the dot stays: "36 cosy and dry".
 */
export function slimClause(clause) {
    return clause ? clause.split(' · ').at(-1) : null;
}

/**
 * The home sheet summary button's accessible name: the words it shows ("1,087
 * venues, 391 in full sun"), then what it does, so a speech user can say what
 * they see (WCAG 2.5.3 Label in Name). After Dark shows "Tonight's events" and
 * its name already carries those words.
 */
export function homeSummaryLabel({ mode, count, clause } = {}) {
    if (mode === 'after-dark') return "Show tonight's events";
    const words = [count, mode === 'sun' ? clause : null]
        .map(value => (value == null ? '' : String(value).trim()))
        .filter(Boolean)
        .join(', ')
        .replace(/[.…\s]+$/u, '');
    return words ? `${words}. Show venue list` : 'Show venue list';
}
