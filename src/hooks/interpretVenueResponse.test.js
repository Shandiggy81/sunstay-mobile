import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { interpretVenueResponse } from './interpretVenueResponse.js';

describe('interpretVenueResponse', () => {
    it('normalizes a live row payload', () => {
        const result = interpretVenueResponse({
            data: [{ id: 'v1', name: 'Cafe Sun', lat: ' -37.8 ', lng: '144.9', tags: '["Rooftop"]' }],
            error: null,
        });
        assert.equal(result.ok, true);
        assert.equal(result.rows[0].venueName, 'Cafe Sun');
        assert.equal(result.rows[0].lat, -37.8);
        assert.deepEqual(result.rows[0].tags, ['Rooftop']);
        assert.equal(result.error, null);
    });

    it('marks a missing coordinate, alone or together, without changing the normalized values', async () => {
        const { sunnyMapVenues } = await import('../utils/sunnyMapVenues.js');
        const { rows } = interpretVenueResponse({
            data: [
                { id: 'no-lat', lat: null, lng: 144.9 },
                { id: 'no-lng', lat: -37.8, lng: null },
                { id: 'neither', lat: null, lng: null },
                { id: 'blank', lat: ' ', lng: '' },
                { id: 'absent' },
                { id: 'zero-lng', lat: -37.8, lng: 0 },
                { id: 'zero-text', lat: '0', lng: '144.9' },
                { id: 'ok', lat: '-37.8', lng: '144.9' },
            ],
            error: null,
        });
        // Values stay as before (Number(), so a missing one is 0 or NaN): the list,
        // Sunny's picks and Clear all see the same rows they always did.
        const coords = Object.fromEntries(rows.map((r) => [r.id, [r.lat, r.lng]]));
        assert.deepEqual(coords['no-lat'], [0, 144.9]);
        assert.deepEqual(coords['no-lng'], [-37.8, 0]);
        assert.deepEqual(coords.neither, [0, 0]);
        assert.deepEqual(coords.blank, [0, 0]);
        assert.deepEqual(coords.absent, [NaN, NaN]);
        assert.deepEqual(coords['zero-lng'], [-37.8, 0]);
        assert.deepEqual(coords['zero-text'], [0, 144.9]);
        // Only rows whose raw lat or lng was missing are marked; real zeros are not.
        const marked = rows.filter((r) => r.missingCoordinates === true).map((r) => r.id);
        assert.deepEqual(marked, ['no-lat', 'no-lng', 'neither', 'blank', 'absent']);
        assert.equal('missingCoordinates' in rows.find((r) => r.id === 'ok'), false);
        // So Sunny's "Show on map" offers only places with real coordinates, zeros included.
        assert.deepEqual(sunnyMapVenues(rows, rows).map((r) => r.id), ['zero-lng', 'zero-text', 'ok']);
    });

    it('keeps the existing fallback when Supabase errors or returns no rows', () => {
        const failed = interpretVenueResponse({ data: null, error: { message: 'timeout' } });
        assert.equal(failed.ok, false);
        assert.equal(failed.empty, false);
        assert.equal(failed.rows, null);
        assert.equal(failed.error.message, 'timeout');

        const empty = interpretVenueResponse({ data: [], error: null });
        assert.equal(empty.ok, false);
        assert.equal(empty.empty, true);
        assert.equal(empty.error, null);
    });
});

describe('verified hours from a Supabase row', () => {
    // Shape PostgREST returns after 20261014120000_venues_verified_hours.sql:
    // date columns as YYYY-MM-DD, "happyHour" as jsonb or a JSON string.
    const row = (extra) => ({
        id: 'dv-26',
        venueName: 'Pause Bar',
        lat: -37.8686,
        lng: 145.0007,
        opening_hours: 'Daily from 4pm.',
        hoursVerifiedAt: '2026-10-14',
        hoursSourceUrl: 'https://pausebar.com.au/',
        happyHourVerifiedAt: '2026-10-14',
        happyHourSourceUrl: 'https://pausebar.com.au/',
        ...extra,
    });
    const HH = { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], start: '16:00', end: '19:00', deal: '$13 pints, $7.50 pots' };

    it('reaches the card as verified hours and happy hour', async () => {
        const { venueHoursView, verifiedHappyHour } = await import('../utils/venueHours.js');
        for (const happyHour of [HH, JSON.stringify(HH)]) {
            const venue = interpretVenueResponse({ data: [row({ happyHour })], error: null }).rows[0];
            assert.deepEqual(venueHoursView(venue), { verified: true, text: 'Daily from 4pm.', sourceUrl: 'https://pausebar.com.au/' });
            assert.deepEqual(verifiedHappyHour(venue), HH);
        }
    });

    it('stays unverified when the columns are null', async () => {
        const { venueHoursView, verifiedHappyHour } = await import('../utils/venueHours.js');
        const venue = interpretVenueResponse({
            data: [row({ hoursVerifiedAt: null, hoursSourceUrl: null, happyHour: HH, happyHourVerifiedAt: null, happyHourSourceUrl: null })],
            error: null,
        }).rows[0];
        assert.equal(venueHoursView(venue).verified, false);
        assert.equal(verifiedHappyHour(venue), null);
    });
});
