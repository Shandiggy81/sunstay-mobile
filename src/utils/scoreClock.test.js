import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SCORE_STEP_MS, scoreInstant } from './scoreClock.js';
import { sunScoreFromWeather } from './scoreFromOpenMeteo.js';

// 8:40pm in Melbourne on 16 December 2026, with the sun low and dropping.
const EVENING = Date.parse('2026-12-16T08:40:00Z');
const MIN = 60_000;

describe('scoreInstant', () => {
    it('holds for five minutes, then steps', () => {
        assert.equal(scoreInstant(EVENING), EVENING);
        assert.equal(scoreInstant(EVENING + SCORE_STEP_MS - 1), EVENING);
        assert.equal(scoreInstant(EVENING + SCORE_STEP_MS), EVENING + SCORE_STEP_MS);
    });

    it('steps on the hour, when a profile moves to its next hour', () => {
        const nine = Date.parse('2026-12-16T09:00:00Z');
        assert.equal(scoreInstant(nine - 1), nine - SCORE_STEP_MS);
        assert.equal(scoreInstant(nine), nine);
    });

    it('gives a row scored early and a card scored late the same fallback score', () => {
        const venue = { id: 'a', lat: -37.8136, lng: 144.9631, tags: [] };
        const score = (ms) => sunScoreFromWeather({ cloudCoverPct: 0 }, venue, { now: new Date(ms) }).score;
        const start = Date.parse('2026-12-16T09:00:00Z');
        assert.notEqual(score(start), score(start + 4 * MIN), 'the raw clock drifts between surfaces');
        assert.equal(score(scoreInstant(start)), score(scoreInstant(start + 4 * MIN)));
    });
});
