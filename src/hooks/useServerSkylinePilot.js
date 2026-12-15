import { useEffect, useState } from 'react';
import {
    readServerSkylinePilot, skylinePilotAgeMs, skylinePilotRefreshDelay, SKYLINE_PILOT_FETCH_TIMEOUT_MS,
} from '../utils/skylinePilot.js';
import { openMeteoAbortSignal } from '../utils/weatherService.js';

export function useServerSkylinePilot() {
    const [data, setData] = useState(null);
    const [refresh, setRefresh] = useState(0);
    useEffect(() => {
        if (import.meta.env.VITE_SKYLINE_PILOT !== '1') return undefined;
        const controller = new AbortController();
        const signal = openMeteoAbortSignal(controller.signal, SKYLINE_PILOT_FETCH_TIMEOUT_MS);
        let refreshTimer;

        const finish = result => {
            if (controller.signal.aborted) return;
            setData(result);
            refreshTimer = setTimeout(() => {
                if (!controller.signal.aborted) setRefresh(value => value + 1);
            }, skylinePilotRefreshDelay(result, Date.now()));
        };

        fetch('/api/skyline-pilot', { signal })
            .then(async response => {
                if (!response.ok) return null;
                const ageMs = skylinePilotAgeMs(response.headers.get('age'));
                const body = await response.json();
                return readServerSkylinePilot(body, Date.now(), ageMs);
            })
            .then(finish)
            .catch(() => finish(null));

        return () => {
            controller.abort();
            clearTimeout(refreshTimer);
        };
    }, [refresh]);
    return data;
}
