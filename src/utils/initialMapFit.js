import { markerCoordinatePlan } from './mapMarkerLifecycle.js';

/**
 * What the map's one-time first fit frames once it has loaded.
 *
 * Ask Sunny's "Show on map" can be tapped before the lazy map exists or has
 * loaded, when its own fitVenues call can't land or is overtaken. If Sunny's
 * picks are still showing then (focusVenues), the first fit frames them: any
 * number, on their own coordinates. Otherwise it is the usual fit: venues inside
 * maxBounds (or all), and nothing until there are more than two venues.
 *
 * @returns {{ kind: 'focus' | 'all', venues: object[] } | null}
 */
export function initialFitTarget({ venues, focusVenues = null, maxBounds }) {
    const focus = Array.isArray(focusVenues)
        ? focusVenues.filter((venue) => venue && venue.missingCoordinates !== true && markerCoordinatePlan(venue).ok)
        : [];
    if (focus.length) return { kind: 'focus', venues: focus };
    if (!Array.isArray(venues) || venues.length <= 2) return null;
    const [[minLng, minLat], [maxLng, maxLat]] = maxBounds;
    const inside = venues.filter((venue) => {
        const lng = Number(venue.lng);
        const lat = Number(venue.lat);
        return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
    });
    return { kind: 'all', venues: inside.length ? inside : venues };
}

/** fitBounds options: Sunny's picks frame as fitVenues does; the usual first fit is unchanged. */
export function initialFitOptions(kind) {
    return kind === 'focus'
        ? { padding: 50, duration: 800, maxZoom: 16, essential: false }
        : { padding: { top: 100, bottom: 200, left: 50, right: 50 }, duration: 2000, essential: false };
}
