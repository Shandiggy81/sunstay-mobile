import { markerCoordinatePlan } from './mapMarkerLifecycle.js';

/**
 * Ask Sunny's "Show on map": the places from one Sunny recommendation that
 * match a live venue (by id) and that the map can pin, in Sunny's order, once
 * each. Filters and search play no part, so they can't hide a pick or add a
 * venue Sunny didn't name. An empty result means there is nothing to show.
 */
export function sunnyMapVenues(recommended, liveVenues) {
    if (!Array.isArray(recommended) || !Array.isArray(liveVenues)) return [];
    const byId = new Map();
    for (const venue of liveVenues) {
        if (venue?.id != null && !byId.has(String(venue.id))) byId.set(String(venue.id), venue);
    }
    const seen = new Set();
    const picks = [];
    for (const pick of recommended) {
        const id = pick?.id == null ? null : String(pick.id);
        if (id == null || seen.has(id)) continue;
        const venue = byId.get(id);
        // missingCoordinates: a Supabase row with no lat or lng, which the loader reads as 0.
        if (!venue || venue.missingCoordinates === true || !markerCoordinatePlan(venue).ok) continue;
        seen.add(id);
        picks.push(venue);
    }
    return picks;
}
