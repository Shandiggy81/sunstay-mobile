import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    BBOX_FETCH_FRESH_MS,
    BBOX_READ_TIMEOUT_MS,
    BBOX_REFRESH_MS,
    BBOX_RETRY_MS,
    bboxContains,
    bboxToRead,
    isCompleteFetch,
    needsBboxFetch,
    recordBboxFetch,
    shouldReadBbox,
} from './bboxCoverage.js';
import { MICROCLIMATE_MAX_AGE_MINUTES } from './microclimateProvenance.js';

const NOW = 1_800_000_000_000;
const CBD = { minLng: 144.94, minLat: -37.83, maxLng: 144.99, maxLat: -37.80 };
const INSIDE_CBD = { minLng: 144.95, minLat: -37.82, maxLng: 144.98, maxLat: -37.81 };
const fetched = (overrides = {}) => ({ bbox: CBD, fetchedAt: NOW - 60_000, complete: true, ...overrides });

describe('needsBboxFetch', () => {
    it('keeps the freshness window at 10 minutes, under the 20-minute enrich interval', () => {
        assert.equal(BBOX_FETCH_FRESH_MS, 10 * 60 * 1000);
    });

    it('skips a bbox inside a fresh, complete fetch', () => {
        assert.equal(needsBboxFetch(INSIDE_CBD, [fetched()], { now: NOW }), false);
    });

    it('skips the same bbox fetched again', () => {
        assert.equal(needsBboxFetch(CBD, [fetched()], { now: NOW }), false);
    });

    it('fetches a bbox that extends partly outside', () => {
        const wider = { ...INSIDE_CBD, maxLng: 145.01 };
        assert.equal(needsBboxFetch(wider, [fetched()], { now: NOW }), true);
    });

    it('fetches when the covering fetch was truncated', () => {
        assert.equal(needsBboxFetch(INSIDE_CBD, [fetched({ complete: false })], { now: NOW }), true);
    });

    it('fetches when the covering fetch is older than 10 minutes', () => {
        const stale = fetched({ fetchedAt: NOW - BBOX_FETCH_FRESH_MS - 1 });
        assert.equal(needsBboxFetch(INSIDE_CBD, [stale], { now: NOW }), true);
        const exactlyTen = fetched({ fetchedAt: NOW - BBOX_FETCH_FRESH_MS });
        assert.equal(needsBboxFetch(INSIDE_CBD, [exactlyTen], { now: NOW }), true);
    });

    it('fetches when nothing has been fetched yet', () => {
        assert.equal(needsBboxFetch(INSIDE_CBD, [], { now: NOW }), true);
        assert.equal(needsBboxFetch(INSIDE_CBD, undefined, { now: NOW }), true);
    });

    it('makes no request for an invalid bbox', () => {
        assert.equal(needsBboxFetch(null, [], { now: NOW }), false);
        assert.equal(needsBboxFetch({ ...CBD, minLng: NaN }, [], { now: NOW }), false);
        assert.equal(needsBboxFetch({ ...CBD, maxLng: CBD.minLng }, [], { now: NOW }), false);
        assert.equal(needsBboxFetch({ minLng: 1, minLat: 2 }, [], { now: NOW }), false);
    });

    it('is covered by any one of several fetches', () => {
        const elsewhere = fetched({ bbox: { minLng: 145.1, minLat: -37.9, maxLng: 145.2, maxLat: -37.85 } });
        assert.equal(needsBboxFetch(INSIDE_CBD, [elsewhere, fetched()], { now: NOW }), false);
    });
});

describe('isCompleteFetch', () => {
    it('is complete only below the row limit', () => {
        assert.equal(isCompleteFetch(1100, 2000), true);
        assert.equal(isCompleteFetch(0, 2000), true);
        assert.equal(isCompleteFetch(2000, 2000), false);
        assert.equal(isCompleteFetch(undefined, 2000), false);
    });
});

describe('bboxContains', () => {
    it('counts shared edges as inside', () => {
        assert.equal(bboxContains(CBD, CBD), true);
        assert.equal(bboxContains(INSIDE_CBD, CBD), false);
    });
});

describe('recordBboxFetch', () => {
    it('adds the newest entry first and drops stale ones', () => {
        const stale = fetched({ fetchedAt: NOW - BBOX_FETCH_FRESH_MS - 1 });
        const recent = fetched();
        const entry = { bbox: INSIDE_CBD, fetchedAt: NOW, complete: true };
        assert.deepEqual(recordBboxFetch([recent, stale], entry, { now: NOW }), [entry, recent]);
    });

    it('caps the history length', () => {
        let history = [];
        for (let i = 0; i < 50; i++) {
            history = recordBboxFetch(history, { bbox: CBD, fetchedAt: NOW, complete: true }, { now: NOW });
        }
        assert.equal(history.length, 20);
    });
});

