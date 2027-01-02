import { keyAmenities } from './venueAmenities.js';
import { venueConditionChips } from './venueConditionChips.js';
import { venueSubtitle } from './venueSubtitle.js';
import { venueSunCondition } from './sunCondition.js';
import { outdoorSunDay } from './sunMoments.js';
import { roundedSunDay } from './sunWindowsCard.js';
import { isCafeVenue } from './cafeCardTiles.js';
import { resolveSunFraction } from './microclimate.js';
import { DEFAULT_TIME_ZONE, venueLocalDate } from './balconySunEngine.js';

/**
 * The preview's sun line: the same words and time as the venue card it opens
 * ("In the sun until 8:40pm"), from the same sun windows. The open-sky forecast
 * alone gives sunset, but buildings or a very low sun end the direct sun sooner.
 *
 * `loading`: the building horizon is still on its way, so the line gives the
 * state without a time rather than one that may change.
 *
 * @param {{ venue: object, forecast: object|null, horizon?: number[]|null, loading?: boolean,
 *   microclimate?: object|null, selectedMinutes?: number|null, now?: Date }} input
 * @returns {{ key: 'sun', icon: string, text: string, tone: 'sun'|'muted' }|null} null without a forecast
 */
export function previewSun({ venue, forecast, horizon = null, loading = false, microclimate = null, selectedMinutes = null, now = new Date() }) {
    if (!forecast) return null;
    const timeZone = venue?.timeZone ?? venue?.timezone ?? DEFAULT_TIME_ZONE;
    let sunDay = null;
    try {
        const date = venueLocalDate(now, timeZone);
        const skyline = microclimate?.skylinePilot?.date === date ? microclimate.skylinePilot : null;
        if (skyline) sunDay = skyline.daily;
        else if (horizon) {
            const day = outdoorSunDay({ lat: Number(venue.lat), lng: Number(venue.lng), horizon, date, timeZone });
            sunDay = day && isCafeVenue(venue) ? roundedSunDay(day) : day;
        }
    } catch { /* bad position or time zone: the open sky, like the card */ }
    const condition = venueSunCondition({
        forecast, sunDay, selectedMinutes, timeZone, now,
        curve: microclimate?.sun_hour_fraction ?? null,
        sunFraction: resolveSunFraction(microclimate, null),
    });
    if (!condition.icon) return null;
    return {
        key: 'sun', icon: condition.icon, tone: condition.state === 'sun' ? 'sun' : 'muted',
        text: loading && !sunDay ? condition.short : condition.text,
    };
}

/**
 * A venue's photo, only when it's a file on our own site. Showing one from someone else's site borrows it without
 * asking, and tells that site who is looking: the privacy page says we don't. The security headers block them too.
 */
function ownPhoto(venue) {
    const photo = typeof venue?.image_url === 'string' ? venue.image_url.trim() : '';
    return /^\/(?![/\\])/.test(photo) ? photo : null;
}

/**
 * Compact pin content; the amenity order is shared with the list. `sun` is
 * previewSun(); left out (stays, whose sun differs by side), the sun is the open-sky chip.
 */
export function mapVenuePreview(venue, forecast, sun) {
    return {
        name: String(venue?.venueName || venue?.name || 'Venue'),
        imageUrl: ownPhoto(venue),
        subtitle: venueSubtitle(venue),
        sun: sun !== undefined ? sun : venueConditionChips({ venue, forecast }).find(chip => chip.key === 'sun') ?? null,
        amenities: keyAmenities(venue).slice(0, 3),
    };
}

/** A deliberate downward swipe dismisses; taps, upward and short slow drags do not. */
export function dismissPreviewSwipe({ offsetY = 0, velocityY = 0 } = {}) {
    return Number.isFinite(offsetY) && (offsetY >= 60 || (offsetY >= 12 && velocityY >= 600));
}

/** Detect a canvas drag without intercepting or changing Mapbox's pointer handling. */
export function isPreviewMapDrag(start, current) {
    if (!start || !current || start.pointerId !== current.pointerId) return false;
    if (![start.x, start.y, current.x, current.y].every(Number.isFinite)) return false;
    return Math.hypot(current.x - start.x, current.y - start.y) >= 8;
}
