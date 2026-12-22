import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AFTER_DARK_DEFAULT_ORIGIN, AFTER_DARK_LOCATION_RADIUS_METRES, AFTER_DARK_MIN_CAMERA_ZOOM, AFTER_DARK_SCOPES, afterDarkDistanceLabel,
    afterDarkNightDate, afterDarkNightLabel, afterDarkOrigin, afterDarkOriginLine, afterDarkPlaceLine, afterDarkPriceLabel, afterDarkScope,
    afterDarkTitle, displayAfterDarkTitle, eveningForecast, formatAfterDarkPrice, formatAfterDarkTime, resolveAfterDarkMode,
    shouldFetchAfterDark, showtimeNote, ticketSiteName, tonightsEvents } from './afterDarkHome.js';
import { MAX_BOUNDS } from '../config/mapBounds.js';

const origin = { lat: -37.8136, lng: 144.9631 };
const north = metres => ({ lat: origin.lat + metres / 6371000 * 180 / Math.PI, lng: origin.lng });

const defaultOrigin = { lat: -37.8183, lng: 144.9671, kind: 'default', label: 'Walk times from Flinders St Station' };
const camera = { lat: -37.8159, lng: 144.9679, zoom: 14 };

test('without a camera the origin is Flinders St Station, even after Locate Me', () => {
    assert.deepEqual(AFTER_DARK_DEFAULT_ORIGIN, { lat: -37.8183, lng: 144.9671 });
    assert.deepEqual(afterDarkOrigin(), defaultOrigin);
    assert.deepEqual(afterDarkOrigin(null, origin), defaultOrigin);
    assert.deepEqual(afterDarkOrigin({ minLat: -38, maxLat: -37, minLng: 144, maxLng: 146 }), defaultOrigin,
        'a viewport bbox is not a camera and must never supply the origin');
});

test('zoom 13.9 uses Flinders St; zoom 14 and closer use the real camera centre', () => {
    assert.equal(AFTER_DARK_MIN_CAMERA_ZOOM, 14);
    assert.deepEqual(afterDarkOrigin({ ...camera, zoom: 13.9 }), defaultOrigin);
    for (const zoom of [14, 14.1, 18]) {
        assert.deepEqual(afterDarkOrigin({ ...camera, zoom }), {
            lat: camera.lat, lng: camera.lng, kind: 'map', label: 'Walk times from the map centre',
        });
    }
});

test('invalid camera coordinates or zoom use Flinders St instead of another fallback', () => {
    for (const invalid of [null, undefined, NaN, Infinity, '', '14', false]) {
        assert.deepEqual(afterDarkOrigin({ ...camera, zoom: invalid }), defaultOrigin);
    }
    for (const coordinate of ['lat', 'lng']) {
        for (const invalid of [null, undefined, NaN, Infinity, '', '144', false]) {
            assert.deepEqual(afterDarkOrigin({ ...camera, [coordinate]: invalid }), defaultOrigin);
        }
    }
    assert.deepEqual(afterDarkOrigin({ lat: -91, lng: 144, zoom: 14 }), defaultOrigin);
    assert.deepEqual(afterDarkOrigin({ lat: -37, lng: 181, zoom: 14 }), defaultOrigin);
});

test('camera centres outside MAX_BOUNDS use Flinders St; boundary points remain valid', () => {
    const [[minLng, minLat], [maxLng, maxLat]] = MAX_BOUNDS;
    for (const point of [
        { lat: minLat - .0001, lng: camera.lng }, { lat: maxLat + .0001, lng: camera.lng },
        { lat: camera.lat, lng: minLng - .0001 }, { lat: camera.lat, lng: maxLng + .0001 },
    ]) assert.deepEqual(afterDarkOrigin({ ...point, zoom: 14 }), defaultOrigin);
    for (const point of [{ lat: minLat, lng: minLng }, { lat: maxLat, lng: maxLng }]) {
        assert.equal(afterDarkOrigin({ ...point, zoom: 14 }).kind, 'map');
    }
});

