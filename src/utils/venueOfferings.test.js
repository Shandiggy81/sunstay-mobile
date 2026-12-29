import test from 'node:test';
import assert from 'node:assert/strict';
import { offeringsBesideCafeFacts, venueOfferings } from './venueOfferings.js';

const offerings = venueOfferings({ tags: ['Outdoor Tables', 'Good for groups', 'Beer garden'] });

test('outdoor seating gives way to the café facts\' outdoor tables', () => {
    assert.ok(offerings.some((row) => row.key === 'outdoor seating'));
    const labels = offeringsBesideCafeFacts(offerings, ['outdoor-tables', 'wind-sheltered']).map((row) => row.label);
    assert.equal(labels.includes('Outdoor seating'), false);
    assert.ok(labels.includes('Beer garden') && labels.includes('Good for groups'));
});

test('without outdoor tables in the facts every offering stays', () => {
    assert.deepEqual(offeringsBesideCafeFacts(offerings, []), offerings);
    assert.deepEqual(offeringsBesideCafeFacts(offerings, ['dog-friendly']), offerings);
    assert.deepEqual(offeringsBesideCafeFacts(offerings), offerings);
    assert.equal(offeringsBesideCafeFacts(null, ['outdoor-tables']), null);
});

test('a beer garden or rooftop tile replaces the tag row that repeats it', () => {
    const rows = venueOfferings({ tags: ['Beer Garden', 'Rooftop', 'Outdoor Seating', 'Craft Beer'] });
    assert.deepEqual(offeringsBesideCafeFacts(rows, ['beer-garden']).map((row) => row.label), ['Rooftop', 'Outdoor seating', 'Craft beer']);
    assert.deepEqual(offeringsBesideCafeFacts(rows, ['rooftop', 'wind-sheltered']).map((row) => row.label), ['Beer garden', 'Outdoor seating', 'Craft beer']);
    assert.deepEqual(offeringsBesideCafeFacts(rows, ['heaters', 'covered']), rows);
});

test('"Dogs outside only" takes the place of "Dog friendly"', () => {
    const labels = (tags) => venueOfferings({ tags }).map((row) => row.label);
    assert.deepEqual(labels(['Pet Friendly', 'Beer Garden', 'Dogs Outside Only']), ['Beer garden', 'Dogs outside only']);
    assert.deepEqual(labels(['Pet Friendly', 'Beer Garden']), ['Beer garden', 'Dog friendly']);
    assert.equal(venueOfferings({ tags: ['Dogs Outside Only'] })[0].icon, 'brucey');
});
