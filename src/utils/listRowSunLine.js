import { conditionDetail } from './sunCondition.js';

/**
 * One visible sun/wind sentence for a list row: the hour's sun condition
 * (utils/sunCondition.js), then the wind: "In the sun until 7:26pm · Calm".
 * The row's aria-label stays independent (utils/venueRowLabel.js).
 *
 * `hidden`: the row leaves the condition out, because its sun comes from the
 * buildings and they are still loading (a café row), or a sun-moment line
 * already says when the sun comes.
 * `inBadge`: the row shows a Night or Rain badge, which already says "After
 * dark", "Raining" or "Rain likely", so the line leaves those words out and the
 * row says them once. What follows them is not a repeat and stays: "Sun from
 * 4pm" in rain, "Sunrise 6:02am" before dawn.
 *
 * @param {{ condition?: { state: string, text: string }|null, windText?: string|null, hidden?: boolean, inBadge?: boolean }} [row]
 * @returns {string|null}
 */
export function listRowSunLine({ condition = null, windText = null, hidden = false, inBadge = false } = {}) {
    const sun = hidden ? '' : conditionWords(condition, inBadge);
    return [sun, clean(windText)].filter(Boolean).join(' · ') || null;
}

const clean = value => (typeof value === 'string' ? value.trim() : '');

const BADGE_STATES = new Set(['rain', 'dawn', 'dark']);

function conditionWords(condition, inBadge) {
    const text = clean(condition?.text);
    if (!text || !inBadge || !BADGE_STATES.has(condition.state)) return text;
    const detail = conditionDetail(condition);
    return detail.charAt(0).toUpperCase() + detail.slice(1);
}
