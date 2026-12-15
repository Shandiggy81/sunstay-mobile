import { useEffect, useState } from 'react';
import {
    readServerSkylinePilot, shouldRefreshSkylinePilot, skylinePilotAgeMs, skylinePilotRefreshDelay,
    SKYLINE_PILOT_FETCH_TIMEOUT_MS,
} from '../utils/skylinePilot.js';
import { openMeteoAbortSignal } from '../utils/weatherService.js';

export function useServerSkylinePilot() {
    const [data, setData] = useState(null);
    useEffect(() => {
        if (import.meta.env.VITE_SKYLINE_PILOT !== '1') return undefined;
        const controller = new AbortController();
        let current = null;
        let inFlight = false;
        let refreshTimer;

        async function refresh() {
            if (inFlight || controller.signal.aborted) return;
            inFlight = true;
            clearTimeout(refreshTimer);
            const signal = openMeteoAbortSignal(controller.signal, SKYLINE_PILOT_FETCH_TIMEOUT_MS);
            let result = null;
            try {
                const response = await fetch('/api/skyline-pilot', { signal });
                if (response.ok) {
                    const ageMs = skylinePilotAgeMs(response.headers.get('age'));
                    const body = await response.json();
                    result = readServerSkylinePilot(body, Date.now(), ageMs);
                }
            } catch {
                // A timeout or unreadable response falls back to the year-round curve.
            }
            inFlight = false;
            if (controller.signal.aborted) return;
            current = result;
            setData(result);
            refreshTimer = setTimeout(refresh, skylinePilotRefreshDelay(result, Date.now()));
        }

        function onVisibilityChange() {
            if (document.visibilityState === 'visible' && shouldRefreshSkylinePilot(current, Date.now())) refresh();
        }

        document.addEventListener('visibilitychange', onVisibilityChange);
        refresh();
        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange);
            controller.abort();
            clearTimeout(refreshTimer);
        };
    }, []);
    return data;
}
