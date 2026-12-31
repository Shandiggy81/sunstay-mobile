import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingDemoHref, bookingDemoKind, clearDaySunLine, demoClock, demoOutdoorEvidence, demoSunDay, sunDuringHours, sunDuringHoursSentence,
  sunDuringHoursTotals, TABLE_SITTINGS, openSitting, sittingStarted, tradingHours, tradingHoursLabel, tradingWindow, trafficExposure, windExposure,
} from './bookingDemo.js';
import { BOOKING_DEMO_KINDS, BOOKING_DEMO_LISTINGS } from '../data/bookingDemoListings.js';

const listing = id => BOOKING_DEMO_LISTINGS.find(item => item.id === id);
const seat = (listingId, seatId) => listing(listingId).seats.find(s => s.id === seatId);
const during = (space, date, key) => sunDuringHours(demoSunDay(space, date), tradingWindow(date, tradingHours(key)));

test('the demo has two fictional listings of each kind, and every property seat area has a wind estimate', () => {
  for (const kind of BOOKING_DEMO_KINDS) {
    assert.equal(BOOKING_DEMO_LISTINGS.filter(item => item.kind === kind.key).length, 2, kind.key);
  }
  for (const item of BOOKING_DEMO_LISTINGS) {
    assert.ok(item.inputs?.length, `${item.id} lists its illustrative inputs`);
    if (item.kind === 'property') {
      assert.equal(item.rate, undefined, 'properties compare, they are never priced or booked');
      for (const s of item.seats) assert.ok(windExposure(s.wind) && s.windNote, `${item.id}/${s.id}`);
    } else if (item.kind === 'table') {
      assert.equal(item.rate, undefined, 'a demo table takes no deposit');
      assert.ok(item.outdoor && (item.fireside || windExposure(item.wind)), item.id);
    } else {
      assert.ok(item.rate > 0 && item.outdoor, item.id);
    }
  }
});

test('a demo link opens the tab it names and falls back to hotels', () => {
  assert.equal(bookingDemoKind('?bookingPreview=1&kind=property'), 'property');
  assert.equal(bookingDemoKind('?bookingPreview=1&kind=stay'), 'stay');
  assert.equal(bookingDemoKind('?bookingPreview=1&kind=venue'), 'hotel');
  assert.equal(bookingDemoKind(''), 'hotel');
  assert.equal(bookingDemoHref('property'), '?bookingPreview=1&kind=property');
  assert.equal(bookingDemoHref('<script>'), '?bookingPreview=1&kind=hotel');
});

test('trading hours are venue-local and default to lunch', () => {
  assert.equal(tradingHoursLabel(tradingHours('evening')), 'Evening, 5pm–9pm');
  assert.equal(tradingHours('unknown').key, 'lunch');
  // Summer and winter: Melbourne is UTC+11, then UTC+10.
  assert.deepEqual(tradingWindow('2026-12-28', tradingHours('lunch')), { start: Date.UTC(2026, 11, 28, 0), end: Date.UTC(2026, 11, 28, 4) });
  assert.deepEqual(tradingWindow('2027-07-15', tradingHours('lunch')), { start: Date.UTC(2027, 6, 15, 1), end: Date.UTC(2027, 6, 15, 5) });
});

test('summer lunch: the courtyard is in sun all through, the street tables from early afternoon', () => {
  const courtyard = during(seat('courtyard-lease', 'courtyard'), '2026-12-28', 'lunch');
  assert.equal(courtyard.sunMinutes, 240);
  assert.equal(sunDuringHoursSentence(courtyard), 'Sun all through these hours');
  const street = during(seat('corner-lease', 'street'), '2026-12-28', 'lunch');
  assert.ok(street.sunMinutes > 60 && street.sunMinutes < 150, `${street.sunMinutes}`);
  assert.match(sunDuringHoursSentence(street), /^Sun 1:\d\dpm–3pm$/);
  assert.equal(street.sunMinutes + street.shadeMinutes + street.darkMinutes, 240);
  // Covered seats against the wall: the high summer sun never reaches them.
  for (const covered of [seat('corner-lease', 'bench'), seat('courtyard-lease', 'verandah')]) {
    const result = during(covered, '2026-12-28', 'lunch');
    assert.equal(result.sunMinutes, 0, covered.id);
    assert.equal(sunDuringHoursSentence(result), 'Shade all through these hours');
    assert.equal(sunDuringHoursTotals(result), '0m sun · 4h shade');
  }
});

test('winter: low sun reaches under the awning but hardly into the walled courtyard', () => {
  const bench = during(seat('corner-lease', 'bench'), '2027-07-15', 'lunch');
  assert.equal(bench.sunMinutes, 240);
  const courtyard = during(seat('courtyard-lease', 'courtyard'), '2027-07-15', 'lunch');
  assert.ok(courtyard.sunMinutes > 0 && courtyard.sunMinutes < 120, `${courtyard.sunMinutes}`);
});

