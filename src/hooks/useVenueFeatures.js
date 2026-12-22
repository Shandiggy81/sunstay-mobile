import { useCallback, useEffect, useMemo, useState } from 'react';
import { nextAreaUpdateEnd } from '../utils/areaUpdates.js';
import { currentLiveFeatures, restoreLivePreview, serialiseLivePreview } from '../utils/venueFeaturePin.js';

// The partner preview's right-now area updates stay on this device (no server
// write): kept in localStorage so a reload doesn't lose them. Each update ends
// at its own time; a saved preview older than 12 h is dropped whole.
const STORAGE_KEY = 'ss-partner-live-preview';

function readSaved() {
    try { return restoreLivePreview(localStorage.getItem(STORAGE_KEY)); } catch { return {}; }
}

/**
 * `liveVenueFeatures` is what the map pin, list rows and card read: only the
 * updates still running, and the warmth flags they imply. It is worked out
 * again when the next update ends and when the page comes back to the screen
 * (a backgrounded tab's timers sleep). `updateLiveVenueFeature` changes the
 * saved entries: `(venueId, patch)`, or a function of all of them.
 */
export function useVenueFeatures() {
    const [saved, setSaved] = useState(readSaved);
    const [now, setNow] = useState(() => Date.now());
    const liveVenueFeatures = useMemo(() => currentLiveFeatures(saved, now), [saved, now]);

    useEffect(() => {
        try {
            if (Object.keys(saved).length) localStorage.setItem(STORAGE_KEY, serialiseLivePreview(saved));
            else localStorage.removeItem(STORAGE_KEY);
        } catch { /* Private mode or blocked storage: the preview still works in memory. */ }
    }, [saved]);

    useEffect(() => {
        const at = Date.now();
        const ends = Object.values(saved).map(entry => nextAreaUpdateEnd(entry?.areaUpdates, at)).filter(end => end != null);
        const timer = ends.length ? setTimeout(() => setNow(Date.now()), Math.min(...ends) + 1000) : null;
        const onVisible = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            if (timer) clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [saved, now]);

    const updateLiveVenueFeature = useCallback((venueId, patch) => {
        // A new update is stamped with the real time, so the view must be too.
        setNow(Date.now());
        if (typeof venueId === 'function') {
            setSaved(venueId);
            return;
        }
        setSaved(prev => ({
            ...prev,
            [venueId]: {
                ...(prev[venueId] || {}),
                ...patch,
            },
        }));
    }, []);

    return { liveVenueFeatures, updateLiveVenueFeature };
}
