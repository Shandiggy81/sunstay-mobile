import { fetchAllRows } from '../utils/fetchAllRows.js';
import { normalizeVenueRow } from '../hooks/interpretVenueResponse.js';
import { VENUE_REFRESH_TIMEOUT_MS } from '../utils/venueRefreshRequest.js';

// Postcodes come from address, pin previews use both photo columns, and
// outdoorChip / deriveVenueFacing need only the first side, not its profile.
export const VENUE_BRIEF = [
    'id', 'venueName', 'address', 'suburb', 'lat', 'lng', 'emoji', 'vibe',
    'typeCategory', 'typeLabel', 'tags', 'heating', 'hasBalcony', 'hasFireplace',
    'hasCozy', 'shielding', 'sunshineNow', 'obstacle_height', 'obstacle_distance',
    'image', 'image_url', 'roomFacing:roomTypes->0->>orientation',
].join(',');

const DETAILS = [
    'id', 'venue_description', 'official_website_url', 'contact_phone', 'price',
    'capacity', 'notes', 'proTip', 'companyName', 'balconyData', 'sunIntelligence',
    'opening_hours', 'hours', 'hoursVerifiedAt', 'hoursSourceUrl',
    'happyHour', 'happyHourVerifiedAt', 'happyHourSourceUrl',
    'data_source', 'source_ref', 'outdoor_seats',
    'access_step_free_entry', 'access_entry_steps', 'access_lift', 'access_lift_floors',
    'access_stairs_only_areas', 'access_accessible_toilet', 'access_accessible_toilet_floor',
    'access_toilet_level', 'access_toilet_distance_m', 'access_source', 'access_verified_at',
].join(',');

// Return errors and empty responses unchanged: useVenues owns retries and fallback.
export function fetchVenuesBrief(client, signal) {
    return fetchAllRows((from, to) => client.from('venues').select(VENUE_BRIEF)
        .order('id', { ascending: true }).range(from, to).abortSignal(signal));
}

// One instance per successful live catalogue. Both settled and in-flight
// reads are shared by cards, deep-linked reports and the Stays comparison.
export function createVenueLoader(client) {
    const details = new Map();
    const pendingRooms = new Map();
    const listeners = new Set();
    let profiles = new Map();

    // Publish once per reply, not once per hotel. A late batch must not
    // overwrite or evict a profile recovered by an individual card.
    function publish(rows, fromCard = false) {
        const updates = rows.filter(row => fromCard || !profiles.has(String(row.id)));
        if (!updates.length) return;
        profiles = new Map(profiles);
        for (const row of updates) profiles.set(String(row.id), row.roomTypes);
        for (const notify of listeners) notify();
    }

    function subscribeRooms(notify) {
        listeners.add(notify);
        return () => listeners.delete(notify);
    }

    async function read(query) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), VENUE_REFRESH_TIMEOUT_MS);
        try {
            const { data, error } = await query.abortSignal(controller.signal);
            if (error) throw error;
            return data;
        } finally {
            clearTimeout(timer);
        }
    }

    async function fetchDetails(key) {
        // Don't queue a user tap behind the background ranking batch.
        const cachedRooms = profiles.has(key);
        const query = client.from('venues').select(cachedRooms ? DETAILS : DETAILS + ',roomTypes')
            .eq('id', key).maybeSingle();
        const row = await read(query);
        if (row?.id == null || String(row.id) !== key) throw new Error('Venue not found');
        const normalized = normalizeVenueRow(row);
        if (!cachedRooms) publish([normalized], true);
        return { ...row, roomTypes: profiles.get(key), happyHour: normalized.happyHour };
    }

    function loadDetails(id) {
        const key = String(id);
        if (!details.has(key)) {
            const request = fetchDetails(key).catch(error => {
                details.delete(key);
                throw error;
            });
            details.set(key, request);
        }
        return details.get(key);
    }

    async function loadRooms(ids) {
        const keys = [...new Set(ids.map(String))];
        const missing = keys.filter(key => !profiles.has(key) && !pendingRooms.has(key) && !details.has(key));
        // Bound URL length and avoid a request per hotel. No access or hours
        // data is needed to rank or filter stays.
        for (let i = 0; i < missing.length; i += 100) {
            const batch = missing.slice(i, i + 100);
            const result = read(client.from('venues').select('id,roomTypes').in('id', batch))
                .then(rows => publish(rows.filter(row => batch.includes(String(row.id))).map(normalizeVenueRow)))
                .finally(() => {
                    for (const key of batch) pendingRooms.delete(key);
                });
            for (const key of batch) pendingRooms.set(key, result);
        }
        // A missing row or failed page must not discard other hotels' estimates.
        // A fulfilled empty profile still belongs in the map; only failures retry.
        const pending = keys.filter(key => !profiles.has(key))
            .map(key => pendingRooms.get(key) ?? details.get(key));
        await Promise.allSettled(new Set(pending));
        return new Map(keys.filter(key => profiles.has(key)).map(key => [key, profiles.get(key)]));
    }

    return { loadDetails, loadRooms, subscribeRooms, getRooms: () => profiles };
}
