/**
 * Pure helpers for the fictional stay and property demo (BookingPreview).
 * No weather and no network: sun comes from the building model on a clear day
 * (calculateBalconySunDay), and wind and traffic are exposure estimates from
 * each example's layout. The page labels them, and takes any forecast from
 * the shared WeatherContext (stayDateWeather), never from here.
 *
 * @module utils/bookingDemo
 */
import { calculateBalconySunDay } from './balconySunEngine.js';
import { cardSunWindows } from './sunWindowsCard.js';
import { formatDuration, formatHour } from './sunForecastState.js';
import { venueTimeAt, venueTimeParts } from './venueTime.js';
import { directionName } from './roomProfiles.js';
import { EVIDENCE, ROOM_TYPE_KIND, stayRoomTypesDisplay } from './stayRoomTypes.js';
import { BOOKING_DEMO_KINDS, BOOKING_DEMO_POINT } from '../data/bookingDemoListings.js';

export const BOOKING_DEMO_TIME_ZONE = 'Australia/Melbourne';
const MINUTE = 60_000;
const KIND_KEYS = new Set(BOOKING_DEMO_KINDS.map(kind => kind.key));

/** The demo tab a link asks for (`?kind=`); Hotels when missing or unknown. */
export function bookingDemoKind(search) {
  const kind = new URLSearchParams(search ?? '').get('kind');
  return KIND_KEYS.has(kind) ? kind : 'hotel';
}

/** Relative link to the demo on one tab, for the home doors and the page's own URL. */
export function bookingDemoHref(kind) {
  return `?bookingPreview=1&kind=${KIND_KEYS.has(kind) ? kind : 'hotel'}`;
}

// The hours a property comparison applies to both sites, venue-local.
export const TRADING_HOURS = Object.freeze([
  { key: 'breakfast', label: 'Breakfast', from: 7, to: 11 },
  { key: 'lunch', label: 'Lunch', from: 11, to: 15 },
  { key: 'afternoon', label: 'Afternoon', from: 14, to: 18 },
  { key: 'evening', label: 'Evening', from: 17, to: 21 },
]);
export const DEFAULT_TRADING_HOURS = 'lunch';

export function tradingHours(key) {
  return TRADING_HOURS.find(hours => hours.key === key) ?? TRADING_HOURS.find(hours => hours.key === DEFAULT_TRADING_HOURS);
}

/** "Lunch, 11am–3pm" */
export function tradingHoursLabel(hours) {
  return `${hours.label}, ${formatHour(hours.from)}–${formatHour(hours.to)}`;
}

// When a demo table is held, venue-local. Same shape as TRADING_HOURS.
export const TABLE_SITTINGS = Object.freeze([
  { key: 'brunch', label: 'Brunch', from: 9, to: 11 },
  { key: 'lunch', label: 'Lunch', from: 12, to: 14 },
  { key: 'afternoon', label: 'Afternoon', from: 15, to: 17 },
  { key: 'dinner', label: 'Dinner', from: 18, to: 20 },
]);

/** True once a sitting has started, so it can't be picked for that date any more. */
export function sittingStarted(date, sitting, now) {
  return tradingWindow(date, sitting).start <= +now;
}

/** The sitting to show: the one asked for, or the day's next one when it has started. Null when none is left. */
export function openSitting(date, key, now) {
  const open = TABLE_SITTINGS.filter(sitting => !sittingStarted(date, sitting, now));
  return open.find(sitting => sitting.key === key) ?? open[0] ?? null;
}

/** The trading hours on a venue-local date as epoch milliseconds. */
export function tradingWindow(date, hours, timeZone = BOOKING_DEMO_TIME_ZONE) {
  return { start: +venueTimeAt(date, hours.from, timeZone), end: +venueTimeAt(date, hours.to, timeZone) };
}

/**
 * One outdoor space's clear day, minute-rounded for SunWindowsGraph
 * (cardSunWindows). `space` is a listing or a property's seat area.
 */
export function demoSunDay(space, date, timeZone = BOOKING_DEMO_TIME_ZONE) {
  return cardSunWindows(calculateBalconySunDay({
    ...BOOKING_DEMO_POINT, date, timeZone,
    facing: space.facing ?? null,
    overhang: space.overhang,
    obstructions: space.obstructions,
  }));
}

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/**
 * Sun, shade and dark minutes inside a window. Dark is any time the sun is
 * down (before sunrise or after sunset); shade is daylight without direct
 * sun on the seats. `sun` is a demoSunDay result.
 */
export function sunDuringHours(sun, window) {
  const total = Math.max(0, (window.end - window.start) / MINUTE);
  if (!sun) return null;
  const windows = sun.windows
    .map(w => ({ start: Math.max(w.start, window.start), end: Math.min(w.end, window.end) }))
    .filter(w => w.end > w.start);
  const sunMinutes = windows.reduce((sum, w) => sum + (w.end - w.start) / MINUTE, 0);
  const rise = Number.isFinite(sun.sunrise) ? sun.sunrise : null;
  const set = Number.isFinite(sun.sunset) ? sun.sunset : null;
  const daylight = rise !== null && set !== null ? overlap(window.start, window.end, rise, set) / MINUTE : total;
  const darkMinutes = Math.max(0, total - daylight);
  return {
    windows, sunMinutes: Math.round(sunMinutes), darkMinutes: Math.round(darkMinutes),
    shadeMinutes: Math.max(0, Math.round(total - sunMinutes - darkMinutes)),
    totalMinutes: Math.round(total),
    darkFrom: set !== null && set > window.start && set < window.end ? set : null,
    darkUntil: rise !== null && rise > window.start && rise < window.end ? rise : null,
  };
}

