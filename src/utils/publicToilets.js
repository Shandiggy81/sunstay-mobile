import { finiteOrNull } from './finiteOrNull.js';

/**
 * Nearest accessible public toilet to a venue, from the National Public Toilet
 * Map (src/data/publicAccessibleToilets.json, built by
 * scripts/buildPublicToilets.mjs). Rows: [id, name, lat, lng, flags, hours, accessible].
 * The loader adds the final flag for the accessible-only extract. Unknown is null.
 * flags: 1 key/MLAK, 2 Changing Places, 4 baby change, 8 payment.
 */
export const PUBLIC_TOILET_MAX_METRES = 500;
export const PUBLIC_TOILET_CREDIT = 'Public toilet from the National Public Toilet Map, Australian Government (CC BY 3.0 AU)';

function metresBetween(lat1, lng1, lat2, lng2) {
    const toRad = d => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * @returns {null | { id: string, name: string, lat: number, lng: number, metres: number, keyRequired: boolean,
 *   changingPlaces: boolean, babyChange: boolean, paid: boolean, hours: string, url: string }}
 */
export function nearestPublicToilet(venue, rows, { maxMetres = PUBLIC_TOILET_MAX_METRES, accessibleOnly = false } = {}) {
    const lat = finiteOrNull(venue?.lat);
    const lng = finiteOrNull(venue?.lng);
    if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !Array.isArray(rows)) return null;
    // Cheap box first: 0.006° is about 500 m north–south at Melbourne's latitude.
    const pad = (maxMetres / 111000) * 1.2;
    let best = null;
    for (const row of rows) {
        if (!Array.isArray(row)) continue;
        const [id, name, tLat, tLng, flags, , accessible] = row;
        if (accessibleOnly && accessible !== true) continue;
        if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || typeof name !== 'string' || !name.trim()
            || !Number.isFinite(tLat) || !Number.isFinite(tLng) || Math.abs(tLat) > 90 || Math.abs(tLng) > 180
            || !Number.isInteger(flags) || flags < 0 || flags > 15) continue;
        if (Math.abs(tLat - lat) > pad || Math.abs(tLng - lng) > pad * 1.3) continue;
        const metres = metresBetween(lat, lng, tLat, tLng);
        if (metres <= maxMetres && (!best || metres < best.metres)) best = { row, metres };
    }
    if (!best) return null;
    const [id, name, tLat, tLng, flags, hours, accessible] = best.row;
    return {
        id: String(id), name: String(name), lat: tLat, lng: tLng, metres: Math.round(best.metres),
        accessible: typeof accessible === 'boolean' ? accessible : null,
        directions: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(tLat + ',' + tLng) + '&travelmode=walking',
        keyRequired: Boolean(flags & 1), changingPlaces: Boolean(flags & 2),
        babyChange: Boolean(flags & 4), paid: Boolean(flags & 8),
        hours: typeof hours === 'string' ? hours : '',
        url: `https://toiletmap.gov.au/facility/${encodeURIComponent(id)}`,
    };
}

export function nearestAccessibleToilet(venue, rows, options) {
    return nearestPublicToilet(venue, rows, { ...options, accessibleOnly: true });
}

const TOILET_KINDS = Object.freeze({ yes: 'Wheelchair-accessible public toilet', other: 'Public toilet' });

/** The card's heading: only a listing that says it is accessible is called accessible. */
export function publicToiletKind(toilet) {
    return toilet?.accessible === true ? TOILET_KINDS.yes : TOILET_KINDS.other;
}

/** "About 100 m away · MLAK key": walking-friendly rounding, in a straight line. The heading says what kind it is. */
export function publicToiletLine(toilet) {
    if (!toilet) return null;
    const m = toilet.metres < 50 ? Math.max(10, Math.round(toilet.metres / 10) * 10) : Math.round(toilet.metres / 50) * 50;
    const extras = [toilet.keyRequired && 'MLAK key', toilet.changingPlaces && 'Changing Places', toilet.paid && 'paid'].filter(Boolean);
    if (toilet.accessible == null) extras.push('wheelchair access unverified');
    if (toilet.accessible === false) extras.push('not wheelchair accessible');
    return `About ${m}\u00a0m away${extras.length ? ` · ${extras.join(' · ')}` : ''}`;
}

/** "Hours: 9am-5pm", "Open 24 hours", "Hours vary", or null. */
export function publicToiletHours(hours) {
    const text = typeof hours === 'string' ? hours.trim() : '';
    if (!text) return null;
    if (/^variable/i.test(text)) return 'Hours vary';
    if (/^24 ?hours$/i.test(text)) return 'Open 24 hours';
    return `Hours: ${text}`;
}