test('a camera within 150m of the last Locate Me point keeps the camera coordinates and location label', () => {
    assert.equal(AFTER_DARK_LOCATION_RADIUS_METRES, 150);
    const locatedNorth = metres => ({ lat: camera.lat + metres / 6371000 * 180 / Math.PI, lng: camera.lng });
    for (const metres of [0, 100, 149.9, 150]) {
        assert.deepEqual(afterDarkOrigin(camera, locatedNorth(metres)), {
            lat: camera.lat, lng: camera.lng, kind: 'location', label: 'Walk times from your location',
        });
    }
    assert.equal(afterDarkOrigin(camera, locatedNorth(150.1)).kind, 'map');
    assert.equal(afterDarkOrigin(camera, { lat: NaN, lng: camera.lng }).kind, 'map');
    assert.equal(afterDarkOrigin({ ...camera, zoom: 13.9 }, camera).kind, 'default', 'zoom rule still wins near a location');
});

test('the chosen origin drives radius and walking distance, without label changes triggering a fetch', () => {
    const now = new Date('2026-10-22T03:00:00Z');
    const chosen = afterDarkOrigin({ lat: -37.8232, lng: 144.9924, zoom: 13.9 });
    const event = metres => ({ id: String(metres), source: 'ticketmaster', status: 'approved', title: `Show ${metres}`,
        category: 'theatre', start: '2026-10-22T09:00:00Z', lat: chosen.lat + metres / 6371000 * 180 / Math.PI, lng: chosen.lng });
    const listed = tonightsEvents([event(2900), event(3100)], { now, origin: chosen, maxKm: 3 });
    assert.deepEqual(listed.map(item => [item.id, item.distanceMetres, item.walkMinutes]), [['2900', 2900, 36]]);
    const mapOrigin = afterDarkOrigin(camera);
    const locationOrigin = afterDarkOrigin(camera, camera);
    assert.equal(shouldFetchAfterDark({ open: true, origin: locationOrigin, previousOrigin: mapOrigin }), false);
});

test('night defaults to After Dark while daytime defaults to Sun', () => {
    assert.equal(resolveAfterDarkMode(null, true), 'after-dark');
    assert.equal(resolveAfterDarkMode(undefined, false), 'sun');
    assert.equal(resolveAfterDarkMode('invalid', true), 'after-dark');
});

test('a valid session choice wins over the current day/night default', () => {
    for (const night of [true, false]) {
        assert.equal(resolveAfterDarkMode('sun', night), 'sun');
        assert.equal(resolveAfterDarkMode('after-dark', night), 'after-dark');
    }
});

test('events fetch only when the mode is open and has a valid origin', () => {
    assert.equal(shouldFetchAfterDark({ open: false, origin }), false);
    assert.equal(shouldFetchAfterDark({ open: false, origin, retry: true }), false);
    assert.equal(shouldFetchAfterDark({ open: true, origin }), true);
    for (const point of [null, {}, { lat: null, lng: 144 }, { lat: NaN, lng: 144 },
        { lat: 91, lng: 0 }, { lat: 0, lng: -181 }, { lat: '-37', lng: 144 }]) {
        assert.equal(shouldFetchAfterDark({ open: true, origin: point, retry: true }), false);
    }
});

test('the 1km threshold is measured from the last request, not each small pan', () => {
    const equator = { lat: 0, lng: 0 };
    const oneKilometre = { lat: 1000 / 6371000 * 180 / Math.PI, lng: 0 };
    assert.equal(shouldFetchAfterDark({ open: true, origin: oneKilometre, previousOrigin: equator }), false);
    assert.equal(shouldFetchAfterDark({ open: true, origin, previousOrigin: origin }), false);
    assert.equal(shouldFetchAfterDark({ open: true, origin: north(500), previousOrigin: origin }), false);
    assert.equal(shouldFetchAfterDark({ open: true, origin: north(999.9), previousOrigin: origin }), false);
    assert.equal(shouldFetchAfterDark({ open: true, origin: north(1000.1), previousOrigin: origin }), true);
    assert.equal(shouldFetchAfterDark({ open: true, origin: north(1500), previousOrigin: origin }), true);
});

