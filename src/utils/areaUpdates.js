/**
 * Right-now updates for one area of a venue: "Heaters on · Covered terrace",
 * with the time it was set and the time it ends. One tap starts an update for
 * the chosen length and it ends by itself, so an old "on" never lingers.
 *
 * An update is a live status, never an amenity. Owning outdoor heaters is a
 * listing fact (the partner tools' outdoor setup); "Heaters on" only ever
 * comes from one of these, with its area and end time.
 *
 * Device-only by default. See docs/agents/iphone-reliability.md for the
 * separately gated pilot. Sunshine has a shorter reconfirmation limit.
 */

export const AREA_KINDS = Object.freeze({
    inside: Object.freeze({ label: 'Inside' }),
    covered: Object.freeze({ label: 'Covered, outdoors' }),
    open: Object.freeze({ label: 'Open-air' }),
});

/** What each kind of area can report. Labels are what guests read. */
export const UPDATE_KINDS = Object.freeze({
    aircon: Object.freeze({ label: 'Air con on', icon: 'air-con', areas: Object.freeze(['inside']) }),
    fireplace: Object.freeze({ label: 'Fireplace lit', icon: 'fireplace', areas: Object.freeze(['inside']) }),
    heaters: Object.freeze({ label: 'Heaters on', icon: 'heater', areas: Object.freeze(['covered', 'open']) }),
    blinds: Object.freeze({ label: 'Café blinds down', icon: 'wind-sheltered', areas: Object.freeze(['covered']) }),
    umbrellas: Object.freeze({ label: 'Umbrellas up', icon: 'umbrella', areas: Object.freeze(['open']) }),
    firepit: Object.freeze({ label: 'Fire pit lit', icon: 'fireplace', areas: Object.freeze(['open']) }),
    sunshine: Object.freeze({ label: 'Sun on seating', icon: 'sun', areas: Object.freeze(['open', 'covered']), maxMinutes: 30 }),
    shelter: Object.freeze({ label: 'Sheltered seating available', icon: 'pergola', areas: Object.freeze(['open', 'covered']) }),
});

export const UPDATE_MINUTES = Object.freeze([30, 60, 120, 240]);
export const DEFAULT_UPDATE_MINUTES = 120;
const maxMinutes = kind => UPDATE_KINDS[kind]?.maxMinutes ?? Math.max(...UPDATE_MINUTES);
export const AREA_NAME_MAX = 40;
/** A clock up to a minute fast still counts as now, so a just-set update isn't dropped. */
const CLOCK_SLACK_MS = 60000;

/** Shown beside every update until publishing exists, so nobody mistakes this phone's preview for a venue report. */
export const AREA_UPDATE_SOURCE = 'Partner preview on this device';

const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const ms = value => (value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value));

/** "1 hour", "30 minutes", "2 hours". */
export function updateLengthLabel(minutes) {
    if (minutes < 60) return `${minutes} minutes`;
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** The update kinds an area of this kind can report, in catalogue order. */
export function updateKindsForArea(areaKind) {
    return Object.keys(UPDATE_KINDS).filter(kind => UPDATE_KINDS[kind].areas.includes(areaKind));
}

/** One stored update, cleaned, or null. The area's name is kept as it was when the update was set. */
export function sanitiseAreaUpdate(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.confirmed === false || raw.active === false) return null;
    const kind = Object.hasOwn(UPDATE_KINDS, raw.kind) ? raw.kind : null;
    const areaKind = Object.hasOwn(AREA_KINDS, raw.areaKind) ? raw.areaKind : null;
    const areaId = text(raw.areaId, 40);
    const area = text(raw.area, AREA_NAME_MAX);
    const updated = ms(raw.updatedAt);
    const expires = ms(raw.expiresAt);
    if (!kind || !areaKind || !areaId || !area || !Number.isFinite(updated) || !Number.isFinite(expires)
        || !Number.isFinite(+new Date(updated)) || !Number.isFinite(+new Date(expires))) return null;
    if (!UPDATE_KINDS[kind].areas.includes(areaKind) || expires <= updated || expires - updated > maxMinutes(kind) * 60000) return null;
    return { areaId, area, areaKind, kind, updatedAt: new Date(updated).toISOString(), expiresAt: new Date(expires).toISOString() };
}

/**
 * The updates still running at `now`, newest first: expired or future-dated
 * ones are dropped, and only the latest of an area's same update is kept.
 */
