import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    SHOW_CUSTOM_FILTERS,
    sunHoursSource,
} from './demoDeadEnds.js';

describe('demo dead ends', () => {
    it('hides controls that have no working outcome yet', () => {
        assert.equal(SHOW_CUSTOM_FILTERS, false);
    });

    it('marks sun hours as an estimate only when there is no forecast or curve', () => {
        assert.equal(sunHoursSource({ hasForecast: true, hasCurve: true }), 'forecast');
        assert.equal(sunHoursSource({ hasForecast: true }), 'forecast');
        assert.equal(sunHoursSource({ hasCurve: true }), 'curve');
        assert.equal(sunHoursSource({}), 'estimate');
        assert.equal(sunHoursSource(), 'estimate');
    });
});
