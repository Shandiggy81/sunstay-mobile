import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunnyMapVenues } from './sunnyMapVenues.js';
import { buildSunnyContext } from './sunnyTools.js';

// Live ids checked against production venues.
const ngv = { id: 'dv-29', venueName: 'NGV International', lat: -37.822595, lng: 144.968900, tags: ['Indoor Warmth'] };
const acmi = { id: 'dv-30', venueName: 'ACMI', lat: -37.817600, lng: 144.969000, tags: [] };
const square = { id: 'dv-31', venueName: 'Federation Square', lat: -37.817740, lng: 144.969156, tags: [] };
const rooftop = { id: 'dv-1', venueName: 'Some Rooftop', lat: -37.81, lng: 144.96, tags: ['Rooftop'] };
const live = [rooftop, ngv, acmi, square];

const ids = (list) => list.map((venue) => venue.id);

test('keeps exactly the recommended venues, in Sunny\'s order', () => {
  assert.deepEqual(ids(sunnyMapVenues([square, ngv, acmi], live)), ['dv-31', 'dv-29', 'dv-30']);
});

test('is not narrowed or widened by filters or search: it reads only the recommendation and live venues', () => {
  // A Rooftop filter or a search for "rooftop" would leave only dv-1 in the
  // filtered set; Sunny's picks still show, and dv-1 is not added.
  assert.deepEqual(ids(sunnyMapVenues([ngv, acmi, square], live)), ['dv-29', 'dv-30', 'dv-31']);
});

test('uses the live venue row, matched by id (numbers and strings alike)', () => {
  const stale = { id: 'dv-29', venueName: 'NGV (old copy)', lat: null, lng: null };
  const [match] = sunnyMapVenues([stale], live);
  assert.equal(match, ngv);
  assert.deepEqual(ids(sunnyMapVenues([{ id: 7 }], [{ id: '7', lat: -37.8, lng: 144.9 }])), ['7']);
});

test('drops recommended places that match no live venue', () => {
  assert.deepEqual(ids(sunnyMapVenues([{ id: 'gone', lat: -37.8, lng: 144.9 }, acmi], live)), ['dv-30']);
});

test('drops places the map cannot pin', () => {
  const blank = { id: 'b', lat: '', lng: '' };
  const swapped = { id: 's', lat: 144.96, lng: -37.81 };
  const nan = { id: 'n', lat: 'x', lng: 144.9 };
  const noLat = { id: 'nl', lat: null, lng: 144.9 };
  const noLng = { id: 'ng', lat: -37.8, lng: null };
  const list = [...live, blank, swapped, nan, noLat, noLng];
  assert.deepEqual(ids(sunnyMapVenues([blank, swapped, nan, noLat, noLng, square], list)), ['dv-31']);
});

test('drops a loaded row marked missingCoordinates, though its normalized values read as 0', () => {
  const noLat = { id: 'ml', lat: 0, lng: 144.9, missingCoordinates: true };
  const zero = { id: 'zl', lat: -37.8, lng: 0 };
  assert.deepEqual(ids(sunnyMapVenues([noLat, zero], [noLat, zero])), ['zl']);
});

test('the missingCoordinates mark never reaches the chat-sunny request', () => {
  const marked = { id: 'ml', venueName: 'Marked', lat: 0, lng: 144.9, missingCoordinates: true, tags: [] };
  const context = buildSunnyContext({ visibleById: [marked], activeVenue: marked, venues: [marked] });
  assert.equal(context.visibleVenues[0].id, 'ml');
  assert.equal(JSON.stringify(context).includes('missingCoordinates'), false);
});

test('nothing to map when no place matches, so no old pins stand in', () => {
  assert.deepEqual(sunnyMapVenues([{ id: 'gone' }], live), []);
  assert.deepEqual(sunnyMapVenues([], live), []);
  assert.deepEqual(sunnyMapVenues(undefined, live), []);
  assert.deepEqual(sunnyMapVenues([ngv], undefined), []);
});

test('lists each place once', () => {
  assert.deepEqual(ids(sunnyMapVenues([ngv, { id: 'dv-29' }, ngv], live)), ['dv-29']);
});
