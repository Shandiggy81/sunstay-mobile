import { UPDATE_KINDS, currentAreaUpdates, warmthFromUpdates } from './areaUpdates.js';

export const liveFilters = Object.entries(UPDATE_KINDS).map(([kind, { label, icon }]) => ({ id: 'live-' + kind, label, clay: icon }));
export const isLiveFilter = id => id.startsWith('live-');
export const matchesLiveFilters = (entry, ids) => ids.every(id => entry?.activeKinds?.includes(id.slice(5)));

/**
 * The pin's spoken name and the list row's note: every update, grouped by its
 * area so the name isn't repeated ("Umbrellas up, Heaters on · Courtyard").
 * Keep all areas, including two with the same kind.
 */
export function liveAreaNote(entry) {
    if (!entry?.areaUpdates?.length) return null;
    const source = entry.source === 'venue_staff' ? 'venue report' : 'preview';
    const areas = new Map();
    for (const { areaId, area, kind } of entry.areaUpdates) {
        if (!areas.has(areaId)) areas.set(areaId, { area, labels: [] });
        areas.get(areaId).labels.push(UPDATE_KINDS[kind].label);
    }
    return [...areas.values()].map(({ area, labels }) => `${labels.join(', ')} · ${area}`).join('; ') + ' · ' + source;
}

/**
 * Live warmth status comes from area updates only, with a separate source
 * for the device preview. A venue row's stored fireplaceOn /
 * heatersOn is not live (it was seed data and never changes), so it is
 * ignored: a stored "on" would contradict the owner turning it off.
 * `liveFeatures` is the venue's entry from the live venue-feature map.
 */
export function liveWarmth(liveFeatures) {
    const live = liveFeatures || {};
    return { fireplaceOn: live.fireplaceOn === true, heatersOn: live.heatersOn === true };
}

/** 'heater' when the owner has the fire lit or heaters on now, else null. */
export function venueFeaturePinState(_venue, liveFeatures) {
    const { fireplaceOn, heatersOn } = liveWarmth(liveFeatures);
    return fireplaceOn || heatersOn ? 'heater' : null;
}

/**
 * The saved preview as everything else reads it: per venue, only the area
 * updates still running at `now`, and the warmth flags they imply. Older
 * whole-venue switches (heaters, fireplace, sun) had no area or end time, so
 * they are dropped rather than shown as live.
 */
export function currentLiveFeatures(features, now = Date.now(), source = 'preview') {
    const out = {};
    for (const [venueId, saved] of Object.entries(features && typeof features === 'object' ? features : {})) {
        const areaUpdates = currentAreaUpdates(saved?.areaUpdates, now);
        if (areaUpdates.length) out[venueId] = {
            areaUpdates, activeKinds: [...new Set(areaUpdates.map(update => update.kind))],
            source, ...warmthFromUpdates(areaUpdates),
        };
    }
    return out;
}

/**
 * Device-local persistence for the partner preview. Live statuses go stale,
 * so a saved preview older than maxAgeMs is dropped.
 */
export const LIVE_PREVIEW_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export function restoreLivePreview(raw, now = Date.now(), maxAgeMs = LIVE_PREVIEW_MAX_AGE_MS) {
    try {
        const saved = typeof raw === 'string' ? JSON.parse(raw) : null;
        if (!saved || typeof saved !== 'object' || !Number.isFinite(saved.savedAt)) return {};
        if (now - saved.savedAt > maxAgeMs || saved.savedAt > now + 60000) return {};
        return saved.features && typeof saved.features === 'object' && !Array.isArray(saved.features) ? saved.features : {};
    } catch {
        return {};
    }
}
export function serialiseLivePreview(features, now = Date.now()) {
    return JSON.stringify({ savedAt: now, features: features || {} });
}
