import test from 'node:test';
import assert from 'node:assert/strict';
import { detailsWaitLine } from './venueDetailsWait.js';

test('a card still loading, or that failed to load, never says the venue has not confirmed something', () => {
    assert.equal(detailsWaitLine({ loading: true, error: null }, 'opening hours'), 'Checking opening hours…');
    assert.equal(detailsWaitLine({ loading: false, error: new Error('offline') }, 'opening hours'), 'We couldn’t load opening hours.');
});

test('once the record is here, or when there is nothing to wait for, the card speaks for the venue', () => {
    for (const details of [{ loading: false, error: null }, {}, null, undefined]) assert.equal(detailsWaitLine(details, 'opening hours'), null);
});
