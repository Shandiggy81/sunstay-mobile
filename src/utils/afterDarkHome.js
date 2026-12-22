import { dedupeEvents, distanceMetres, eventsTonight, showtimeWeather, tonightWindow } from './afterDarkEvents.js';
import { parseVenueDateTime, venueTimeParts } from './venueTime.js';
import { MAX_BOUNDS } from '../config/mapBounds.js';

const MELBOURNE = 'Australia/Melbourne';
export const AFTER_DARK_DEFAULT_ORIGIN = Object.freeze({ lat: -37.8183, lng: 144.9671 });
export const AFTER_DARK_MIN_CAMERA_ZOOM = 14;
export const AFTER_DARK_LOCATION_RADIUS_METRES = 150;

/**
 * How far tonight's list reaches. Nearby is the default; Wider Melbourne is
 * opt-in, and its 10 km is the events-tonight function's own cap
 * (MAX_RADIUS_KM), so it needs no backend change.
 */
export const AFTER_DARK_SCOPES = Object.freeze({
    nearby: Object.freeze({ radiusKm: 3, label: 'Nearby' }),
    wider: Object.freeze({ radiusKm: 10, label: 'Wider Melbourne' }),
});

/** A known scope key, or Nearby. */
export function afterDarkScope(choice) {
    return Object.hasOwn(AFTER_DARK_SCOPES, choice) ? choice : 'nearby';
}

const ORIGIN_PLACES = { default: 'Flinders St Station', map: 'the map centre', location: 'your location' };

/** Nearby keeps the origin's walk-times line; Wider Melbourne says how far it reaches: "Within 10 km of Flinders St Station". */
export function afterDarkOriginLine(origin, scope = 'nearby') {
    if (afterDarkScope(scope) === 'nearby') return origin?.label ?? '';
    return `Within ${AFTER_DARK_SCOPES.wider.radiusKm} km of ${ORIGIN_PLACES[origin?.kind] ?? ORIGIN_PLACES.default}`;
}

/** "12 min walk" up to half an hour on foot, then "4.2 km away"; null without a distance. */
export function afterDarkDistanceLabel(event) {
    if (Number.isFinite(event?.walkMinutes) && event.walkMinutes <= 30) return `${event.walkMinutes}\u00a0min walk`;
    if (Number.isFinite(event?.distanceMetres)) return `${(event.distanceMetres / 1000).toFixed(1)}\u00a0km away`;
    return null;
}

/** "Corner Hotel, Richmond": the suburb only when the source gave one the venue's name doesn't already say. */
export function afterDarkPlaceLine(event) {
    const venue = typeof event?.venueName === 'string' ? event.venueName.trim() : '';
    const suburb = typeof event?.suburb === 'string' ? event.suburb.trim() : '';
    if (!suburb || venue.toLowerCase().includes(suburb.toLowerCase())) return venue;
    return venue ? `${venue}, ${suburb}` : suburb;
}

const TICKET_SITES = [
    [/(^|\.)oneticket\.com\.au$/, 'One Ticket'],
    [/(^|\.)ticketmaster\.(?:com|com\.au|co\.nz)$/, 'Ticketmaster'],
    [/(^|\.)universe\.com$/, 'Universe'],
    [/(^|\.)frontgatetickets\.com$/, 'FrontGate Tickets'],
];

/** Who sells the tickets a link opens, for its accessible name: "Ticketmaster", or the site's own host name. */
export function ticketSiteName(url) {
    let host;
    try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
    return TICKET_SITES.find(([pattern]) => pattern.test(host))?.[1] ?? host.replace(/^www\./, '');
}

/**
 * The night's date in Melbourne: the evening that started today, or yesterday
 * before 5am, as "Tuesday 22 December". Empty for a bad time.
 */
export function afterDarkNightDate(now) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return '';
    const night = new Date(tonightWindow(now).to.getTime() - 24 * 60 * 60 * 1000);
    return new Intl.DateTimeFormat('en-AU', { timeZone: MELBOURNE, weekday: 'long', day: 'numeric', month: 'long' }).format(night);
}

export function resolveAfterDarkMode(choice, isNight) {
    return choice === 'sun' || choice === 'after-dark' ? choice : isNight ? 'after-dark' : 'sun';
}

function validOrigin(origin) {
    return typeof origin?.lat === 'number' && Number.isFinite(origin.lat) && Math.abs(origin.lat) <= 90
        && typeof origin?.lng === 'number' && Number.isFinite(origin.lng) && Math.abs(origin.lng) <= 180;
}

/** A citywide or unavailable camera uses Flinders St, never a pitched viewport's midpoint. */
export function afterDarkOrigin(camera = null, locatedPoint = null) {
    const [[minLng, minLat], [maxLng, maxLat]] = MAX_BOUNDS;
    if (!validOrigin(camera) || !Number.isFinite(camera.zoom) || camera.zoom < AFTER_DARK_MIN_CAMERA_ZOOM
        || camera.lat < minLat || camera.lat > maxLat || camera.lng < minLng || camera.lng > maxLng) {
        return { ...AFTER_DARK_DEFAULT_ORIGIN, kind: 'default', label: 'Walk times from Flinders St Station' };
    }
    const fromLocation = validOrigin(locatedPoint)
        && distanceMetres(camera, locatedPoint) <= AFTER_DARK_LOCATION_RADIUS_METRES;
    return { lat: camera.lat, lng: camera.lng, kind: fromLocation ? 'location' : 'map',
        label: fromLocation ? 'Walk times from your location' : 'Walk times from the map centre' };
}

