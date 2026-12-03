/**
 * The stay card's sun compass: for each side of the building, whether the
 * modelled direct sun reaches it now, later today or not at all, plus where the
 * sun is in the sky. Same engine and inputs as the side cards, so the two agree.
 */
import SunCalc from 'suncalc';
import {
    calculateBalconySunDay, DEFAULT_TIME_ZONE, angularDifference, formatGuestTime, parseFacing, venueLocalDate,
} from './balconySunEngine.js';
import { formatSunDuration } from './formatSunDuration.js';
import { skyPillWord } from './skyNow.js';
import { laneAxis, sunLane } from './sunLane.js';
import { venueHour } from './venueTime.js';

const RAD = Math.PI / 180;
const normalise = degrees => ((degrees % 360) + 360) % 360;
const round = value => Math.round(value * 100) / 100 + 0; // + 0 turns -0 into 0

/** A point on the dial: bearing clockwise from north, y pointing down as in SVG. */
export function compassPointAt(bearing, radius) {
    return { x: round(radius * Math.sin(bearing * RAD)), y: round(-radius * Math.cos(bearing * RAD)) };
}

/** An arc centred on `bearing`, `spread` degrees either side. */
export function compassArcPath(bearing, spread, radius) {
    const from = compassPointAt(bearing - spread, radius), to = compassPointAt(bearing + spread, radius);
    return `M ${from.x} ${from.y} A ${radius} ${radius} 0 0 1 ${to.x} ${to.y}`;
}

const STATE_ORDER = { now: 0, later: 1, some: 1, done: 2, none: 3 };

/**
 * @param {{ rooms: object[], venue: object, date?: string|null, now?: Date, titleFor?: (room: object) => string|null,
 *   sky?: { blocksSun?: boolean }|null }} input
 *   `date` is a venue-local YYYY-MM-DD; when it is not today the compass has no "now".
 *   `sky` is the sky-now verdict (skyNow.js). While rain or cloud blocks the
 *   sun, the live sides' times are told as clear-sky sun, not "In sun".
 * @returns {null | { live: boolean, night: boolean, blocked: boolean, date: string, sun: {bearing:number, altitude:number}|null,
 *   lane: { axis: object, ticks: object[], now: {left:number}|null, nights: object[] }, nowLabel: string|null,
 *   spread: number, buildingRotation: number, sides: object[], ranked: object[] }}
 *   null when fewer than two sides can be modelled. Each side's `display` is
 *   the state to draw: a side in its clear-sky window under a blocked sky is
 *   drawn as 'some' (gets sun on a clear day), not gold for "sun now". Each side
 *   also carries its `windows` and its day `lane` (sunLane.js) on the shared axis.
 */
