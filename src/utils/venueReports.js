import { sanitiseAreaUpdate, updateKindsForArea, UPDATE_MINUTES } from './areaUpdates.js';

// Never pass localStorage or listing columns through this boundary. The RPC
// returns a complete replacement snapshot, including an empty set after "off".
export function reportSnapshot(rows, now = Date.now()) {
    const features = Object.create(null);
    for (const row of Array.isArray(rows) ? rows : []) {
        if (row?.source !== 'venue_staff' || row.confirmed !== true || typeof row.venueId !== 'string' || !row.venueId) continue;
        const update = sanitiseAreaUpdate(row);
        if (!update || Date.parse(update.updatedAt) > now + 60000 || Date.parse(update.expiresAt) <= now) continue;
        (features[row.venueId] ??= { areaUpdates: [] }).areaUpdates.push(update);
    }
    return features;
}

export async function readReports(client, signal) {
    const { data, error } = await client.rpc('guest_area_reports').abortSignal(signal);
    if (error || !Array.isArray(data)) throw new Error('Reports unavailable');
    return reportSnapshot(data);
}

export async function managedAreas(client, venueId) {
    const { data, error } = await client.rpc('managed_report_areas', { p_venue: String(venueId) });
    if (error || !Array.isArray(data)) return [];
    return data.filter(area => area?.id && area.name && Array.isArray(area.kinds))
        .map(area => ({ ...area, kinds: updateKindsForArea(area.kind).filter(k => area.kinds.includes(k)) }))
        .filter(area => area.kinds.length);
}

export async function publishReport(client, venueId, area, kind, minutes) {
    if (!area?.kinds?.includes(kind) || !updateKindsForArea(area.kind).includes(kind)
        || (minutes !== 0 && !UPDATE_MINUTES.includes(minutes))) throw new Error('Invalid area update');
    // No UID, client timestamps, source, free text or capability flags on the wire.
    const { error } = await client.rpc('set_area_report', {
        p_venue: String(venueId), p_area: area.id, p_kind: kind,
        p_minutes: kind === 'sunshine' ? Math.min(30, minutes) : minutes,
        p_request: crypto.randomUUID(),
    });
    if (error) throw new Error('Could not save the report');
}
