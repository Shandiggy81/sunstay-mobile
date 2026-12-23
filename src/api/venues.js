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
    const rooms = new Map();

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
        // Only omit roomTypes if a concurrent room lookup actually succeeded.
        // Otherwise the single-card request can recover the missing profile.
        let cachedRooms = rooms.get(key);
        let roomTypes;
        if (cachedRooms) {
            try { roomTypes = await cachedRooms; }
            catch { cachedRooms = null; }
        }
        const query = client.from('venues').select(cachedRooms ? DETAILS : DETAILS + ',roomTypes')
            .eq('id', key).maybeSingle();
        const row = await read(query);
        if (row?.id == null || String(row.id) !== key) throw new Error('Venue not found');
        const normalized = normalizeVenueRow(row);
        if (!cachedRooms) {
            roomTypes = normalized.roomTypes;
            rooms.set(key, Promise.resolve(roomTypes));
        }
        return { ...row, roomTypes, happyHour: normalized.happyHour };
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
        const missing = keys.filter(key => !rooms.has(key) && !details.has(key));
        // Bound URL length and avoid a request per hotel. No access or hours
        // data is needed to rank or filter stays.
        for (let i = 0; i < missing.length; i += 100) {
            const batch = missing.slice(i, i + 100);
            const result = read(client.from('venues').select('id,roomTypes').in('id', batch))
                .then(rows => new Map(rows.map(row => [String(row.id), row])));
            for (const key of batch) {
                rooms.set(key, result.then(rows => {
                    if (!rows.has(key)) throw new Error('Venue not found');
                    return normalizeVenueRow(rows.get(key)).roomTypes;
                }).catch(error => {
                    rooms.delete(key);
                    throw error;
                }));
            }
        }
        // A missing row or failed page must not discard other hotels' estimates.
        // A fulfilled empty profile still belongs in the map; only failures retry.
        const results = await Promise.allSettled(keys.map(async key => [
            key, rooms.has(key) ? await rooms.get(key) : (await details.get(key)).roomTypes,
        ]));
        return new Map(results.filter(result => result.status === 'fulfilled').map(result => result.value));
    }

    return { loadDetails, loadRooms };
}