export function sunCompassView({ rooms, venue, date = null, now = new Date(), titleFor = null, sky = null } = {}) {
    const lat = Number(venue?.lat), lng = Number(venue?.lng);
    if (!Array.isArray(rooms) || venue?.lat == null || venue?.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const timeZone = venue?.timeZone ?? venue?.timezone ?? DEFAULT_TIME_ZONE;
    let today;
    try { today = venueLocalDate(now, timeZone); } catch { return null; }
    const day = date ?? today, live = day === today, at = new Date(now).getTime();
    const blocked = live && sky?.blocksSun === true;

    const sides = [];
    let sunrise = null, sunset = null;
    rooms.forEach((room, index) => {
        const bearing = parseFacing(room?.orientation);
        if (bearing === null) return;
        let daily;
        try {
            daily = calculateBalconySunDay({ lat, lng, facing: room.orientation, obstructions: room.obstructions ?? [],
                overhang: room.overhang ?? null, date: day, timeZone });
        } catch { return; }
        const current = live ? daily.windows.find(window => at >= window.start.getTime() && at < window.end.getTime()) : null;
        const next = live ? daily.windows.find(window => window.start.getTime() > at) : null;
        const state = daily.totalMinutes <= 0 ? 'none' : !live ? 'some' : current ? 'now' : next ? 'later' : 'done';
        const status = state === 'none' ? 'No direct sun'
            : state === 'now' ? `${blocked ? 'Clear-sky sun' : 'In sun'} until ${formatGuestTime(current.end, timeZone)}`
                : state === 'later' ? `${blocked ? 'Clear-sky sun' : 'Sun'} from ${formatGuestTime(next.start, timeZone)}`
                    : state === 'done' ? 'Sun has left this side' : 'Gets direct sun';
        const direction = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'][Math.round(bearing / 45) % 8];
        sides.push({
            id: room?.id ?? `side-${index}`, title: titleFor?.(room) || `${direction} side`, bearing, state, status,
            display: blocked && state === 'now' ? 'some' : state,
            totalMinutes: daily.totalMinutes, total: formatSunDuration(daily.totalMinutes),
            windows: daily.windows.map(({ start, end }) => ({ start, end })),
        });
        if (!sunrise && daily.sunrise && daily.sunset) ({ sunrise, sunset } = daily);
    });
    if (sides.length < 2) return null;

    // Every side shares one day lane, so their sun lines up hour by hour (sunLane.js).
    // Under a blocked sky the sun is pale: what each side gets on a clear day.
    const axis = laneAxis(sunrise ? venueHour(sunrise, timeZone) : null, sunset ? venueHour(sunset, timeZone) : null,
        live ? venueHour(at, timeZone) : null);
    for (const entry of sides) {
        entry.lane = sunLane({ windows: entry.windows, sunrise, sunset, now: live ? at : null, timeZone, pale: blocked, axis });
    }
    const shared = sunLane({ sunrise, sunset, now: live ? at : null, timeZone, axis });
    const word = blocked ? skyPillWord(sky) : null;

    let sun = null;
    if (live) {
        const position = SunCalc.getPosition(new Date(at), lat, lng);
        const altitude = position.altitude / RAD;
        if (altitude > 0) sun = { bearing: normalise(position.azimuth / RAD + 180), altitude };
    }
    // Arcs never overlap: half the tightest gap between two sides, less a breath.
    let tightest = 360;
    for (const a of sides) for (const b of sides) if (a !== b) tightest = Math.min(tightest, angularDifference(a.bearing, b.bearing));
    return {
        live, night: live && !sun, blocked, date: day, sun,
        // The day lane every side shares: its hours, time labels, and the Now pill
        // ("Now", or "Now · raining" / "rain likely" / "cloudy" while the sky hides the sun).
        lane: { axis: shared.axis, ticks: shared.ticks, now: shared.now, nights: shared.nights },
        nowLabel: live ? (word ? `Now · ${word}` : 'Now') : null,
        spread: Math.max(6, Math.min(36, tightest / 2 - 6)),
        buildingRotation: round(sides[0].bearing % 90),
        sides,
        ranked: [...sides].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.totalMinutes - a.totalMinutes),
    };
}

/**
 * How a side of the building sits to the wind, from the way it faces alone.
 * An estimate: it knows nothing about neighbours, height or balcony screens.
 *
 * @param {number} facing bearing the side faces, degrees from north
 * @param {number|null} windFrom bearing the wind blows from
 * @returns {null | { key: 'facing'|'side-on'|'sheltered', text: string }}
 */
export function sideWind(facing, windFrom) {
    if (!Number.isFinite(facing) || !Number.isFinite(windFrom)) return null;
    const gap = angularDifference(normalise(facing), normalise(windFrom));
    if (gap <= 50) return { key: 'facing', text: 'Faces the wind' };
    if (gap >= 130) return { key: 'sheltered', text: 'Sheltered side' };
    return { key: 'side-on', text: 'Side-on to the wind' };
}

const WIND_FROM = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const sideName = side => (/\bside$/i.test(side?.title ?? '') ? `the ${side.title.toLowerCase()}` : side?.title ?? '');
const listOf = names => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * The stay card's one wind line, in place of a wind word on every side:
 * "Wind from the south, 7 km/h in the open. Going by the way each side faces,
 * the north side is sheltered and the south side faces it." Side-on sides go
 * unnamed. An estimate, like sideWind: it knows the facing alone.
 *
 * @param {Array<{ title: string, bearing: number }>} sides sunCompassView().sides
 * @param {{ from?: number|null, kmh?: number|null }|null} wind the open-air wind now
 * @returns {string|null} null without a wind direction or sides
 */
export function sidesWindLine(sides, wind) {
    const from = Number(wind?.from);
    if (!Array.isArray(sides) || sides.length === 0 || wind?.from == null || !Number.isFinite(from)) return null;
    const kmh = Number(wind?.kmh);
    const head = `Wind from the ${WIND_FROM[Math.round(normalise(from) / 45) % 8]}`
        + `${wind?.kmh != null && Number.isFinite(kmh) ? `, ${Math.round(kmh)} km/h in the open` : ''}.`;
    const named = key => sides.filter(side => sideWind(side.bearing, from)?.key === key).map(sideName).filter(Boolean);
    const sheltered = named('sheltered');
    const facing = named('facing');
    const clauses = [
        sheltered.length ? `${listOf(sheltered)} ${sheltered.length > 1 ? 'are' : 'is'} sheltered` : null,
        facing.length ? `${listOf(facing)} ${facing.length > 1 ? 'face' : 'faces'} it` : null,
    ].filter(Boolean);
    if (!clauses.length) return `${head} Every side sits side-on to it.`;
    return `${head} Going by the way each side faces, ${clauses.join(' and ')}.`;
}
