import test from 'node:test';
import assert from 'node:assert/strict';
import SunCalc from 'suncalc';
import { calculateBalconySunDay, isDirectSun, venueDayBounds } from './balconySunEngine.js';
import { venueTimeAt } from './venueTime.js';

// Public city coordinates and printed ephemerides from the US Naval Observatory.
// Rise, Upper Transit and Set: https://aa.usno.navy.mil/api/rstt/oneday?date=DATE&coords=LAT,LNG&tz=OFFSET
// Geocentric altitude (hc) and azimuth (zn) at transit in UT1:
// https://aa.usno.navy.mil/api/celnav?date=UTC_DATE&time=UTC_TIME&coords=LAT,LNG
// https://aa.usno.navy.mil/data/api documents both endpoints. CI uses these values offline.

const melbourne = { lat: -37.8136, lng: 144.9631, timeZone: 'Australia/Melbourne' };
const lisbon = { lat: 38.7223, lng: -9.1393, timeZone: 'Europe/Lisbon' };
const newYork = { lat: 40.7128, lng: -74.006, timeZone: 'America/New_York' };
const kathmandu = { lat: 27.7172, lng: 85.324, timeZone: 'Asia/Kathmandu' };

const fixtures = [
  {
    name: 'Melbourne winter solstice', site: melbourne, date: '2026-06-21', offset: 10, dayHours: 24,
    rise: '07:36', transit: '12:22', set: '17:08', altitude: 28.748671, azimuth: 359.967991,
  },
  {
    name: 'Melbourne summer solstice', site: melbourne, date: '2026-12-21', offset: 11, dayHours: 24,
    rise: '05:54', transit: '13:18', set: '20:42', altitude: 75.621488, azimuth: 0.011660,
  },
  {
    name: 'Lisbon summer solstice', site: lisbon, date: '2026-06-21', offset: 1, dayHours: 24,
    rise: '06:12', transit: '13:38', set: '21:05', altitude: 74.715305, azimuth: 179.668736,
  },
  {
    name: 'Lisbon winter solstice', site: lisbon, date: '2026-12-21', offset: 0, dayHours: 24,
    rise: '07:51', transit: '12:35', set: '17:18', altitude: 27.840685, azimuth: 180.094843,
  },
  {
    name: 'Melbourne DST start', site: melbourne, date: '2026-10-04', offset: 11, dayHours: 23,
    rise: '06:52', transit: '13:09', set: '19:27', altitude: 56.491183, azimuth: 359.993342,
  },
  {
    name: 'Melbourne DST end', site: melbourne, date: '2026-04-05', offset: 10, dayHours: 25,
    rise: '06:37', transit: '12:23', set: '18:08', altitude: 46.155323, azimuth: 359.973307,
  },
  {
    name: 'New York DST start', site: newYork, date: '2026-03-08', offset: -4, dayHours: 23,
    rise: '07:19', transit: '13:07', set: '18:55', altitude: 44.595031, azimuth: 180.104740,
  },
  {
    name: 'New York DST end', site: newYork, date: '2026-11-01', offset: -5, dayHours: 25,
    rise: '06:26', transit: '11:40', set: '16:52', altitude: 34.704462, azimuth: 180.118909,
  },
  {
    name: 'Kathmandu leap day', site: kathmandu, date: '2028-02-29', offset: 5.75, dayHours: 24,
    rise: '06:29', transit: '12:16', set: '18:04', altitude: 54.539107, azimuth: 179.937827,
  },
];

const minute = 60_000;
const hour = 60 * minute;
const degrees = radians => radians * 180 / Math.PI;

// The model approximates the ephemeris. USNO events are rounded to the minute.
// These tolerances apply to the open-site fixtures, not shadows at a particular seat.
const riseSetTolerance = 3 * minute;
const altitudeTolerance = 0.3;
const azimuthTolerance = 0.5;

function referenceInstant({ date, offset }, time) {
  return new Date(Date.parse(`${date}T${time}:00Z`) - offset * hour);
}

for (const fixture of fixtures) {
  test(`${fixture.name} agrees with independent solar position and rise/set`, () => {
    const { site, date, dayHours, rise, transit, set } = fixture;
    const day = calculateBalconySunDay({ ...site, date, facing: null });
    assert.equal(day.date, date);
    assert.equal((day.dayEnd - day.dayStart) / hour, dayHours);
    assert.ok(day.sunrise instanceof Date && day.sunset instanceof Date);
    assert.ok(Math.abs(day.sunrise - referenceInstant(fixture, rise)) <= riseSetTolerance, day.sunrise.toISOString());
    assert.ok(Math.abs(day.sunset - referenceInstant(fixture, set)) <= riseSetTolerance, day.sunset.toISOString());

    const atTransit = referenceInstant(fixture, transit);
    const position = SunCalc.getPosition(atTransit, site.lat, site.lng);
    // SunCalc uses south as zero and west as positive. USNO uses compass bearings.
    const compassAzimuth = (degrees(position.azimuth) + 540) % 360;
    const azimuthError = Math.abs(compassAzimuth - fixture.azimuth);
    assert.ok(Math.abs(degrees(position.altitude) - fixture.altitude) <= altitudeTolerance);
    assert.ok(Math.min(azimuthError, 360 - azimuthError) <= azimuthTolerance);

    const towardEquator = site.lat < 0 ? 0 : 180;
    assert.equal(isDirectSun(atTransit, { ...site, facing: towardEquator }), true);
    assert.equal(isDirectSun(atTransit, { ...site, facing: (towardEquator + 180) % 360 }), false);
  });
}

test('east and west faces partition the unobstructed sun path in both hemispheres', () => {
  for (const site of [melbourne, lisbon]) {
    const options = { ...site, date: '2026-06-21' };
    const east = calculateBalconySunDay({ ...options, facing: 90 });
    const west = calculateBalconySunDay({ ...options, facing: 270 });
    const open = calculateBalconySunDay({ ...options, facing: null });
    assert.equal(east.windows.length, 1);
    assert.equal(west.windows.length, 1);
    assert.ok(Math.abs(east.windows[0].end - west.windows[0].start) < 1000);
    assert.ok(Math.abs(east.totalMinutes + west.totalMinutes - open.totalMinutes) <= 1);
  }
});

test('the Melbourne winter transit ray clears a 28-degree obstruction but meets a 29-degree obstruction', () => {
  const fixture = fixtures[0];
  const instant = referenceInstant(fixture, fixture.transit);
  const screened = minAltitude => ({
    ...melbourne, facing: 0, obstructions: [{ start: 350, end: 10, minAltitude }],
  });
  assert.equal(isDirectSun(instant, screened(28)), true);
  assert.equal(isDirectSun(instant, screened(29)), false);
});

test('New York gaps reject nonexistent hours and folds choose the first occurrence', () => {
  assert.throws(() => venueTimeAt('2026-03-08', 2.5, newYork.timeZone), /does not exist/);
  assert.equal(venueTimeAt('2026-11-01', 1.5, newYork.timeZone).toISOString(), '2026-11-01T05:30:00.000Z');
});

test('Kathmandu midnight keeps its fractional offset on a real leap day', () => {
  assert.equal(venueDayBounds('2028-02-29', kathmandu.timeZone).start.toISOString(), '2028-02-28T18:15:00.000Z');
  assert.throws(() => venueDayBounds('2027-02-29', kathmandu.timeZone), /Invalid calendar date/);
});