/** A cached result or in-flight request is reused until the centre moves over 1km. */
export function shouldFetchAfterDark({ open, origin, previousOrigin = null, retry = false } = {}) {
    if (!open || !validOrigin(origin)) return false;
    return retry || !validOrigin(previousOrigin) || distanceMetres(previousOrigin, origin) > 1000;
}

/** Event and update timestamps always use Melbourne, never the device timezone. */
export function formatAfterDarkTime(value) {
    if (!(value instanceof Date) && (typeof value !== 'string' || !value.trim())) return '';
    const instant = value instanceof Date ? value : parseVenueDateTime(value, MELBOURNE);
    if (!instant || !Number.isFinite(instant.getTime())) return '';
    const { hour, minute } = venueTimeParts(instant, MELBOURNE);
    return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}${hour < 12 ? 'am' : 'pm'}`;
}

/** The evening's day comes from Melbourne, including when the device is overseas. */
export function afterDarkNightLabel(now) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return '';
    return `${new Intl.DateTimeFormat('en-AU', { timeZone: MELBOURNE, weekday: 'long' }).format(now)} night`;
}

/**
 * The city forecast, said once above tonight's list, for the hour of the earliest
 * show listed: "City forecast at 7pm: 15°, dry, light wind". Null with no shows,
 * or with no forecast for that hour (never a guess).
 * @returns {{ line: string, start: string, forecast: object } | null}
 */
export function eveningForecast(events, weather) {
    const first = (Array.isArray(events) ? events : [])
        .filter(event => Number.isFinite(new Date(event?.start).getTime()))
        .sort((a, b) => new Date(a.start) - new Date(b.start))[0];
    const forecast = first ? showtimeWeather(first, weather) : null;
    if (!forecast) return null;
    return { line: `City forecast at ${formatAfterDarkTime(first.start)}: ${forecastWords(forecast)}`, start: first.start, forecast };
}

/**
 * A show's own forecast, only where it adds to the evening line above the list:
 * a different rain or wind word, or 3° or more apart ("At 9pm: 13°, 60% chance
 * of rain, breezy"). Advice for an outdoor show ("bring a jacket") always shows.
 * Null when the show would repeat the evening line and has no advice.
 * @returns {{ line: string | null, advice: string | null } | null}
 */
export function showtimeNote(event, weather, evening) {
    const forecast = showtimeWeather(event, weather);
    if (!forecast) return null;
    const [, rain, wind] = forecast.line.split(' · ');
    const base = evening?.forecast;
    const [, baseRain, baseWind] = base ? base.line.split(' · ') : [];
    const differs = !base || rain !== baseRain || wind !== baseWind
        || Math.abs(Math.round(forecast.temp) - Math.round(base.temp)) >= 3;
    const line = differs ? `At ${formatAfterDarkTime(event.start)}: ${forecastWords(forecast)}` : null;
    return line || forecast.advice ? { line, advice: forecast.advice } : null;
}

/** "15° · dry · light wind" as words in a sentence: "15°, dry, light wind". */
function forecastWords(forecast) {
    return forecast.line.split(' · ').join(', ');
}

/** Tonight's list: one row per show (the same gig listed twice collapses), then the usual filters. */
export function tonightsEvents(events, options = {}) {
    return eventsTonight(dedupeEvents(events), options);
}

const dollars = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const dollarsAndCents = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "From $45" or "From $45.50". A $0 floor alone does not make a show free, so it gets no label. */
export function formatAfterDarkPrice(value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
    return `From ${(Number.isInteger(value) ? dollars : dollarsAndCents).format(value)}`;
}

/** "Free" only when the source says the show is free; otherwise the known starting price, or nothing. */
export function afterDarkPriceLabel(event) {
    return event?.isFree === true ? 'Free' : formatAfterDarkPrice(event?.priceFrom);
}

/** The 18+ badge already says it, so a trailing "(18+ Event)" is dropped from the shown title. */
export function afterDarkTitle(event) {
    const title = typeof event?.title === 'string' ? event.title : '';
    if (event?.adultsOnly !== true) return title;
    return title.replace(/\s*[([]\s*18\s*\+[^)\]]*[)\]]\s*$/, '').trim() || title;
}

const TITLE_ACRONYMS = new Set(['DJ', 'NYE', 'AFL', 'UK', 'USA', 'MC', 'RNB', 'EDM', 'VIP']);

/** Display-only: soften overwhelmingly uppercase feed titles without rewriting mixed-case branding. */
export function displayAfterDarkTitle(title) {
    if (typeof title !== 'string') return '';
    const letters = [...title].filter(letter => letter.toUpperCase() !== letter.toLowerCase());
    const uppercase = letters.filter(letter => letter === letter.toUpperCase()).length;
    if (!letters.length || uppercase / letters.length < 0.8) return title;
    return title.replace(/\s+~\s+/g, ', ').replace(/\p{L}[\p{L}\p{N}'’]*/gu, word => {
        const [base, suffix = ''] = word.split(/(?=['’])/u);
        if (TITLE_ACRONYMS.has(base.toUpperCase())) return base.toUpperCase() + suffix.toLowerCase();
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    });
}