test('explicit retry can replace an error at the same origin without automatic polling', () => {
    assert.equal(shouldFetchAfterDark({ open: true, origin, previousOrigin: origin, retry: true }), true);
    assert.equal(shouldFetchAfterDark({ open: true, origin, previousOrigin: origin }), false);
});

test('start and update times are Melbourne wall-clock times, including midnight and minutes', () => {
    assert.equal(formatAfterDarkTime('2026-10-22T08:00:00Z'), '7pm');
    assert.equal(formatAfterDarkTime('2026-10-22T08:30:00Z'), '7:30pm');
    assert.equal(formatAfterDarkTime('2026-10-22T19:00'), '7pm');
    assert.equal(formatAfterDarkTime('2026-10-22T13:05:00Z'), '12:05am');
    assert.equal(formatAfterDarkTime(new Date('2026-10-22T01:00:00Z')), '12pm');
    assert.equal(formatAfterDarkTime('2026-06-22T09:00:00Z'), '7pm');
});

test('time formatting follows Melbourne DST and rejects missing or invalid timestamps', () => {
    assert.equal(formatAfterDarkTime('2026-10-03T09:00:00Z'), '7pm');
    assert.equal(formatAfterDarkTime('2026-10-04T08:00:00Z'), '7pm');
    for (const value of [null, undefined, '', ' ', 'invalid', new Date(NaN), false]) {
        assert.equal(formatAfterDarkTime(value), '');
    }
});

test('only known positive prices get a From label, in dollars or dollars and cents', () => {
    assert.equal(formatAfterDarkPrice(45), 'From $45');
    assert.equal(formatAfterDarkPrice(45.5), 'From $45.50');
    assert.equal(formatAfterDarkPrice(1234.56), 'From $1,234.56');
    for (const value of [0, null, undefined, '45', '', NaN, Infinity, -1, false]) {
        assert.equal(formatAfterDarkPrice(value), null);
    }
});

test('Free only when the source says so; a $0 floor on a paid show gets no label', () => {
    assert.equal(afterDarkPriceLabel({ isFree: true, priceFrom: 0 }), 'Free');
    assert.equal(afterDarkPriceLabel({ isFree: true, priceFrom: null }), 'Free');
    assert.equal(afterDarkPriceLabel({ isFree: false, priceFrom: 0 }), null);
    assert.equal(afterDarkPriceLabel({ isFree: false, priceFrom: 59.9 }), 'From $59.90');
    assert.equal(afterDarkPriceLabel({ isFree: null, priceFrom: null }), null);
    assert.equal(afterDarkPriceLabel(null), null);
});

test('the 18+ badge replaces a trailing "(18+ Event)" in the title, and nothing else changes', () => {
    assert.equal(afterDarkTitle({ title: 'The House Soiree at Pipers Playhouse (18+ Event)', adultsOnly: true }), 'The House Soiree at Pipers Playhouse');
    assert.equal(afterDarkTitle({ title: 'Late Show [18+]', adultsOnly: true }), 'Late Show');
    assert.equal(afterDarkTitle({ title: 'Late Show (18+)', adultsOnly: false }), 'Late Show (18+)', 'no badge, so the title keeps it');
    assert.equal(afterDarkTitle({ title: '18+ Comedy Night', adultsOnly: true }), '18+ Comedy Night', 'only a trailing bracket is dropped');
    assert.equal(afterDarkTitle({ title: 'Band (Live) at the Forum', adultsOnly: true }), 'Band (Live) at the Forum');
    assert.equal(afterDarkTitle({ title: '(18+)', adultsOnly: true }), '(18+)', 'never an empty title');
    assert.equal(afterDarkTitle(null), '');
});

