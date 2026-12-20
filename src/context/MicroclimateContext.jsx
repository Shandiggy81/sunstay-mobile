import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useWeather } from './WeatherContext.jsx';
import { useVenuesInBbox } from '../hooks/useVenuesInBbox';
import { useScoreNow } from '../hooks/useCafeRowSun.js';
import { lookupMicroclimateEntry, readMicroclimate } from '../utils/microclimate';

/**
 * Viewport-scoped microclimate, fetched from the `venues_in_bbox` RPC and read
 * at whatever Melbourne wall-clock time the time-of-day slider is sitting on.
 *
 * State and actions are separate contexts so the slider (a writer) does not
 * subscribe to readings. VenueMap is both: it publishes bbox/slider and also
 * reads `byId` so marker colour/size follow cached `effective_sun` /
 * `effective_wind` / `sun_hour_fraction` instead of client weather estimates.
 *
 * @module context/MicroclimateContext
 */

const MicroclimateStateContext = createContext(null);
const MicroclimateActionsContext = createContext(null);

const EMPTY_READING = Object.freeze({
    available: false,
    sunFraction: null,
    sunPercent: '—',
    sunLabel: null,
    windExposure: null,
    windSpeedMs: null,
    windLabel: null,
    comfortHint: null,
    isLiveSun: false,
    confidence: null,
});

const sameBbox = (a, b) => Boolean(
    a && b
    && a.minLng === b.minLng
    && a.minLat === b.minLat
    && a.maxLng === b.maxLng
    && a.maxLat === b.maxLat,
);

export const MicroclimateProvider = ({ children }) => {
    const [viewportBbox, setViewportBbox] = useState(null);
    // The whole map area. It is what gets read, because the list scores every
    // venue, and it needs no map: a missing Mapbox token or a device without
    // WebGL should not take the list's microclimate down with it.
    const [fallbackBbox, setFallbackBboxState] = useState(null);
    // null means "whatever the server resolved for now"; a number is the
    // Melbourne wall-clock minute the user has scrubbed to.
    const [todMinutes, setTodMinutesState] = useState(null);
    const { setScorePreviewMinutes } = useWeather();

    const { byId, heldById, isLoading, error, source, count, newestComputedAt } = useVenuesInBbox(viewportBbox, { area: fallbackBbox });

    const setBbox = useCallback((next) => {
        setViewportBbox((prev) => (!next || sameBbox(prev, next) ? prev : next));
    }, []);

    const setFallbackBbox = useCallback((next) => {
        setFallbackBboxState((prev) => (!next || sameBbox(prev, next) ? prev : next));
    }, []);

    const setTodMinutes = useCallback((minutes) => {
        const value = minutes == null ? null : Number(minutes);
        if (value !== null && !Number.isFinite(value)) return;
        setTodMinutesState(value);
        setScorePreviewMinutes(value);
    }, [setScorePreviewMinutes]);

    // Stable for the provider's lifetime, so writers never re-render.
    const actions = useMemo(
        () => ({ setBbox, setFallbackBbox, setTodMinutes }),
        [setBbox, setFallbackBbox, setTodMinutes],
    );

    const state = useMemo(
        () => ({ byId, heldById, todMinutes, isLoading, error, source, count, newestComputedAt, viewportBbox }),
        [byId, heldById, todMinutes, isLoading, error, source, count, newestComputedAt, viewportBbox],
    );

    return (
        <MicroclimateActionsContext.Provider value={actions}>
            <MicroclimateStateContext.Provider value={state}>
                {children}
            </MicroclimateStateContext.Provider>
        </MicroclimateActionsContext.Provider>
    );
};

/**
 * Writer side: report the map viewport and the slider position.
 * Safe to call outside the provider, where it is a no-op.
 *
 * @returns {{ setBbox: Function, setTodMinutes: Function }}
 */
export const useMicroclimateActions = () => {
    const ctx = useContext(MicroclimateActionsContext);
    return ctx ?? NOOP_ACTIONS;
};

const NOOP_ACTIONS = Object.freeze({
    setBbox: () => {},
    setFallbackBbox: () => {},
    setTodMinutes: () => {},
});

/**
 * Reader side: the whole payload. `byId` has only fresh rows, so look venues up
 * in it without another freshness check. `heldById` also keeps stale rows, only
 * for saying how old a reading is.
 *
 * @returns {{ byId: Record<string, object>, heldById: Record<string, object>, todMinutes: number|null, isLoading: boolean, error: any, source: string, count: number, newestComputedAt: number|null, viewportBbox: object|null }}
 */
export const useMicroclimateState = () => {
    const ctx = useContext(MicroclimateStateContext);
    return ctx ?? EMPTY_STATE;
};

const EMPTY_STATE = Object.freeze({
    byId: Object.freeze({}),
    heldById: Object.freeze({}),
    todMinutes: null,
    isLoading: false,
    error: null,
    source: 'none',
    count: 0,
    newestComputedAt: null,
    viewportBbox: null,
});

/** Give every surface in the main app the same read-only profile overlay. */
export function MicroclimateReadingsProvider({ byId, children }) {
    const state = useMicroclimateState();
    const current = useMemo(() => state.byId === byId ? state : { ...state, byId }, [state, byId]);
    return <MicroclimateStateContext.Provider value={current}>{children}</MicroclimateStateContext.Provider>;
}

/**
 * One venue's reading at the current slider time.
 *
 * @param {string|number|null|undefined} venueId
 * @returns {typeof EMPTY_READING}
 */
export const useVenueMicroclimate = (venueId) => {
    const { byId, todMinutes } = useMicroclimateState();
    const scoreNow = useScoreNow();
    return useMemo(() => {
        if (venueId == null) return EMPTY_READING;
        const entry = lookupMicroclimateEntry(byId, venueId);
        if (!entry) return EMPTY_READING;
        return readMicroclimate(entry, todMinutes, new Date(scoreNow));
    }, [byId, venueId, todMinutes, scoreNow]);
};

export default MicroclimateStateContext;
