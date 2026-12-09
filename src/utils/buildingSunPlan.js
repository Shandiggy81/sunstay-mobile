import SunCalc from 'suncalc';
import {
    calculateBalconySunDay, formatGuestTime, formatGuestWindows, parseFacing,
} from './balconySunEngine.js';
import { formatSunDuration } from './formatSunDuration.js';
import { hotelRoomSunOptions, hotelSunLocation } from './hotelSunReport.js';
import { formatHour } from './sunForecastState.js';
import { venueHour, venueTimeAt, venueTimeParts } from './venueTime.js';

const degrees = radians => radians * 180 / Math.PI;
const clockwise = angle => ((angle % 360) + 360) % 360;
const directions = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

function position(at, lat, lng) {
    const sun = SunCalc.getPosition(at, lat, lng);
    return { bearing: clockwise(degrees(sun.azimuth) + 180), altitude: degrees(sun.altitude) };
}

const roundCoordinate = value => Math.round(value * 100) / 100 + 0; // + 0 turns -0 into 0

/** A point on the dial: bearing clockwise from north, y pointing down as in SVG. */
export function compassPointAt(bearing, radius) {
    const radians = bearing * (Math.PI / 180);
    return { x: roundCoordinate(radius * Math.sin(radians)), y: roundCoordinate(-radius * Math.cos(radians)) };
}

export function stayBuildingSunDay({ venue, rooms, date, display }) {
    const location = hotelSunLocation(venue);
    let sunrise = null, sunset = null;
    const sides = (rooms ?? []).map((room, index) => {
        const entry = display?.entries[index];
        const side = { id: entry?.id ?? index, name: entry?.title ?? 'Building side', level: entry?.level,
            bearing: parseFacing(room?.orientation), windows: [], totalMinutes: null };
        if (side.bearing == null || !Number.isFinite(location.lat) || !Number.isFinite(location.lng) || !date) return side;
        try {
            const daily = calculateBalconySunDay({ ...hotelRoomSunOptions(room, location), date });
            sunrise ??= daily.sunrise;
            sunset ??= daily.sunset;
            return { ...side, windows: daily.windows, totalMinutes: daily.totalMinutes };
        } catch {
            return side;
        }
    });
    return { ...location, date, sides, sunrise, sunset };
}

export function reportBuildingSunDay(venue, report, rows) {
    return {
        ...hotelSunLocation(venue), date: report.date, timeZone: report.timeZone,
        sunrise: report.sunrise, sunset: report.sunset,
        sides: rows.map((row, index) => {
            const room = report.rooms[index];
            return { id: row.id, name: row.name, level: room.display?.level, bearing: room.bearing,
                windows: room.windows, totalMinutes: row.totalMinutes };
        }),
    };
}

export function buildingSunTime(day, now, range = null) {
    if (!day?.date) return null;
    try {
        const local = venueTimeParts(now, day.timeZone);
        const live = local.date === day.date;
        const first = day.sunrise ? Math.ceil(venueHour(day.sunrise, day.timeZone)) : 0;
        const last = day.sunset ? Math.floor(venueHour(day.sunset, day.timeZone)) : 23;
        const start = live ? range?.start ?? Math.min(local.hour, first) : first;
        const end = live ? range?.end ?? Math.max(local.hour, last) : last;
        if (start > end) return null;
        return { live, nowHour: local.hour, minute: local.minute, start, end };
    } catch {
        return null;
    }
}

export function buildingSunAt(day, time, now, hour, { observed = false, clearSky = true } = {}) {
    const known = day.sides.filter(side => Number.isFinite(side.totalMinutes));
    if (!known.length || !time || !Number.isFinite(day.lat) || !Number.isFinite(day.lng)) return null;
    let at;
    try { at = observed ? now : venueTimeAt(day.date, hour, day.timeZone); }
    catch { at = null; }
    const sunPosition = at ? position(at, day.lat, day.lng) : null;
    const sun = sunPosition?.altitude > 0 ? sunPosition : null;
    const mostMinutes = Math.max(...known.map(side => side.totalMinutes));
    const sides = day.sides.map(side => {
        const calculated = Number.isFinite(side.totalMinutes);
        const current = at && side.windows.find(({ start, end }) => start <= at && at < end);
        const later = at && side.windows.find(({ start }) => at < start);
        const end = side.windows.at(-1)?.end;
        const lit = Boolean(current && sun);
        const status = !calculated ? 'Sun estimate unavailable' : side.totalMinutes === 0 ? 'Shade all day'
            : lit ? (clearSky ? 'Clear-sky sun at this time' : observed ? 'Sun now' : 'Sun at this time')
                : later ? `Sun from ${formatGuestTime(later.start, day.timeZone, day.timeZone)}`
                    : end && at ? `Sun ended ${formatGuestTime(end, day.timeZone, day.timeZone)}` : 'Time unavailable';
        return { ...side, lit, status, most: calculated && mostMinutes > 0 && side.totalMinutes === mostMinutes,
            duration: formatSunDuration(side.totalMinutes),
            window: calculated ? formatGuestWindows(side.windows, day.timeZone, day.timeZone) || 'No direct sun' : null,
            until: lit ? formatGuestTime(current.end, day.timeZone, day.timeZone) : null };
    });
    const litSides = sides.filter(side => side.lit);
    const labelTime = observed ? formatHour(time.nowHour + time.minute / 60) : formatHour(hour);
    const names = litSides.map(side => side.name.toLowerCase());
    const named = new Intl.ListFormat('en-AU').format(names);
    const title = !at ? 'Sun estimate unavailable at this time'
        : !sun ? 'The sun is down'
            : !litSides.length ? 'No direct sun on the modelled sides'
                : `${clearSky ? 'Clear-sky sun' : 'Sun'} on the ${named}`;
    let arc = null;
    if (day.sunrise && day.sunset) {
        const start = position(day.sunrise, day.lat, day.lng).bearing;
        const end = position(day.sunset, day.lat, day.lng).bearing;
        const mid = position(new Date((+day.sunrise + +day.sunset) / 2), day.lat, day.lng).bearing;
        const forward = clockwise(mid - start) <= clockwise(end - start);
        arc = { start, end, forward, long: (forward ? clockwise(end - start) : clockwise(start - end)) > 180 };
    }
    const bearings = known.map(side => side.bearing).filter(Number.isFinite);
    const rotation = bearings.length ? Math.min(...bearings) % 90 : 0;
    return {
        sides, sun, arc, rotation, title,
        when: observed ? 'Now' : labelTime, labelTime,
        sentence: litSides.map(side => `${side.name} until ${side.until}.`).join(' '),
        label: `Building from above at ${labelTime}${sun ? `, sun to the ${directions[Math.round(sun.bearing / 45) % 8]}` : ''}. ${title}.`,
    };
}