test('display titles soften overwhelmingly uppercase text and replace its spaced tilde separator', () => {
    assert.equal(displayAfterDarkTitle('NOISEMAKERS AUSTRALIAN TOUR ~ MELBOURNE EDITION'), 'Noisemakers Australian Tour, Melbourne Edition');
    assert.equal(displayAfterDarkTitle('DJ SET: NYE IN THE UK, USA & AFL'), 'DJ Set: NYE In The UK, USA & AFL');
    assert.equal(displayAfterDarkTitle('DON’T MISS THE LATE-NIGHT SHOW'), 'Don’t Miss The Late-Night Show');
    assert.equal(displayAfterDarkTitle('NOISEMAKERS AUSTRALIAN TOUR ~ MELBOURNE EDITION presents'), 'Noisemakers Australian Tour, Melbourne Edition Presents');
    assert.equal(displayAfterDarkTitle('DJ’S UK TOUR'), 'DJ’s UK Tour');
    const event = { title: 'DJ NYE PARTY (18+ EVENT)', adultsOnly: true };
    assert.equal(displayAfterDarkTitle(afterDarkTitle(event)), 'DJ NYE Party');
    assert.equal(event.title, 'DJ NYE PARTY (18+ EVENT)', 'formatting never mutates source data');
});

test('mixed-case titles, branding, punctuation and titles without letters stay untouched', () => {
    for (const title of ['The House Soiree at Pipers Playhouse', 'The DJ Set ~ Melbourne', 'Sia LIVE', 'eXperimental: a New Show', '123 ~ 456', '', '   ']) {
        assert.equal(displayAfterDarkTitle(title), title);
    }
    for (const missing of [null, undefined, false, 123]) assert.equal(displayAfterDarkTitle(missing), '');
});

test('night eyebrow uses Melbourne calendar day across UTC midnight and DST', () => {
    assert.equal(afterDarkNightLabel(new Date('2026-10-24T14:00:00Z')), 'Sunday night');
    assert.equal(afterDarkNightLabel(new Date('2026-10-25T13:00:00Z')), 'Monday night');
    assert.equal(afterDarkNightLabel(new Date('2026-06-27T14:00:00Z')), 'Sunday night');
    for (const missing of [null, undefined, '2026-10-25', new Date(NaN)]) assert.equal(afterDarkNightLabel(missing), '');
});

test("tonight's list shows one row per show, then applies the usual filters", () => {
    const now = new Date('2026-10-22T03:00:00Z'); // 2pm Melbourne
    const show = (over = {}) => ({ id: 'tm:1', source: 'ticketmaster', status: 'approved', title: 'The Murlocs', category: 'live-music',
        start: '2026-10-22T09:00:00Z', lat: -37.814, lng: 144.964, priceFrom: 49, isFree: false,
        ticketUrl: 'https://www.ticketmaster.com.au/a', adultsOnly: false, ...over });
    const events = [
        show(),
        show({ id: 'tm:2', title: 'The Murlocs (VIP Upgrade)', ticketUrl: 'https://www.ticketmaster.com.au/b' }),
        show({ id: 'tm:3', title: 'Comedy Gala', category: 'comedy', priceFrom: 0, isFree: true }),
    ];
    assert.deepEqual(tonightsEvents(events, { now, origin, maxKm: 3 }).map(e => e.id), ['tm:1', 'tm:3']);
    assert.deepEqual(tonightsEvents(events, { now, origin, maxKm: 3, freeOnly: true }).map(e => e.id), ['tm:3']);
    assert.deepEqual(tonightsEvents(events, { now, origin, maxKm: 3, categories: ['live-music'] }).map(e => e.id), ['tm:1']);
    assert.deepEqual(tonightsEvents(null, { now, origin }), []);
});

// 22 Oct 2026 is AEDT (UTC+11): show(20) starts at 8pm Melbourne time.
const nightHours = (over = {}) => ({ source: 'open-meteo', hourly: {
    time: ['2026-10-22T19:00', '2026-10-22T20:00', '2026-10-22T21:00', '2026-10-22T22:00'],
    temperature_2m: [16, 14.4, 13, 12], apparent_temperature: [15, 11.2, 10, 9],
    precipitation_probability: [10, 20, 60, 20], wind_speed_10m: [12, 32, 20, 32], ...over } });
const show = (hour, over = {}) => ({ id: `show-${hour}`, start: `2026-10-22T${String(hour - 11).padStart(2, '0')}:00:00.000Z`, ...over });

test('eveningForecast says the city forecast once, at the earliest show listed', () => {
    const evening = eveningForecast([show(21), show(20)], nightHours());
    assert.equal(evening.line, 'City forecast at 8pm: 14°, dry, windy');
    assert.equal(evening.start, show(20).start);
    assert.equal(evening.forecast.line, '14° · dry · windy');
});

