import test from 'node:test';
import assert from 'node:assert/strict';
import { columnRowLocation } from './columnRowLocation.js';

// A column 600px tall, showing 200px of the list under the chips.
const locate = (item, view = { viewportTop: 0, viewportBottom: 200 }) =>
    columnRowLocation(600)({ ...item, ...view, locationParams: { index: 7, behavior: 'smooth' } });

test('a row that is already in view stays where it is', () => {
    assert.equal(locate({ itemTop: 0, itemBottom: 130 }), null);
    assert.equal(locate({ itemTop: 70, itemBottom: 200 }), null);
});

test('a row cut off at the foot moves up just far enough, with 8px to spare', () => {
    assert.deepEqual(locate({ itemTop: 130, itemBottom: 260 }), { index: 7, behavior: 'smooth', align: 'start', offset: 130 + 8 - 600 });
});

test('a row further down, or above, jumps to the top of the column', () => {
    assert.deepEqual(locate({ itemTop: 900, itemBottom: 1030 }), { index: 7, behavior: 'instant', align: 'start' });
    assert.deepEqual(locate({ itemTop: 260, itemBottom: 390 }, { viewportTop: 300, viewportBottom: 900 }), { index: 7, behavior: 'instant', align: 'start' });
});