export function currentAreaUpdates(list, now = Date.now()) {
    const at = ms(now);
    if (!Array.isArray(list) || !Number.isFinite(at)) return [];
    const latest = new Map();
    for (const raw of list.slice(0, 50)) {
        const update = sanitiseAreaUpdate(raw);
        if (!update) continue;
        const updated = Date.parse(update.updatedAt);
        if (updated > at + CLOCK_SLACK_MS) continue;
        const key = `${update.areaId}\u0000${update.kind}`;
        if (!latest.has(key) || Date.parse(latest.get(key).updatedAt) < updated) latest.set(key, update);
    }
    // Resolve duplicates before expiry: a shorter reconfirmation supersedes the old report.
    return [...latest.values()].filter(update => Date.parse(update.expiresAt) > at)
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** The list with `kind` started now in `area` ({ id, name, kind }) for `minutes`, replacing that area's earlier one. */
export function startAreaUpdate(list, { area, kind, minutes = DEFAULT_UPDATE_MINUTES, now = Date.now() } = {}) {
    const at = ms(now);
    const length = UPDATE_MINUTES.includes(minutes) ? minutes : DEFAULT_UPDATE_MINUTES;
    const update = sanitiseAreaUpdate({ areaId: area?.id, area: area?.name, areaKind: area?.kind, kind,
        updatedAt: at, expiresAt: at + Math.min(length, maxMinutes(kind)) * 60000 });
    const rest = currentAreaUpdates(list, at);
    if (!update) return rest;
    return [update, ...rest.filter(entry => !(entry.areaId === update.areaId && entry.kind === update.kind))];
}

/** The list without `kind` in area `areaId`: the manager turned it off before it ended. */
export function stopAreaUpdate(list, { areaId, kind } = {}, now = Date.now()) {
    return currentAreaUpdates(list, now).filter(entry => !(entry.areaId === areaId && entry.kind === kind));
}

/**
 * The running updates after the manager changes their areas: an update keeps
 * going under its area's new name, and ends if its area was removed or is now
 * a kind that can't have it (café blinds on what is now open-air).
 */
export function fitUpdatesToAreas(list, areas, now = Date.now()) {
    const byId = new Map((Array.isArray(areas) ? areas : []).map(area => [String(area?.id ?? ''), area]));
    return currentAreaUpdates(list, now).flatMap(update => {
        const area = byId.get(update.areaId);
        const name = text(area?.name, AREA_NAME_MAX);
        if (!area || !name || !UPDATE_KINDS[update.kind].areas.includes(area.kind)) return [];
        return [{ ...update, area: name, areaKind: area.kind }];
    });
}

/** Milliseconds until the next running update ends, or null when none is running. */
export function nextAreaUpdateEnd(list, now = Date.now()) {
    const at = ms(now);
    const ends = currentAreaUpdates(list, at).map(entry => Date.parse(entry.expiresAt) - at);
    return ends.length ? Math.max(0, Math.min(...ends)) : null;
}

/** What the map pin and list rows read: outdoor heaters, or a fireplace or fire pit, running now. */
export function warmthFromUpdates(current) {
    const list = Array.isArray(current) ? current : [];
    return {
        heatersOn: list.some(entry => entry.kind === 'heaters'),
        fireplaceOn: list.some(entry => entry.kind === 'fireplace' || entry.kind === 'firepit'),
    };
}

const CLOCK_PARTS = new Map();
function clockFormat(timeZone) {
    if (!CLOCK_PARTS.has(timeZone)) {
        CLOCK_PARTS.set(timeZone, new Intl.DateTimeFormat('en-CA', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
    }
    return CLOCK_PARTS.get(timeZone);
}

/** "3:05pm", "10am": the app's own time style, built by hand so every browser shows the same text. */
export function clockTime(value, timeZone = 'Australia/Melbourne') {
    const at = ms(value);
    if (!Number.isFinite(at)) return null;
    const parts = clockFormat(timeZone).formatToParts(new Date(at));
    const hour = Number(parts.find(part => part.type === 'hour')?.value);
    const minute = parts.find(part => part.type === 'minute')?.value ?? '00';
    return `${hour % 12 || 12}${minute === '00' ? '' : `:${minute}`}${hour < 12 ? 'am' : 'pm'}`;
}

/** "Heaters on · Covered terrace": the line a guest reads. */
export function areaUpdateLine(update) {
    return `${UPDATE_KINDS[update.kind].label} · ${update.area}`;
}

/** "Updated 3:05pm · until 5:05pm". */
export function areaUpdateTimes(update, timeZone = 'Australia/Melbourne') {
    return `Updated ${clockTime(update.updatedAt, timeZone)} · until ${clockTime(update.expiresAt, timeZone)}`;
}
