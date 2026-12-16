/**
 * Decides when venues_in_bbox is read, and for which area, given the areas
 * already fetched. While the first view settles the map reports its bounds
 * several times, and each later view usually sits inside one that was just
 * read in full, so re-reading it would only download the same rows.
 *
 * @module utils/bboxCoverage
 */

// enrich-microclimate refreshes the cached readings every 20 minutes, so a
// fetch younger than this is never more than one refresh behind.
export const BBOX_FETCH_FRESH_MS = 10 * 60 * 1000;

// An open page re-reads at the server's own pace: sooner would often download
// the same rows. Rows are at most about 20 minutes old when read, so this
// leaves time for a few retries before they go stale at 60 minutes
// (microclimateProvenance.js).
export const BBOX_REFRESH_MS = 20 * 60 * 1000;

// After a failed read, the minute tick waits this long before it tries again.
export const BBOX_RETRY_MS = 5 * 60 * 1000;

// A read is aborted after this long.
export const BBOX_READ_TIMEOUT_MS = 5000;

// Enough to cover a session's recent viewports without the list growing.
const MAX_HISTORY = 20;

function isValidBbox(bbox) {
    if (!bbox) return false;
    const { minLng, minLat, maxLng, maxLat } = bbox;
    if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite)) return false;
    return maxLng > minLng && maxLat > minLat;
}

/** True when `inner` lies entirely inside `outer`; shared edges count as inside. */
export function bboxContains(outer, inner) {
    return outer.minLng <= inner.minLng
        && outer.minLat <= inner.minLat
        && outer.maxLng >= inner.maxLng
        && outer.maxLat >= inner.maxLat;
}

/**
 * A response is complete when it holds fewer rows than the limit asked for.
 * At the limit the server may have cut rows off, so the area is not covered.
 */
export function isCompleteFetch(rowCount, limit) {
    return Number.isFinite(rowCount) && Number.isFinite(limit) && rowCount < limit;
}

/**
 * @param {{minLng:number,minLat:number,maxLng:number,maxLat:number}|null} bbox
 * @param {Array<{ bbox: object, fetchedAt: number, complete: boolean }>} history
 * @param {{ now?: number, maxAgeMs?: number }} [options]
 * @returns {boolean} false for an invalid bbox (nothing to request) or one
 *   inside a fresh, complete fetch; true otherwise.
 */
export function needsBboxFetch(bbox, history, { now = Date.now(), maxAgeMs = BBOX_FETCH_FRESH_MS } = {}) {
    if (!isValidBbox(bbox)) return false;
    if (!Array.isArray(history)) return true;
    return !history.some((entry) => entry
        && entry.complete
        && Number.isFinite(entry.fetchedAt)
        && now - entry.fetchedAt < maxAgeMs
        && isValidBbox(entry.bbox)
        && bboxContains(entry.bbox, bbox));
}

/**
 * The history with this fetch added, newest first, dropping stale entries.
 *
 * @returns {Array<{ bbox: object, fetchedAt: number, complete: boolean }>}
 */
export function recordBboxFetch(history, entry, { now = Date.now(), maxAgeMs = BBOX_FETCH_FRESH_MS } = {}) {
    const kept = (Array.isArray(history) ? history : [])
        .filter((e) => e && now - e.fetchedAt < maxAgeMs);
    return [entry, ...kept].slice(0, MAX_HISTORY);
}

/**
 * The area to read for a map viewport. The list scores every venue, not only
 * the ones in view, so this is the whole map area whenever it holds the
 * viewport. It is the viewport itself when the area's read was cut off at the
 * row limit.
 *
 * @param {object|null} view the map's viewport, null until the map reports one
 * @param {object|null} area the whole map area, null until the app sets it
 * @param {{ areaTruncated?: boolean }} [options]
 * @returns {object|null}
 */
export function bboxToRead(view, area, { areaTruncated = false } = {}) {
    if (!area) return view ?? null;
    if (!view) return area;
    return !areaTruncated && bboxContains(area, view) ? area : view;
}

/**
 * Whether to read `bbox` now. One read at a time, and none on a hidden page
 * apart from the first view of a tab opened in the background.
 *
 * @param {{
 *   trigger: 'view'|'tick'|'visible',
 *   bbox: object|null,
 *   history: Array<{ bbox: object, fetchedAt: number, complete: boolean }>,
 *   now: number,
 *   hidden?: boolean,
 *   readStartedAt?: number|null,
 *   failedAt?: number|null,
 * }} input `trigger` is the first or a moved view, the minute tick, or the page
 *   coming back on screen. `readStartedAt` is the unfinished read's start and
 *   `failedAt` the last read's failure, if it failed.
 * @returns {boolean}
 */
export function shouldReadBbox({ trigger, bbox, history, now, hidden = false, readStartedAt = null, failedAt = null }) {
    // A read older than its own timeout was frozen with a suspended page.
    if (readStartedAt != null && now - readStartedAt < BBOX_READ_TIMEOUT_MS) return false;
    if (trigger === 'view') return needsBboxFetch(bbox, history, { now });
    if (hidden) return false;
    // Reading a cut-off area again would only return the same rows, so here its age decides alone.
    const reads = (history ?? []).map((entry) => ({ ...entry, complete: true }));
    if (trigger === 'visible') return needsBboxFetch(bbox, reads, { now });
    if (failedAt != null && now - failedAt < BBOX_RETRY_MS) return false;
    return needsBboxFetch(bbox, reads, { now, maxAgeMs: BBOX_REFRESH_MS });
}