test('eveningForecast has nothing to say without shows or a forecast for their hour', () => {
    assert.equal(eveningForecast([], nightHours()), null);
    assert.equal(eveningForecast(null, nightHours()), null);
    assert.equal(eveningForecast([{ id: 'no-time', start: 'not a date' }], nightHours()), null);
    assert.equal(eveningForecast([show(20)], { ...nightHours(), source: 'demo' }), null);
    assert.equal(eveningForecast([show(20)], null), null);
});

test('showtimeNote speaks only when a show’s hour differs from the evening line', () => {
    const weather = nightHours();
    const evening = eveningForecast([show(20), show(21), show(22)], weather);
    assert.equal(showtimeNote(show(20), weather, evening), null, 'the first show repeats the line above');
    assert.deepEqual(showtimeNote(show(21), weather, evening), { line: 'At 9pm: 13°, 60% chance of rain, breezy', advice: null });
    assert.equal(showtimeNote(show(22), weather, evening), null, 'same words and 2° apart: nothing new');
    const colder = nightHours({ temperature_2m: [16, 14.4, 13, 11] });
    assert.deepEqual(showtimeNote(show(22), colder, eveningForecast([show(20)], colder)), { line: 'At 10pm: 11°, dry, windy', advice: null },
        '3° apart is worth saying');
});

test('showtimeNote keeps outdoor advice, and says the whole line when there is no evening line', () => {
    const weather = nightHours();
    const evening = eveningForecast([show(20)], weather);
    assert.deepEqual(showtimeNote(show(20, { exposure: 'outdoor' }), weather, evening), { line: null, advice: 'Cold and exposed: bring a jacket' });
    assert.deepEqual(showtimeNote(show(21, { exposure: 'outdoor' }), weather, evening),
        { line: 'At 9pm: 13°, 60% chance of rain, breezy', advice: 'Bring a jacket or pick an indoor plan' });
    assert.deepEqual(showtimeNote(show(20), weather, null), { line: 'At 8pm: 14°, dry, windy', advice: null });
    assert.equal(showtimeNote(show(20), { ...weather, source: 'demo' }, evening), null);
});

test('Nearby is the default reach; Wider Melbourne stays within the function cap', () => {
    assert.deepEqual(Object.keys(AFTER_DARK_SCOPES), ['nearby', 'wider']);
    assert.equal(AFTER_DARK_SCOPES.nearby.radiusKm, 3);
    assert.equal(AFTER_DARK_SCOPES.wider.radiusKm, 10, "events-tonight's MAX_RADIUS_KM; a larger reach needs a backend change");
    assert.equal(afterDarkScope('wider'), 'wider');
    for (const other of [undefined, null, '', 'metro', 'toString', '__proto__']) assert.equal(afterDarkScope(other), 'nearby', String(other));
});

test('the origin line keeps walk times nearby and says the reach when wider', () => {
    assert.equal(afterDarkOriginLine(defaultOrigin), 'Walk times from Flinders St Station');
    assert.equal(afterDarkOriginLine(defaultOrigin, 'nearby'), 'Walk times from Flinders St Station');
    assert.equal(afterDarkOriginLine(defaultOrigin, 'wider'), 'Within 10 km of Flinders St Station');
    assert.equal(afterDarkOriginLine(afterDarkOrigin(camera), 'wider'), 'Within 10 km of the map centre');
    assert.equal(afterDarkOriginLine(afterDarkOrigin(camera, camera), 'wider'), 'Within 10 km of your location');
    assert.equal(afterDarkOriginLine(null, 'wider'), 'Within 10 km of Flinders St Station');
    assert.equal(afterDarkOriginLine(null), '');
});