describe('bboxToRead', () => {
    const WHOLE_MAP = { minLng: 144.5, minLat: -38.2, maxLng: 145.5, maxLat: -37.5 };

    it('reads the whole map area for a viewport inside it, because the list scores every venue', () => {
        assert.equal(bboxToRead(CBD, WHOLE_MAP), WHOLE_MAP);
    });

    it('reads the whole map area before the map reports a viewport', () => {
        assert.equal(bboxToRead(null, WHOLE_MAP), WHOLE_MAP);
    });

    it('reads the viewport when the area was cut off at the row limit', () => {
        assert.equal(bboxToRead(CBD, WHOLE_MAP, { areaTruncated: true }), CBD);
    });

    it('reads a viewport that reaches outside the area', () => {
        const wider = { ...CBD, maxLng: 146 };
        assert.equal(bboxToRead(wider, WHOLE_MAP), wider);
    });

    it('reads the viewport when there is no area, and nothing when there is neither', () => {
        assert.equal(bboxToRead(CBD, null), CBD);
        assert.equal(bboxToRead(null, null), null);
    });
});

describe('shouldReadBbox', () => {
    const MIN = 60_000;
    const readAgo = (ms) => [fetched({ fetchedAt: NOW - ms })];
    const ask = (trigger, history, extra = {}) => shouldReadBbox({ trigger, bbox: CBD, history, now: NOW, ...extra });

    it('refreshes while rows read one server run late still have time for retries', () => {
        // Rows can already be 20 minutes old when read; three retries fit before they go stale.
        const ageWhenRefreshed = 20 * MIN + BBOX_REFRESH_MS;
        assert.ok(ageWhenRefreshed + 3 * BBOX_RETRY_MS < MICROCLIMATE_MAX_AGE_MINUTES * MIN);
    });

    it('reads for the first view, even in a tab opened in the background', () => {
        assert.equal(ask('view', []), true);
        assert.equal(ask('view', [], { hidden: true }), true);
    });

    it('keeps the 10-minute window when the map moves', () => {
        assert.equal(ask('view', readAgo(BBOX_FETCH_FRESH_MS - 1)), false);
        assert.equal(ask('view', readAgo(BBOX_FETCH_FRESH_MS)), true);
    });

    it('re-reads on the minute tick once the last read is as old as the server interval', () => {
        assert.equal(ask('tick', readAgo(BBOX_REFRESH_MS - 1)), false);
        assert.equal(ask('tick', readAgo(BBOX_REFRESH_MS)), true);
    });

    it('never re-reads while the page is hidden', () => {
        assert.equal(ask('tick', readAgo(90 * MIN), { hidden: true }), false);
        assert.equal(ask('visible', readAgo(90 * MIN), { hidden: true }), false);
    });

    it('re-reads on return only when the last read is over 10 minutes old', () => {
        assert.equal(ask('visible', readAgo(BBOX_FETCH_FRESH_MS - 1)), false);
        assert.equal(ask('visible', readAgo(BBOX_FETCH_FRESH_MS)), true);
    });

    it('never starts a second read while one is in flight', () => {
        for (const trigger of ['view', 'tick', 'visible']) {
            assert.equal(ask(trigger, [], { readStartedAt: NOW }), false);
            assert.equal(ask(trigger, [], { readStartedAt: NOW - BBOX_READ_TIMEOUT_MS + 1 }), false);
        }
    });

    it('replaces a read that outlived its timeout, left behind by a suspended page', () => {
        assert.equal(ask('visible', readAgo(90 * MIN), { readStartedAt: NOW - BBOX_READ_TIMEOUT_MS }), true);
    });

    it('waits 5 minutes after a failure before a tick tries again', () => {
        assert.equal(ask('tick', readAgo(30 * MIN), { failedAt: NOW - BBOX_RETRY_MS + 1 }), false);
        assert.equal(ask('tick', readAgo(30 * MIN), { failedAt: NOW - BBOX_RETRY_MS }), true);
    });

    it('lets a return or a map move try again sooner than that', () => {
        assert.equal(ask('visible', readAgo(30 * MIN), { failedAt: NOW - 1000 }), true);
        assert.equal(ask('view', [], { failedAt: NOW - 1000 }), true);
    });

    it('does not repeat a read cut off at the row limit on every tick or return', () => {
        // The same rows would come back; only the map moving closer gets the rest.
        const cutOff = [fetched({ complete: false, fetchedAt: NOW - MIN })];
        assert.equal(ask('tick', cutOff), false);
        assert.equal(ask('visible', cutOff), false);
        assert.equal(ask('view', cutOff), true);
        assert.equal(ask('tick', [fetched({ complete: false, fetchedAt: NOW - BBOX_REFRESH_MS })]), true);
    });

    it('asks for nothing without a valid bbox', () => {
        for (const trigger of ['view', 'tick', 'visible']) {
            assert.equal(shouldReadBbox({ trigger, bbox: null, history: [], now: NOW }), false);
        }
    });
});
