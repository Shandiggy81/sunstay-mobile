/**
 * Offline workload: give each bundled venue the same public.venues column
 * shape, explicitly including nulls and excluding client-only demo fields.
 * This measures uncompressed venue JSON, not other requests or page weight.
 */
import { gzipSync } from 'node:zlib';
import { demoVenues } from '../src/data/demoVenues.js';
import { VENUE_BRIEF } from '../src/api/venues.js';

const columns = [
    'id', 'venueName', 'companyName', 'address', 'suburb', 'city', 'state', 'lat', 'lng',
    'emoji', 'vibe', 'typeCategory', 'typeLabel', 'tags', 'heating', 'hasBalcony',
    'hasFireplace', 'hasCozy', 'price', 'capacity', 'opening_hours', 'hours',
    'venue_description', 'official_website_url', 'contact_phone', 'notes', 'proTip',
    'image', 'shielding', 'sunIntelligence', 'roomTypes', 'happyHour', 'sunshineNow',
    'fireplaceOn', 'heatersOn', 'roofClosed', 'obstacle_height', 'obstacle_distance',
    'base_elevation_meters', 'balconyData', 'created_at', 'updated_at', 'image_url',
    'hoursVerifiedAt', 'hoursSourceUrl', 'happyHourVerifiedAt', 'happyHourSourceUrl',
    'data_source', 'source_ref', 'outdoor_seats', 'access_step_free_entry',
    'access_entry_steps', 'access_lift', 'access_lift_floors', 'access_stairs_only_areas',
    'access_accessible_toilet', 'access_accessible_toilet_floor', 'access_toilet_level',
    'access_toilet_distance_m', 'access_source', 'access_verified_at',
];
const full = demoVenues.map(venue => Object.fromEntries(columns.map(key => [key, venue[key] ?? null])));
const brief = full.map(row => Object.fromEntries(VENUE_BRIEF.split(',').map(key => {
    if (key === 'roomFacing:roomTypes->0->>orientation') {
        const facing = row.roomTypes?.[0]?.orientation;
        return ['roomFacing', facing == null ? null : String(facing)];
    }
    if (!Object.hasOwn(row, key)) throw new Error('Unknown projection: ' + key);
    return [key, row[key]];
})));

console.log(full.length + ' fixture rows, ' + full.filter(v => v.roomTypes?.length).length + ' with rooms');
const before = Buffer.from(JSON.stringify(full));
const after = Buffer.from(JSON.stringify(brief));
function compare(label, a, b) {
    console.log(label + ': ' + a.length + ' -> ' + b.length + ' bytes (' +
        (100 * (1 - b.length / a.length)).toFixed(1) + '% smaller)');
}
compare('UTF-8 JSON', before, after);
compare('Local gzip', gzipSync(before), gzipSync(after));
