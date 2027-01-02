import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapVenuePreview, previewSun, dismissPreviewSwipe, isPreviewMapDrag } from './mapVenuePreview.js';
import { venueConditionChips } from './venueConditionChips.js';
import { venueSunForecast } from './venueSun.js';
import { outsideToday, shadeByHour } from './outsideToday.js';
import { sunCondition } from './sunCondition.js';
import { outdoorSunDay } from './sunMoments.js';

describe('mapVenuePreview', () => {
    it('shows a photo from our own site and keeps a clean type/suburb subtitle', () => {
        const view = mapVenuePreview({ venueName: 'Test cafe', typeLabel: 'Cafe', suburb: ' CBD ', image_url: ' /photo.jpg ' });
        assert.equal(view.name, 'Test cafe');
        assert.equal(view.imageUrl, '/photo.jpg');
        assert.equal(view.subtitle, 'Cafe · CBD');
    });

    it('never loads a photo from another site, or one nobody has cleared', () => {
        for (const image_url of ['https://example.com/a.jpg', 'http://example.com/a.jpg', '//example.com/a.jpg', '/\\example.com/a.jpg', 'data:image/png;base64,AA', 'photo.jpg']) {
            assert.equal(mapVenuePreview({ image_url }).imageUrl, null, image_url);
        }
        // The older `image` column holds ten files whose owner isn't known.
        assert.equal(mapVenuePreview({ image: '/images/venues/a.jpg' }).imageUrl, null);
    });

    it('handles missing photos and avoids subtitle separators', () => {
        assert.equal(mapVenuePreview({ image_url: ' ' }).imageUrl, null);
        assert.equal(mapVenuePreview({ image_url: {} }).imageUrl, null);
        assert.equal(mapVenuePreview({ suburb: 'Fitzroy' }).subtitle, 'Fitzroy');
        assert.equal(mapVenuePreview({ typeLabel: 'Eatery' }).subtitle, 'Food & drink');
        assert.equal(mapVenuePreview(null).subtitle, '');
    });

    it('never shows typeCategory "Bar" as the type; stays still show theirs', () => {
        // Production venues df-01…df-11 have typeCategory 'Bar' and no typeLabel or vibe.
        assert.equal(mapVenuePreview({ venueName: 'Sister of Soul', typeCategory: 'Bar', suburb: 'St Kilda' }).subtitle, 'St Kilda');
        assert.equal(mapVenuePreview({ typeCategory: 'Bar', typeLabel: 'Cafe', suburb: 'Carlton' }).subtitle, 'Cafe · Carlton');
        assert.equal(mapVenuePreview({ typeCategory: 'Serviced apartment', suburb: 'Southbank' }).subtitle, 'Serviced apartment · Southbank');
    });

    it('uses the same sun chip as the venue list, and does not invent an absent forecast', () => {
        const forecast = { sunriseHour: 6, sunsetHour: 19, nowHour: 12, now: { kind: 'sun' }, sunUntil: 15, hasHourly: true };
        const expected = venueConditionChips({ venue: {}, forecast }).find(chip => chip.key === 'sun');
        assert.deepEqual(mapVenuePreview({}, forecast).sun, expected);
        assert.match(expected.text, /until 3pm/);
        assert.equal(mapVenuePreview({}).sun, null);
    });

    it('shows at most three real key amenities in their shared order', () => {
        const view = mapVenuePreview({ tags: ['Hidden', 'Dog Friendly', 'Pram Friendly', 'Wheelchair Accessible'] });
        assert.deepEqual(view.amenities.map(a => a.key), ['wheelchair', 'pram', 'pet']);
        assert.deepEqual(mapVenuePreview({ tags: ['Outdoor Seating'] }).amenities, []);
    });
});

describe('preview dismissal gestures', () => {
    it('accepts a long downward swipe or a short fast flick', () => {
        assert.equal(dismissPreviewSwipe({ offsetY: 60 }), true);
        assert.equal(dismissPreviewSwipe({ offsetY: 12, velocityY: 600 }), true);
    });

    it('keeps taps, upward swipes and short slow drags open', () => {
        for (const gesture of [{}, { offsetY: 59, velocityY: 0 }, { offsetY: -90, velocityY: -900 }, { offsetY: 2, velocityY: 900 }, { offsetY: NaN }]) {
            assert.equal(dismissPreviewSwipe(gesture), false);
        }
    });

    it('distinguishes canvas taps from a drag by the same pointer', () => {
        const start = { pointerId: 1, x: 100, y: 100 };
        assert.equal(isPreviewMapDrag(start, { pointerId: 1, x: 105, y: 104 }), false);
        assert.equal(isPreviewMapDrag(start, { pointerId: 1, x: 108, y: 100 }), true);
        assert.equal(isPreviewMapDrag(start, { pointerId: 2, x: 140, y: 100 }), false);
        assert.equal(isPreviewMapDrag(null, start), false);
        assert.equal(isPreviewMapDrag(start, { pointerId: 1, x: NaN, y: 100 }), false);
    });
});

describe('previewSun', () => {
    // A clear Melbourne summer day: sunset 8:46pm, a low rise on the horizon ends the sun sooner.
    const timeZone = 'Australia/Melbourne';
    const date = '2026-12-29';
    const now = new Date('2026-12-28T23:50:00Z'); // 10:50am
    const venue = { lat: -37.8901, lng: 144.9842, timeZone };
    const horizon = Array(36).fill(1.2);
    const forecast = venueSunForecast({ venue, now, weather: {
        hourly: { time: Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, '0')}:00`), cloud_cover: Array(24).fill(0),
            precipitation_probability: Array(24).fill(0), precipitation: Array(24).fill(0), weather_code: Array(24).fill(0) },
    } });
    const chip = venueConditionChips({ venue, forecast }).find(c => c.key === 'sun');

    it('gives the time the buildings end the sun, as the venue card does, not sunset', () => {
        const windows = outdoorSunDay({ ...venue, horizon, date, timeZone }).windows;
        const card = sunCondition(outsideToday({ forecast, shade: shadeByHour({ windows, curve: null, timeZone }), windRows: [], live: { sunKind: 'sun' } }), { windows, timeZone });
        const sun = previewSun({ venue, forecast, horizon, now });
        assert.match(chip.text, /until 8:46pm$/);
        assert.match(sun.text, /^In the sun until 8:3\dpm$/);
        assert.equal(sun.text, card.text);
        assert.equal(sun.tone, 'sun');
        assert.deepEqual(mapVenuePreview(venue, forecast, sun).sun, sun);
    });

    it('holds the time back while the buildings load, and follows the open sky without them', () => {
        assert.equal(previewSun({ venue, forecast, loading: true, now }).text, 'In the sun');
        assert.match(previewSun({ venue, forecast, now }).text, /^In the sun until 8:46pm$/);
        assert.equal(previewSun({ venue, forecast: null, horizon, now }), null);
    });

    it('follows the time control', () => {
        assert.equal(previewSun({ venue, forecast, horizon, now, selectedMinutes: 23 * 60 }).text, 'After dark');
    });
});
