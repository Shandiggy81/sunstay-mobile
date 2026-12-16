/**
 * The instant every surface works out its sun score for. The list, pins and card
 * re-render at different moments, so reading the clock separately let a fallback
 * score, which follows the sun's height, drift between them.
 *
 * @module utils/scoreClock
 */

export const SCORE_STEP_MS = 5 * 60 * 1000;

/** Epoch ms of the five-minute step `ms` falls in. Steps line up with the hour. */
export function scoreInstant(ms) {
    return Math.floor(ms / SCORE_STEP_MS) * SCORE_STEP_MS;
}
