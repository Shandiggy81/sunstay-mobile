import { useEffect, useState } from 'react';
import { readServerSkylinePilot, SKYLINE_PILOT_REFRESH_MS } from '../utils/skylinePilot.js';

export function useServerSkylinePilot(nowMs) {
    const [data, setData] = useState(null);
    const refresh = Math.floor(nowMs / SKYLINE_PILOT_REFRESH_MS);
    useEffect(() => {
        if (import.meta.env.VITE_SKYLINE_PILOT !== '1') return undefined;
        const controller = new AbortController();
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
        fetch('/api/skyline-pilot', { signal })
            .then(response => response.ok ? response.json() : null)
            .then(body => {
                if (!controller.signal.aborted) setData(readServerSkylinePilot(body));
            })
            .catch(() => {
                if (!controller.signal.aborted) setData(null);
            });
        return () => controller.abort();
    }, [refresh]);
    return data;
}
