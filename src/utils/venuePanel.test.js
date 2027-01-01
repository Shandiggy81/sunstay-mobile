import test from 'node:test';
import assert from 'node:assert/strict';
import { mapCoveredLeft, panelFitPadding, panelOffset, venueCardLayout } from './venuePanel.js';

test('the card covers a phone, sits over the list on a small laptop and beside it on a bigger screen', () => {
    for (const [width, layout] of [[320, 'sheet'], [1023, 'sheet'], [1024, 'over-list'], [1199, 'over-list'], [1200, 'beside'], [1920, 'beside']]) {
        assert.equal(venueCardLayout(width), layout, String(width));
    }
    assert.equal(venueCardLayout(undefined), 'sheet');
});

test('the map centres in the part the panel leaves, and phones keep the plain camera', () => {
    assert.equal(mapCoveredLeft('beside'), 468);
    assert.equal(mapCoveredLeft('over-list'), 62);
    assert.equal(mapCoveredLeft('sheet'), 0);
    assert.deepEqual(panelOffset(468), { offset: [234, 0] });
    assert.deepEqual(panelOffset(0), {});
    assert.deepEqual(panelOffset(0, true), {});
    assert.deepEqual(panelOffset(468, true), { offset: [234, 0], essential: true, duration: 0 });
    assert.deepEqual(panelFitPadding(468), { top: 50, right: 50, bottom: 50, left: 518 });
    assert.equal(panelFitPadding(0), 50);
});
