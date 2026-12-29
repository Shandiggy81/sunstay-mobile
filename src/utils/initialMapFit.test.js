import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialFitTarget, initialFitOptions } from './initialMapFit.js';

const MAX_BOUNDS = [[144.5, -38.2], [145.5, -37.5]];
const v = (id, lat, lng, extra = {}) => ({ id, lat, lng, ...extra });
const cbd = v('cbd', -37.81, 144.96);
const fitzroy = v('fitzroy', -37.80, 144.98);
const stkilda = v('stkilda', -37.86, 144.98);
const sydney = v('sydney', -33.87, 151.21);
const ids = (target) => target?.venues.map((venue) => venue.id) ?? null;

test('without Sunny picks it matches the old first fit: Melbourne venues, nothing for two or fewer', () => {
  assert.equal(initialFitTarget({ venues: [cbd, fitzroy], focusVenues: null, maxBounds: MAX_BOUNDS }), null);
  assert.deepEqual(ids(initialFitTarget({ venues: [cbd, fitzroy, stkilda, sydney], maxBounds: MAX_BOUNDS })), ['cbd', 'fitzroy', 'stkilda']);
  assert.deepEqual(ids(initialFitTarget({ venues: [sydney, sydney, sydney], maxBounds: MAX_BOUNDS })), ['sydney', 'sydney', 'sydney']);
  assert.equal(initialFitTarget({ venues: [cbd, fitzroy, stkilda], focusVenues: [], maxBounds: MAX_BOUNDS }).kind, 'all');
});

test('Sunny picks win the first fit, even one or two of them and a tiny venue set', () => {
  const one = initialFitTarget({ venues: [cbd], focusVenues: [cbd], maxBounds: MAX_BOUNDS });
  assert.equal(one.kind, 'focus');
  assert.deepEqual(ids(one), ['cbd']);
  assert.deepEqual(ids(initialFitTarget({ venues: [cbd, fitzroy], focusVenues: [cbd, fitzroy], maxBounds: MAX_BOUNDS })), ['cbd', 'fitzroy']);
  assert.deepEqual(ids(initialFitTarget({ venues: [cbd, fitzroy, stkilda, sydney], focusVenues: [stkilda], maxBounds: MAX_BOUNDS })), ['stkilda']);
});

// This checks which coordinates are chosen, not what shows: the map's maxBounds (Greater
// Melbourne) and minZoom 9 clamp the camera, so a pick outside them could not be brought
// into view. Every demo venue sits inside MAX_BOUNDS (src/config/mapBounds.js says all must).
test('Sunny picks use their own coordinates, not the Melbourne-only filter', () => {
  assert.deepEqual(ids(initialFitTarget({ venues: [cbd, fitzroy, stkilda], focusVenues: [sydney, cbd], maxBounds: MAX_BOUNDS })), ['sydney', 'cbd']);
});

test('picks the map cannot pin are skipped, and with none left the normal fit applies', () => {
  const marked = v('marked', 0, 144.9, { missingCoordinates: true });
  const blank = v('blank', null, null);
  assert.deepEqual(ids(initialFitTarget({ venues: [cbd, fitzroy, stkilda], focusVenues: [marked, blank, fitzroy], maxBounds: MAX_BOUNDS })), ['fitzroy']);
  const fallback = initialFitTarget({ venues: [cbd, fitzroy, stkilda], focusVenues: [marked, blank], maxBounds: MAX_BOUNDS });
  assert.equal(fallback.kind, 'all');
});

test('override cleared before the map loads: the first fit is the normal one', () => {
  assert.equal(initialFitTarget({ venues: [cbd, fitzroy, stkilda], focusVenues: null, maxBounds: MAX_BOUNDS }).kind, 'all');
});

test('options: picks frame like fitVenues, the normal fit keeps its old options', () => {
  assert.deepEqual(initialFitOptions('focus'), { padding: 50, duration: 800, maxZoom: 16, essential: false });
  assert.deepEqual(initialFitOptions('all'), { padding: { top: 100, bottom: 200, left: 50, right: 50 }, duration: 2000, essential: false });
});