test('evening hours count the time after sunset as dark, not shade', () => {
  const winter = during(seat('corner-lease', 'street'), '2027-07-15', 'evening');
  assert.equal(winter.sunMinutes, 0);
  assert.ok(winter.darkMinutes > 200, `${winter.darkMinutes}`);
  assert.match(sunDuringHoursSentence(winter), /^Shade while it’s light · dark from 5:\d\dpm$/);
  assert.match(sunDuringHoursTotals(winter), /^0m sun · \d+m shade · 3h \d+m after dark$/);
  const summer = during(seat('courtyard-lease', 'courtyard'), '2026-12-28', 'evening');
  assert.ok(summer.darkMinutes >= 13 && summer.darkMinutes <= 16, `${summer.darkMinutes}`);
  assert.match(sunDuringHoursSentence(summer), /^Sun 5pm–5:5\dpm · dark from 8:4\dpm$/);
});

test('a stay compares clear-day sun on its outdoor space in one line', () => {
  const east = clearDaySunLine(demoSunDay(listing('first-light'), '2027-01-21'));
  const west = clearDaySunLine(demoSunDay(listing('amber-roof'), '2027-01-21'));
  assert.match(east, /^Sun \d{1,2}:\d\dam–\d{1,2}(:\d\d)?(am|pm) · \dh \d+m$/);
  assert.match(west, /^Sun \d{1,2}(:\d\d)?pm–8:\d\dpm · \dh( \d+m)?$/);
  assert.equal(clearDaySunLine(null), 'Sun times unavailable');
  assert.equal(clearDaySunLine({ windows: [] }), 'No direct sun on this date');
  assert.equal(demoClock(Date.UTC(2026, 11, 28, 2, 21)), '1:21pm');
});

test('a stay says who stands behind its outdoor area, in the live product\'s words, and its sun stays a model', () => {
  const now = new Date('2026-12-21T00:00:00Z');
  assert.deepEqual(demoOutdoorEvidence(listing('first-light'), now), {
    level: 'confirmed', label: 'Confirmed by the hotel', date: '9 Dec 2026', roomType: 'Deluxe King Balcony',
    note: 'Deluxe King Balcony rooms are on the east side. Sun is still modelled.',
  });
  // A building-side estimate is never tied to a room the guest can book.
  assert.deepEqual(demoOutdoorEvidence(listing('amber-roof'), now), {
    level: 'side', label: 'Building-side estimate', date: null, roomType: null,
    note: 'Modelled for the west side. The hotel hasn’t confirmed which rooms are on it.',
  });
  for (const id of ['garden-loft', 'bayside-studio']) {
    assert.equal(demoOutdoorEvidence(listing(id), now).label, 'Modelled · not yet confirmed by the host');
  }
  assert.equal(demoOutdoorEvidence(listing('corner-lease'), now), null);
  // The confirmation is dated relative to today, so the demo never goes stale.
  assert.equal(demoOutdoorEvidence(listing('first-light'), new Date('2031-01-13T00:00:00Z')).date, '1 Jan 2031');
});

test('only the east-facing room claims a view, and the view is not sun on the seats', () => {
  const views = BOOKING_DEMO_LISTINGS.filter(item => item.view);
  assert.deepEqual(views.map(item => [item.id, item.view, item.facing]), [['first-light', 'Sunrise view', 90]]);
});

test('traffic is an exposure estimate at every proposed seat, with no promise of quiet or trade', () => {
  for (const site of BOOKING_DEMO_LISTINGS.filter(item => item.kind === 'property')) {
    for (const area of site.seats) {
      const traffic = trafficExposure(area.traffic);
      assert.ok(traffic, `${site.id}/${area.id}`);
      assert.doesNotMatch(traffic.word, /quiet|calm|peace|viab|busy|foot traffic/i);
    }
  }
  assert.equal(trafficExposure(seat('courtyard-lease', 'courtyard').traffic).word, 'Set back from the street');
  assert.equal(trafficExposure('nope'), null);
});

test('a table opens on the next sitting that has not started, in Melbourne time', () => {
  const at = time => new Date(`2026-12-26T${time}:00+11:00`);
  assert.equal(openSitting('2026-12-26', null, at('08:00')).key, 'brunch');
  assert.equal(openSitting('2026-12-26', 'lunch', at('08:00')).key, 'lunch');
  assert.equal(openSitting('2026-12-26', 'lunch', at('12:00')).key, 'afternoon', 'lunch has started');
  assert.equal(openSitting('2026-12-26', 'lunch', at('18:01')), null, 'nothing left today');
  assert.equal(openSitting('2026-12-27', null, at('23:00')).key, 'brunch');
  assert.equal(sittingStarted('2026-12-26', TABLE_SITTINGS[3], at('17:59')), false);
});

test('the garden table gets lunch sun all year, and the fireside table claims none', () => {
  for (const date of ['2026-12-28', '2027-07-15']) {
    const lunch = sunDuringHours(demoSunDay(listing('golden-garden'), date), tradingWindow(date, TABLE_SITTINGS[1]));
    assert.equal(sunDuringHoursSentence(lunch), 'Sun all through these hours', date);
  }
  assert.equal(listing('ember-room').facing, undefined);
  assert.match(listing('ember-room').inputs[0], /no sun or wind/);
});
