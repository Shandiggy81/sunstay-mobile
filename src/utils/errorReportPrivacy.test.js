import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ERROR_REPORT_DATA, trimBreadcrumb } from './errorReportPrivacy.js';

describe('what an error report holds', () => {
    it('leaves out the IP address and the site someone came from', () => {
        assert.equal(ERROR_REPORT_DATA.userInfo, false);
        assert.deepEqual(ERROR_REPORT_DATA.httpHeaders.request, { allow: ['user-agent'] });
    });

    it('keeps which request was made, without a typed search or the map key', () => {
        const crumb = { category: 'fetch', data: { method: 'GET', status_code: 200, url: 'https://api.mapbox.com/search/geocode/v6/forward?q=17%20My%20Street&access_token=pk.x#a' } };
        assert.deepEqual(trimBreadcrumb(crumb), { category: 'fetch', data: { method: 'GET', status_code: 200, url: 'https://api.mapbox.com/search/geocode/v6/forward' } });
        assert.match(crumb.data.url, /17%20My%20Street/, 'the request itself is untouched');
    });

    it('leaves taps, messages and anything without an address alone', () => {
        for (const crumb of [{ category: 'ui.click', message: 'button' }, { category: 'navigation', data: { from: '/', to: '/?venue=dv-1' } }, null, undefined]) {
            assert.equal(trimBreadcrumb(crumb), crumb);
        }
    });

    it('is what the app starts Sentry with', () => {
        const main = readFileSync(new URL('../main.jsx', import.meta.url), 'utf8');
        assert.match(main, /dataCollection: ERROR_REPORT_DATA,/);
        assert.match(main, /beforeBreadcrumb: trimBreadcrumb,/);
    });
});
