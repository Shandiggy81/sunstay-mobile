import test from 'node:test';
import assert from 'node:assert/strict';
import { columnRowScroll } from './columnRowScroll.js';

// A column 600px tall, under a 200px header.
const scroll = (rowTop, rowBottom) => columnRowScroll({ rowTop, rowBottom, columnTop: 200, columnBottom: 800, behavior: 'smooth' });

test('a row that is already in view stays where it is', () => {
    assert.equal(scroll(200, 330), null);
    assert.equal(scroll(670, 800), null);
});

test('a row cut off at the foot moves up just far enough, with 8px to spare', () => {
    assert.deepEqual(scroll(730, 860), { top: 68, behavior: 'smooth' });
    // The Vineyard at 1280×800, once its sun graph makes it 191px tall.
    assert.deepEqual(scroll(614, 805), { top: 13, behavior: 'smooth' });
});

test('a row further down, or above, jumps to the top of the column', () => {
    assert.deepEqual(scroll(900, 1030), { top: 700, behavior: 'instant' });
    assert.deepEqual(scroll(150, 280), { top: -50, behavior: 'instant' });
});
