import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fetchVenuesInBbox } from '../utils/venuesInBboxQuery';
import { mergeMicroclimateRows } from '../utils/microclimate';
import { freshMicroclimateRows, newestWeatherComputedAt } from '../utils/microclimateProvenance.js';
import {
    BBOX_READ_TIMEOUT_MS, bboxToRead, isCompleteFetch, recordBboxFetch, shouldReadBbox,
} from '../utils/bboxCoverage.js';
import { useMinuteNow } from './useCafeRowSun.js';

/**
 * Microclimate for the venues on the map, via the `venues_in_bbox` RPC. Rows
 * from earlier reads are kept, so a venue's score does not change when the map
 * moves away from it.
 *
 * `byId` holds only fresh rows, and this is the one place that decides it, so
 * the list, pins and card use a reading, or drop it, together. While the page is
 * on screen the rows are read again every 20 minutes, and on a return after 10
 * (utils/bboxCoverage.js). A stale row is dropped only once that read has
 * finished, so a return does not flash the fallback scores first.
 *
 * This deliberately does not replace `useVenues`. The RPC returns a narrow
 * projection (id, name, coordinates and microclimate) while the venue sheet
 * reads dozens of columns — images, tags, shielding, room types, happy hour.
 * So this is a viewport-scoped overlay keyed by venue id, merged onto the full
 * rows at the point of display.
 *
 * The response is stored as-is, including the cached profile columns the map
 * styles from: `effective_sun`, `effective_wind`, `sun_now`,
 * `sun_hour_fraction` (24 Melbourne-local hours), `wind_shelter_score`,
 * `canyon_aspect_hw`, `geometry_confidence`, `weather_computed_at`,
 * `comfort_hint`. The time-of-day slider is a local array lookup. No refetch.
 *
 * Failure is always soft: any error keeps the rows already held until they go stale, and
 * the UI falls back to its existing client-side estimates only for venues with no fresh row.
 *
 * @module hooks/useVenuesInBbox
 */

const EMPTY = Object.freeze({});

// The map fires moveend continuously while a user pans. Waiting for the
// gesture to settle keeps this to one request per intentional viewport change.
const BBOX_DEBOUNCE_MS = 350;

// Round the bbox before using it as a dependency, so sub-metre jitter from
// inertial panning does not spam the network.
const BBOX_PRECISION = 3;

const pageHidden = () => document.visibilityState === 'hidden';
const bboxKeyOf = (bbox) => (bbox ? `${bbox.minLng},${bbox.minLat},${bbox.maxLng},${bbox.maxLat}` : null);

const roundTo = (n, places) => {
    const factor = 10 ** places;
    return Math.round(n * factor) / factor;
};

function normalizeBbox(bbox) {
    if (!bbox) return null;
    const { minLng, minLat, maxLng, maxLat } = bbox;
    const values = [minLng, minLat, maxLng, maxLat].map(Number);
    if (!values.every(Number.isFinite)) return null;
    const [west, south, east, north] = values;
    if (east <= west || north <= south) return null;
    return {
        minLng: roundTo(west, BBOX_PRECISION),
        minLat: roundTo(south, BBOX_PRECISION),
        maxLng: roundTo(east, BBOX_PRECISION),
        maxLat: roundTo(north, BBOX_PRECISION),
    };
}

// venues_in_bbox returns at most p_limit rows (server default 500, capped at
// 2,000) in id order, not by what's on screen. With ~1,000 venues in the CBD a
// zoomed-out view would leave half the pins without their sun reading, so ask
// for the server's maximum (~480 bytes a row).
export const BBOX_ROW_LIMIT = 2000;

/**
 * @param {{minLng:number,minLat:number,maxLng:number,maxLat:number}|null} bbox the map viewport
 * @param {{ area?: object|null, limit?: number, enabled?: boolean }} [options] `area` is the whole map area
 * @returns {{ byId: Record<string, object>, heldById: Record<string, object>, isLoading: boolean, error: any, source: 'rpc'|'none', count: number, newestComputedAt: number|null }}
 *   `byId` has the fresh rows only. `heldById` also keeps stale ones, for saying how old a reading is.
 */
