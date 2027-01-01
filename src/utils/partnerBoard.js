import { buildingSunView, stayBuildingSunDay } from './buildingSunPlan.js';
import { finiteOrNull } from './finiteOrNull.js';
import { staySides, sunWindowsText } from './partnerStay.js';
import { stayAnswer } from './stayAnswer.js';
import { stayRoomTypesDisplay } from './stayRoomTypes.js';
import { sunLane } from './sunLane.js';
import { venueTimeParts } from './venueTime.js';
import { bestGlance } from './venueGlance.js';
import { goodTimes, windTodayChart } from './windToday.js';
import { sunCondition } from './sunCondition.js';

/**
 * The manager's Today board: the day's answer, three facts and the best time
 * to seat people outside, for a venue or a stay. Pure. Everything is read off
 * the guest card's own day (partnerSun.js partnerDayModel) for now, never the
 * hour picked on a slider, so the board and the card say the same.
 */

const DAY_MINUTES = 1440;
const MINUTE = 60_000;
const capitalise = text => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const SIDE = / side$/;
// The guest card rounds a window's ends to the nearest minute, so the lanes' words do too.
const toMinute = instant => Math.round(instant / MINUTE) * MINUTE;

/**
 * What's left of today's service as goodTimes() takes opening hours, so the
 * board never suggests seating people while the venue is shut. Null when the
 * service isn't today or the hours aren't known.
 */
export function serviceVisitHours(service, now, timeZone) {
    if (!service || (service.status !== 'open' && service.status !== 'today')) return null;
    const local = venueTimeParts(now, timeZone);
    const minuteNow = local.hour * 60 + local.minute;
    const minutesOf = instant => {
        const at = venueTimeParts(instant, timeZone);
        return at.date === local.date ? at.hour * 60 + at.minute : DAY_MINUTES;
    };
    const start = service.status === 'open' ? minuteNow : minutesOf(service.start);
    return { minuteNow, windows: [{ start, end: minutesOf(service.end) }] };
}

/** The guest card's best time outside, kept to these hours when they're known. Null after dark or with nothing to judge by. */
export function partnerBestTime({ day, visitHours = null }) {
    if (!day?.model || !day.wind) return null;
    const { model } = day;
    const now = sunCondition({ ...model, selectedHour: model.nowHour, raining: day.sky?.rain === 'raining' },
        { windows: day.daily?.windows ?? null, timeZone: day.timeZone });
    if (now?.state === 'dark') return null;
    return bestGlance(goodTimes(model, windTodayChart(model, day.wind), visitHours), { closingUnknown: Boolean(visitHours?.unknownClose) });
}

/**
 * The seating strip. A wind tip goes in it, since gusts are what staff act on.
 * @returns {null | { tone: 'sun'|'none', label: string, value: string, note: string|null, gusts: boolean }}
 */
export function seatingStrip({ space, best, service = null, tip = null, now }) {
    if (!space?.label || space.communal || space.room || !best) return null;
    if (service && service.status !== 'open' && service.status !== 'today') return null;
    const gusts = best.tone === 'sun' && tip?.key === 'wind';
    const soon = gusts && Date.parse(tip.time) - new Date(now).getTime() < MINUTE;
    return { tone: best.tone, label: 'Best time to seat people outside', value: best.value, gusts,
        note: gusts ? `${soon ? 'Gusty at times' : `Gusty from ${tip.timeLabel}`}. Check umbrellas and loose furniture.` : best.note };
}

const fact = (key, icon, label, value) => (value == null ? null : { key, icon, label, value });
const withUnit = (value, unit) => (finiteOrNull(value) == null ? null : `${Math.round(value)}${unit}`);

const rainFact = day => fact('rain', 'rain', 'Chance of rain', withUnit(day?.rainChance, '%'));
const windFacts = (day, { gusts = false, later = false } = {}) => {
    const gust = gusts ? withUnit(day?.wind?.now?.gustKmh, ' km/h') : null;
    const when = later ? ' now' : '';
    return [fact('feels', 'thermometer', `Feels like${when}`, withUnit(day?.feelsLike, '°')),
        gust ? fact('gusts', 'windsock', `Gusts${when}`, gust) : fact('wind', 'windsock', `Wind${when}`, withUnit(day?.wind?.now?.kmh, ' km/h'))];
};

/** Three facts for a venue: its outdoor space's sun (or the chance of rain), feels like, and gusts. None on a day it's shut. */
export function venueFacts({ sunLine = null, day, service = null }) {
    if (service && service.status !== 'open' && service.status !== 'today') return [];
    const sun = sunLine ? fact('sun', sunLine.icon, sunLine.label, sunLine.value.replace(/^Sun until /, 'Sun to ')) : rainFact(day);
    return [sun, ...windFacts(day, { gusts: true, later: service?.status === 'today' })].filter(Boolean);
}

/** "Until 7:34pm", "Ended 1:48pm", "From 2pm", "Shade all day". */
function sideStatus(side) {
    if (side.lit) return `Until ${side.until}`;
    return capitalise(side.status.replace(/^Sun (ended|from) /, '$1 '));
}

/**
 * A stay's Today: which sides have the sun now and until when, in the guest
 * card's words, three facts, and each side's sun through today.
 * @param {object} input
 * @param {object} input.venue the listing, not the draft room types
 * @param {'rooms'|'home'} input.lead
 * @param {string} input.date today in the stay's time zone
 * @param {Date} input.now
 * @param {ReturnType<import('./partnerSun.js').partnerDayModel>} input.day today, for now
 */
export function partnerStayBoard({ venue, lead, date, now, day = null }) {
    const modelled = staySides(venue);
    const building = modelled.length ? stayBuildingSunDay({ venue, rooms: venue.roomTypes, date, display: stayRoomTypesDisplay(venue) }) : null;
    const forecast = day?.live ? day.forecast : null;
    const plan = building ? buildingSunView({ day: building, now, range: day?.model?.range ?? null, forecast, sky: day?.sky ?? null }) : null;
    const answer = stayAnswer({ day: building, plan, now, forecast, sky: day?.sky ?? null });
    const views = new Map((plan?.view?.sides ?? []).map(side => [side.id, side]));
    // In cloud or rain the lanes are hatched: the sun a clear sky would give, never a promise for today.
    const { sunrise, sunset, timeZone } = building ?? {};
    const sides = (building?.sides ?? []).flatMap(side => {
        const view = views.get(side.id);
        if (!view || !Number.isFinite(side.totalMinutes)) return [];
        return [{ id: side.id, name: side.name.replace(SIDE, ''), bearing: side.bearing, status: sideStatus(view),
            lane: sunLane({ windows: side.windows, sunrise, sunset, timeZone, pale: plan.pale }),
            windowsText: side.totalMinutes > 0 ? sunWindowsText(side.windows.map(({ start, end }) => ({ start: toMinute(start), end: toMinute(end) })), timeZone) : 'No direct sun' }];
    }).sort((a, b) => a.bearing - b.bearing);
    const most = (plan?.view?.sides ?? []).find(side => side.most);
    const rooms = lead === 'rooms' ? /^Sun on the (.+) sides?$/.exec(answer?.headline ?? '') : null;
    return {
        plan,
        title: rooms ? `${capitalise(rooms[1])} rooms have the sun` : answer?.headline ?? null,
        detail: answer?.line ?? (lead === 'rooms' ? 'No sides of your building are modelled yet, so there’s no room sun to show.' : null),
        facts: [most ? fact('side', 'sun', 'Sunniest side', most.name.replace(SIDE, '')) : rainFact(day), ...windFacts(day)].filter(Boolean),
        sides,
    };
}