test('distance reads as a walk up to half an hour, then in kilometres', () => {
    assert.equal(afterDarkDistanceLabel({ walkMinutes: 12, distanceMetres: 960 }), '12\u00a0min walk');
    assert.equal(afterDarkDistanceLabel({ walkMinutes: 30, distanceMetres: 2400 }), '30\u00a0min walk');
    assert.equal(afterDarkDistanceLabel({ walkMinutes: 31, distanceMetres: 2480 }), '2.5\u00a0km away');
    assert.equal(afterDarkDistanceLabel({ walkMinutes: 110, distanceMetres: 8760 }), '8.8\u00a0km away');
    assert.equal(afterDarkDistanceLabel({}), null);
    assert.equal(afterDarkDistanceLabel(null), null);
});

test("the place line adds the source's suburb unless the venue name already says it", () => {
    assert.equal(afterDarkPlaceLine({ venueName: 'Corner Hotel', suburb: 'Richmond' }), 'Corner Hotel, Richmond');
    assert.equal(afterDarkPlaceLine({ venueName: 'Northcote Social Club', suburb: 'Northcote' }), 'Northcote Social Club');
    assert.equal(afterDarkPlaceLine({ venueName: 'Forum Melbourne', suburb: 'melbourne' }), 'Forum Melbourne');
    assert.equal(afterDarkPlaceLine({ venueName: 'Athenaeum Theatre', suburb: null }), 'Athenaeum Theatre');
    assert.equal(afterDarkPlaceLine({ venueName: '', suburb: 'Fitzroy' }), 'Fitzroy');
    assert.equal(afterDarkPlaceLine({}), '');
});

test("ticket links are named by the seller's site", () => {
    assert.equal(ticketSiteName('https://www.ticketmaster.com.au/event/1'), 'Ticketmaster');
    assert.equal(ticketSiteName('https://ticketmaster.com/x'), 'Ticketmaster');
    assert.equal(ticketSiteName('https://www.ticketmaster.co.nz/x'), 'Ticketmaster');
    assert.equal(ticketSiteName('https://www.universe.com/events/x'), 'Universe');
    assert.equal(ticketSiteName('https://www.thetote.com.au/gigs'), 'thetote.com.au');
    assert.equal(ticketSiteName('https://ticketmaster.com.au.example.net/x'), 'ticketmaster.com.au.example.net', 'a look-alike host is named as itself');
    for (const bad of ['not a url', '', null]) assert.equal(ticketSiteName(bad), null);
});

test("the night's date is the evening that started today, or yesterday before 5am", () => {
    assert.equal(afterDarkNightDate(new Date('2026-12-22T09:00:00Z')), 'Tuesday 22 December', '8pm AEDT');
    assert.equal(afterDarkNightDate(new Date('2026-12-22T15:30:00Z')), 'Tuesday 22 December', '2:30am Wednesday is still Tuesday night');
    assert.equal(afterDarkNightDate(new Date('2026-12-22T18:30:00Z')), 'Wednesday 23 December', '5:30am starts a new day');
    assert.equal(afterDarkNightDate(new Date('2026-04-04T16:30:00Z')), 'Saturday 4 April', '2:30am, after the clocks go back at 3am');
    assert.equal(afterDarkNightDate(new Date('2026-10-03T16:30:00Z')), 'Saturday 3 October', '3:30am, after the clocks go forward at 2am');
    for (const bad of [null, undefined, '2026-12-22', new Date(NaN)]) assert.equal(afterDarkNightDate(bad), '');
});

test('the wider reach lists shows up to 10 km away, nearest reach up to 3 km', () => {
    const now = new Date('2026-10-22T03:00:00Z'); // 2pm Melbourne
    const at = (id, metres) => ({ id, source: 'ticketmaster', status: 'approved', title: `Show ${id}`, category: 'live-music',
        start: '2026-10-22T09:00:00Z', ...north(metres), priceFrom: null, isFree: null, ticketUrl: null, adultsOnly: false });
    const events = [at('near', 1000), at('mid', 6000), at('far', 11000)];
    assert.deepEqual(tonightsEvents(events, { now, origin, maxKm: AFTER_DARK_SCOPES.nearby.radiusKm }).map(e => e.id), ['near']);
    assert.deepEqual(tonightsEvents(events, { now, origin, maxKm: AFTER_DARK_SCOPES.wider.radiusKm }).map(e => e.id), ['near', 'mid']);
});