export function useVenuesInBbox(bbox, { area = null, limit = BBOX_ROW_LIMIT, enabled = true } = {}) {
    const view = useMemo(() => normalizeBbox(bbox), [bbox]);
    const wholeArea = useMemo(() => normalizeBbox(area), [area]);
    const [areaTruncated, setAreaTruncated] = useState(false);
    const target = bboxToRead(view, wholeArea, { areaTruncated });
    // Primitive dependencies, so re-running is driven by the numbers rather
    // than by a fresh object identity on every map event.
    const viewKey = bboxKeyOf(view);
    const targetKey = bboxKeyOf(target);

    const [heldById, setHeldById] = useState(EMPTY);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);
    // When the held rows' ages were last judged. It stands still during a read
    // and while the page is hidden.
    const minuteNow = useMinuteNow();
    const [judgedAt, setJudgedAt] = useState(minuteNow);
    // Areas already read, so one inside a fresh, complete read is not
    // downloaded again. Its rows are already in heldById.
    const fetchHistoryRef = useRef([]);
    // Starts a read if one is due. Returns true while a read is running.
    const checkRef = useRef(null);

    useEffect(() => {
        if (!enabled || !targetKey || !supabase) return undefined;

        let read = null;
        let failedAt = null;

        async function start() {
            read?.controller.abort();
            const current = { controller: new AbortController(), startedAt: Date.now() };
            read = current;
            const timeoutId = setTimeout(() => current.controller.abort(), BBOX_READ_TIMEOUT_MS);
            setIsLoading(true);

            let data = null;
            let readError = null;
            try {
                ({ data, error: readError } = await fetchVenuesInBbox(supabase, target, { limit, signal: current.controller.signal }));
            } catch (err) {
                readError = err;
            }
            clearTimeout(timeoutId);
            // Replaced by a later read, or the area changed.
            if (read !== current) return;
            read = null;

            if (readError) {
                console.warn('[useVenuesInBbox] venues_in_bbox failed, keeping the rows already held:', readError.message || readError);
                failedAt = Date.now();
            } else {
                // Rows pass through unchanged so Mapbox styling can read
                // the cached microclimate columns directly. Merged, not
                // replaced: venues outside this area keep their rows,
                // so the list scores them the same way as the pins.
                setHeldById((prev) => mergeMicroclimateRows(prev, data));
                const complete = isCompleteFetch(Array.isArray(data) ? data.length : NaN, limit);
                fetchHistoryRef.current = recordBboxFetch(fetchHistoryRef.current, { bbox: target, fetchedAt: Date.now(), complete });
                if (!complete) setAreaTruncated(true);
                failedAt = null;
            }
            setError(readError);
            setJudgedAt(Date.now());
            setIsLoading(false);
        }

        function check(trigger) {
            const due = shouldReadBbox({
                trigger, bbox: target, history: fetchHistoryRef.current, now: Date.now(),
                hidden: pageHidden(), readStartedAt: read?.startedAt ?? null, failedAt,
            });
            if (due) start();
            return read != null;
        }

        function onVisibilityChange() {
            if (!pageHidden() && !check('visible')) setJudgedAt(Date.now());
        }

        checkRef.current = check;
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            checkRef.current = null;
            document.removeEventListener('visibilitychange', onVisibilityChange);
            const unfinished = read;
            read = null;
            unfinished?.controller.abort();
            setIsLoading(false);
        };
        // `target` is part of `targetKey`.
    }, [targetKey, limit, enabled]);

    // The first view, and each one the map settles on after it.
    useEffect(() => {
        const debounceId = setTimeout(() => checkRef.current?.('view'), BBOX_DEBOUNCE_MS);
        return () => clearTimeout(debounceId);
    }, [viewKey, targetKey, limit, enabled]);

    useEffect(() => {
        if (!checkRef.current?.('tick') && !pageHidden()) setJudgedAt(minuteNow);
    }, [minuteNow]);

    const shownRef = useRef(null);
    const byId = useMemo(() => freshMicroclimateRows(heldById, judgedAt, shownRef.current), [heldById, judgedAt]);
    useEffect(() => { shownRef.current = byId; }, [byId]);

    const count = useMemo(() => Object.keys(byId).length, [byId]);
    // Across every held row, including viewports already left; epoch ms.
    const newestComputedAt = useMemo(() => newestWeatherComputedAt(heldById), [heldById]);

    return {
        byId,
        heldById,
        isLoading,
        error,
        source: count > 0 ? 'rpc' : 'none',
        count,
        newestComputedAt,
    };
}

export default useVenuesInBbox;
