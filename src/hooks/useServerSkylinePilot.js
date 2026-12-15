import { useEffect, useState } from 'react';
import {
    nextSkylinePilot, readServerSkylinePilot, shouldRefreshSkylinePilot, skylinePilotAgeMs,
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
            let status;
            let reading = null;
            try {
                const response = await fetch('/api/skyline-pilot', { signal });
                status = response.status;
                if (response.ok) {
                    const ageMs = skylinePilotAgeMs(response.headers.get('age'));
                    const body = await response.json();
                    reading = readServerSkylinePilot(body, Date.now(), ageMs);
                }
            } catch {
                // A timeout or unreadable response keeps the last geometry, which holds until Melbourne midnight.
            }
            inFlight = false;
            if (controller.signal.aborted) return;
            const next = nextSkylinePilot(current, { status, reading }, Date.now());
            current = next.result;
            setData(current);
            refreshTimer = setTimeout(refresh, next.delay);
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
