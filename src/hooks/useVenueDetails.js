import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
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
    const sameLookup = enabled && result?.loader === loader && result.key === key;
    const match = sameLookup && result.attempt === attempt;
    return {
        data: sameLookup ? result.data : null,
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

const noSubscription = () => () => {};
const noProfiles = () => null;

export function useStayRooms(loader, venues, filters) {
    const intent = filters.some(filter => filter.startsWith('sun-'));
    const stays = filters.includes('all-stays');
    const ids = useMemo(() => {
        if (!loader || (!intent && !stays)) return null;
        const candidates = venues.filter(v => isStayVenue(v) || (intent && v.roomFacing));
        return candidates.length ? candidates.map(v => v.id) : null;
    }, [loader, venues, intent, stays]);
    const { data, ...state } = useLookup(loader, ids, 'loadRooms');
    const profiles = useSyncExternalStore(
        ids ? loader.subscribeRooms : noSubscription,
        ids ? loader.getRooms : noProfiles,
    );
    const rows = useMemo(() => !ids ? venues : venues.map(venue => {
        const id = String(venue.id);
        if (profiles.has(id)) return { ...venue, roomTypes: profiles.get(id) };
        if (!isStayVenue(venue) && !(intent && venue.roomFacing)) return venue;
        return { ...venue, roomStatus: state.loading ? 'loading' : 'unavailable' };
    }), [venues, ids, intent, profiles, state.loading]);
    const incomplete = Boolean(ids && (data || state.error) && ids.some(id => !profiles.has(String(id))));
    return { rows, incomplete, ...state };
}
