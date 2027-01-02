import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { SUNSTAY_EMAIL } from './listingEmail.js';

const file = path => new URL(`../../${path}`, import.meta.url);
const read = path => readFileSync(file(path), 'utf8');
const PAGES = ['index.html', 'join.html', 'privacy.html', 'terms.html', '404.html'];

/** A PNG's width, height and whether it has see-through parts, from its header. */
function png(path) {
    const bytes = readFileSync(file(path));
    assert.equal(bytes.toString('latin1', 1, 4), 'PNG', path);
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), alpha: [4, 6].includes(bytes[25]) };
}

describe('the site address', () => {
    const listed = [...read('public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
    const site = listed[0].origin;

    it('is the same in the sitemap, robots.txt and every link preview image', () => {
        assert.match(read('public/robots.txt'), new RegExp(`^Sitemap: ${site}/sitemap\\.xml$`, 'm'));
        const images = PAGES.flatMap(page => [...read(page).matchAll(/(?:og|twitter):image" content="([^"]+)"/g)].map(match => match[1]));
        assert.ok(images.length >= 3);
        for (const image of images) assert.equal(new URL(image).origin, site, image);
    });

    it('lists only pages that exist', () => {
        for (const { origin, pathname } of listed) {
            assert.equal(origin, site);
            assert.ok(existsSync(file(pathname === '/' ? 'index.html' : `${pathname.slice(1)}.html`)), pathname);
        }
    });
});

describe('the app on a home screen', () => {
    const manifest = JSON.parse(read('public/manifest.json'));

    it('is called SunStay', () => {
        assert.equal(manifest.name, 'SunStay');
        assert.equal(manifest.short_name, 'SunStay');
        assert.match(read('index.html'), /apple-mobile-web-app-title" content="SunStay"/);
    });

    it('has icons of the sizes it says, one of them for round Android crops', () => {
        for (const icon of manifest.icons) {
            const { width, height, alpha } = png(`public${icon.src}`);
            assert.equal(icon.sizes, `${width}x${height}`, icon.src);
            if (icon.purpose === 'maskable') assert.equal(alpha, false, 'a maskable icon fills its square');
        }
        assert.deepEqual(manifest.icons.map(icon => `${icon.sizes} ${icon.purpose}`), ['192x192 any', '512x512 any', '512x512 maskable']);
    });

    it('has a square iPhone icon with no see-through corners, which iOS would fill with black', () => {
        for (const page of PAGES.filter(name => name !== '404.html')) assert.match(read(page), /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/, page);
        assert.deepEqual(png('public/apple-touch-icon.png'), { width: 180, height: 180, alpha: false });
    });
});

it('every page gives the same email address', () => {
    for (const page of PAGES) {
        for (const [, address] of read(page).matchAll(/mailto:([^"?]+)/g)) assert.equal(address, SUNSTAY_EMAIL, page);
    }
});