/** "1:21pm" in the venue's time zone. */
export function demoClock(ms, timeZone = BOOKING_DEMO_TIME_ZONE) {
  const p = venueTimeParts(ms, timeZone);
  return formatHour(p.hour + p.minute / 60);
}

const range = (w, timeZone) => `${demoClock(w.start, timeZone)}–${demoClock(w.end, timeZone)}`;

/**
 * What the seats get during the hours: "Sun 1:21pm–3pm", "Shade all through
 * these hours", "Sun all through these hours", with "dark from 8:45pm" when
 * the sun sets inside them.
 */
export function sunDuringHoursSentence(summary, timeZone = BOOKING_DEMO_TIME_ZONE) {
  if (!summary) return 'Sun times unavailable';
  if (summary.darkMinutes >= summary.totalMinutes) return 'After dark all through these hours';
  const parts = [];
  if (summary.sunMinutes <= 0) parts.push(summary.darkMinutes ? 'Shade while it’s light' : 'Shade all through these hours');
  else if (summary.sunMinutes >= summary.totalMinutes) parts.push('Sun all through these hours');
  else parts.push(`Sun ${summary.windows.map(w => range(w, timeZone)).join(' and ')}`);
  if (summary.darkUntil !== null) parts.push(`dark until ${demoClock(summary.darkUntil, timeZone)}`);
  if (summary.darkFrom !== null) parts.push(`dark from ${demoClock(summary.darkFrom, timeZone)}`);
  return parts.join(' · ');
}

/** "1h 39m sun · 2h 21m shade", and the dark time when there is some. */
export function sunDuringHoursTotals(summary) {
  if (!summary) return '';
  const parts = [`${formatDuration(summary.sunMinutes)} sun`, `${formatDuration(summary.shadeMinutes)} shade`];
  if (summary.darkMinutes) parts.push(`${formatDuration(summary.darkMinutes)} after dark`);
  return parts.join(' · ');
}

/** A stay's clear day in one line: "Sun 5:58am–10:36am · 4h 38m". */
export function clearDaySunLine(sun, timeZone = BOOKING_DEMO_TIME_ZONE) {
  if (!sun) return 'Sun times unavailable';
  if (!sun.windows.length) return 'No direct sun on this date';
  const minutes = sun.windows.reduce((sum, w) => sum + (w.end - w.start) / MINUTE, 0);
  return `Sun ${sun.windows.map(w => range(w, timeZone)).join(' and ')} · ${formatDuration(minutes)}`;
}

const WIND_EXPOSURE = Object.freeze({
  exposed: { word: 'Exposed', icon: 'windsock' },
  partly: { word: 'Partly sheltered', icon: 'wind-sheltered' },
  sheltered: { word: 'Sheltered', icon: 'wind-sheltered' },
});

/** The words and icon for a seat area's illustrative wind exposure. */
export function windExposure(level) {
  return WIND_EXPOSURE[level] ?? null;
}

// Where the seats sit against the street. An estimate from the layout: it
// says nothing about noise, quiet or trade.
const TRAFFIC_EXPOSURE = Object.freeze({
  kerbside: { word: 'Beside the road', icon: 'people-watching' },
  footpath: { word: 'On the footpath', icon: 'people-watching' },
  setBack: { word: 'Set back from the street', icon: 'hidden' },
});

/** The words and icon for a seat area's illustrative traffic exposure. */
export function trafficExposure(level) {
  return TRAFFIC_EXPOSURE[level] ?? null;
}

const DAY = 86_400_000;
const confirmedOn = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: BOOKING_DEMO_TIME_ZONE });

/**
 * Who stands behind a stay's outdoor area, in the live product's words
 * (stayRoomTypes): a room type whose side and floors the hotel confirmed, a
 * building-side estimate nobody has tied to a room, or a short stay's space
 * the host hasn't confirmed. The sun on it is modelled in every case.
 */
export function demoOutdoorEvidence(listing, now = new Date()) {
  if (!listing || listing.kind === 'property' || listing.kind === 'table') return null;
  const { room } = listing;
  const at = days => new Date(+now + days * DAY).toISOString();
  const fact = room && { state: EVIDENCE.HOTEL_CONFIRMED, confirmedAt: at(-room.confirmedDaysAgo), expiresAt: at(365) };
  const entry = room
    ? { kind: ROOM_TYPE_KIND, name: room.name, orientation: listing.facing, outdoorSpace: 'balcony', facts: { room_facade: fact, floor_range: fact } }
    : { name: listing.outdoor, orientation: listing.facing, source: 'estimated-buildings' };
  const category = listing.kind === 'stay' ? 'short stay' : 'hotel';
  const shown = stayRoomTypesDisplay({ typeCategory: category, roomTypes: [entry] }, { now }).entries[0];
  const side = directionName(listing.facing).toLowerCase();
  if (shown.evidence !== EVIDENCE.MODELLED) return {
    level: 'confirmed', label: shown.evidenceLabel, date: confirmedOn.format(shown.evidenceDate), roomType: shown.title,
    note: `${shown.title} rooms are on the ${side} side. Sun is still modelled.`,
  };
  if (listing.kind === 'hotel') return {
    level: 'side', label: 'Building-side estimate', date: null, roomType: null,
    note: `Modelled for the ${side} side. The hotel hasn’t confirmed which rooms are on it.`,
  };
  return { level: 'modelled', label: shown.evidenceLabel, date: null, roomType: null, note: null };
}
