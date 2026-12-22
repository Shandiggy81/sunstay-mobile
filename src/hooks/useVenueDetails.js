import { useEffect, useMemo, useState } from 'react';
import { isStayVenue } from '../utils/propertyTypes.js';

// A selection is a snapshot (map, chat, search, history or partner preview).
// Match both the id and catalogue generation before showing an async result.
function useLookup(loader, key, method) {
    const [result, setResult] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const enabled = Boolean(loader && key != null);
    useEffect(() => {
        if (!enabled) {
            setResult(null);
            return;
        }
        let current = true;
        const finish = (data, error) => {
            if (current) setResult({ loader, key, attempt, data, error });
        };
        loader[method](key).then(data => finish(data, null), error => finish(null, error));
        return () => { current = false; };
    }, [loader, enabled, key, method, attempt]);
    const match = enabled && result?.loader === loader && result.key === key && result.attempt === attempt;
    return {
        data: match ? result.data : null,
        loading: Boolean(enabled && !match),
        error: match ? result.error : null,
        retry: () => setAttempt(n => n + 1),
    };
}

export function useVenueDetails(loader, brief) {
    const { data, ...state } = useLookup(loader, brief?.id, 'loadDetails');
    const venue = useMemo(() => {
        if (!data) return brief;
        const merged = { ...brief, ...data };
        // A partner's unsaved weekly schedule is an object. The catalogue
        // carries text hours only; never overwrite the local preview with it.
        if (brief.hours && typeof brief.hours === 'object') merged.hours = brief.hours;
        return merged;
    }, [brief, data]);
    return { venue, ...state };
}

export function useStayRooms(loader, venues, filters) {
    const intent = filters.some(filter => filter.startsWith('sun-'));
    const stays = filters.includes('all-stays');
    const ids = useMemo(() => {
        if (!loader || (!intent && !stays)) return null;
        const candidates = venues.filter(v => isStayVenue(v) || (intent && v.roomFacing));
        return candidates.length ? candidates.map(v => v.id) : null;
    }, [loader, venues, intent, stays]);
    const { data, ...state } = useLookup(loader, ids, 'loadRooms');
    const rows = useMemo(() => !data ? venues : venues.map(venue => {
        const id = String(venue.id);
        return data.has(id) ? { ...venue, roomTypes: data.get(id) } : venue;
    }), [venues, data]);
    return { rows, ...state };
}
