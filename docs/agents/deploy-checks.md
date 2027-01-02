# Deploy checks

Moved from AGENTS.md.

The site is on Netlify (`netlify.toml`), and every PR gets a deploy preview at
`https://deploy-preview-<PR>--sunstayglobal30.netlify.app`. Use it to verify
anything that depends on real CDN behaviour, which `vite dev` cannot show:

Mascots live in `src/assets/mascots/` and are imported as ES modules so Vite
emits them as hashed `/assets/<name>-<hash>.png` files. Do **not** put them
back under `public/` — that path is unhashed, and returning visitors will keep
seeing the old artwork until their cache expires. The app icons
(`public/icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`
and the tab icon `sun-badge.jpg`) stay at the site root because `manifest.json`
cannot take a hashed URL.

```bash
# After a production/preview build, the hashed filename is in the JS bundle:
curl -s https://sunstayglobal30.netlify.app/ \
  | grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' | head -1
# Then:
curl -s https://sunstayglobal30.netlify.app/assets/index-<hash>.js \
  | grep -oE '/assets/brucey-offline-v2-[A-Za-z0-9_-]+\.png'
curl -sI https://sunstayglobal30.netlify.app/assets/brucey-offline-v2-<hash>.png \
  | grep -i cache-control     # public,max-age=31536000,immutable
```

Netlify's default for static assets is `max-age=0, must-revalidate`. Hashed
`/assets/*.{js,css,png,jpg}` files get an explicit `immutable` header in
`netlify.toml` so the offline modal can still paint Brucey from cache.

## Pages, missing addresses and security headers

Each page is a real file. Anything else is `404.html` with a 404 status, including
a script from an older release, which the app needs to see so it can reload itself
(`src/utils/loadPart.js`).

```bash
site='https://deploy-preview-<PR>--sunstayglobal30.netlify.app'
for path in / /join /privacy /terms /nothing-here /assets/old-1234.js; do
  curl -s -o /dev/null -w "%{http_code} $path\n" "$site$path"   # 200 ×4, then 404 ×2
done
curl -sI "$site/" | grep -iE 'content-security-policy|x-frame|x-content-type|referrer|permissions'
```

The policy lists the hosts this build's `VITE_*` values name, so check the map, rain, wind and
Ask Sunny on the preview with the browser console open: a blocked host is logged there as
"Refused to connect". Previews also allow Netlify's review toolbar; production doesn't.

## Link previews

Venue link previews (`netlify/edge-functions/venue-preview.js`) only run for
crawler user agents, so check them by sending one. The `x-sunstay-link-preview`
header says what happened: `venue`, `not-found`, `unavailable` or `unconfigured`.

```bash
curl -s -A 'facebookexternalhit/1.1' -D - 'https://sunstayglobal30.netlify.app/?venue=dv-01' \
  | grep -iE 'x-sunstay-link-preview|og:title'
```

## Skyline pilot cache

Replace `<PR>` with the preview number and run these requests a few seconds apart.

```bash
pilot_url='https://deploy-preview-<PR>--sunstayglobal30.netlify.app/api/skyline-pilot'
curl -s -D - -o /dev/null "$pilot_url"
sleep 3
curl -s -D - -o /dev/null "$pilot_url"
```

Both replies should be 200 with `Cache-Control: no-store`. Netlify should strip
`Netlify-CDN-Cache-Control`. Look for `Cache-Status: "Netlify Edge"; hit` on the
second reply and note whether `Age` is present. If you see a miss, repeat the
requests away from Melbourne midnight. Requests can reach different edge caches.
The CDN caches geometry for up to 60 seconds. Phones refresh it after an hour
or at Melbourne midnight, whichever comes first. After a failed refresh they keep
the day's geometry and retry in five minutes; a 404 drops it.

With `SUNSTAY_SKYLINE_PILOT=on`, production should return HTTP 200 with
`Cache-Control: no-store`, a `Cache-Status` header and no `Netlify-CDN-Cache-Control`
header. Check that `venues` contains readings for `clue-2024-105929-383`, `dv-20`
and `dv-22`.

```bash
curl -sS -D - https://sunstayglobal30.netlify.app/api/skyline-pilot
```

To turn off the pilot in production, unset `SUNSTAY_SKYLINE_PILOT` or set it
to anything other than `"on"`, then redeploy. The endpoint returns HTTP 404
with `{"status":"disabled"}`. Phones fall back to the year-round score when
they receive the 404.
