# Known risks and gaps

Moved from CLAUDE.md. Update this file, not CLAUDE.md, when a risk is verified or closed.

### Verified repository facts
- Third-party keys (Mapbox, Xweather, Tomorrow.io) are `VITE_*`
  variables and ship in the client bundle; they are not proxied server-side.
- `OwnerDashboard` has no sign-in gate and cannot persist owner edits; `sunstay-admin` has sign-in
  but no venue editing. Real owner editing needs an authenticated, server-side write path: what it
  needs, and draft PR #314's proposal to reuse, are in [`partner-publishing.md`](partner-publishing.md).
- `chat-sunny` accepts the public anon key as its bearer token. Its limits (`limits.js`) are per
  instance and in memory, so they cap bursts but are not a global quota. The global one is its
  daily cap (`dailyCap.js`, approved 2026-11-25): 500 asks reach Gemini per Melbourne day, counted
  in `chat_sunny_daily_usage`, which only the service role can change. When that check fails, the
  ask still goes to Gemini and the function logs `chat-sunny daily cap check skipped`. Its migration,
  `20261125140000`, is applied in production (migration history read 2026-12-26).
- Mapbox tokens and a Supabase publishable key appear in earlier Git history.
- `src/index.css` still has 45 `backdrop-filter` lines; Xweather radar and wind and the comfort
  heatmap are optional map layers.
- No component tests, lint script or typecheck script.
- Venue data lives in Supabase and `src/data/demoVenues.js` (the app's fallback, and what
  `npm run seed` reads). `src/data/seedVenues.js` is not imported anywhere.
- Rain radar verified on production 2026-11-03 (#286): the Netlify Xweather key authenticates and
  radar tiles load. App owns `weatherLayer` ('rain', 'wind' or null), shared by the header switches
  and the map's layers menu.
- `src/utils/weatherLayerHost.js` is the only code that talks to the Xweather library
  (@xweather/mapsgl 1.11.0). It builds one controller on first use, shows one layer at a time, and
  reports loading, ready, failed or unavailable. It works around four traps in the library:
  - Made while the map is still loading, the controller never starts. Wait for `map.isStyleLoaded()`.
  - Moving `controller.timeline`, or calling `setRefreshInterval`, while a streaks layer exists, shown
    or hidden, stops its streaks for good. Take every layer out first.
  - Streaks can't be drawn on a second map in the same visit, so after a lost map wind is arrows.
  - A streak density other than 16, 32 or 64 can thin the wind and scatter wrongly coloured specks
    over the map. The library keeps streaks in a grid twice the density wide. When that width isn't a
    power of two, dividing by it (`stateResolution` in its shaders) lands in the wrong cell on some
    graphics chips.
- Xweather bills by use: 150 accesses per five minutes with a layer on, and the free plan has 15,000
  a month, for non-commercial use. That is about 100 five-minute looks, so launch needs a paid plan.
- When Xweather refuses a request, the key says the layer didn't load after about 15 seconds, and the
  library leaves one unhandled `[MapsGL] Request failed: <status>` per tap. Sentry records it. Don't
  filter it out: it is the only sign that the allowance has run out.
- Open-Meteo's free API is for non-commercial use only (https://open-meteo.com/en/terms). The app's
  forecast and air-quality calls and the `enrich-microclimate` job both use it keylessly; commercial
  use needs a paid Open-Meteo plan before launch. Setting the `OPEN_METEO_API_KEY` secret in Supabase
  moves both functions to the paid host. The browser's own fallback, for when the function fails, stays free.
- Google's Gemini terms (from 23 March 2026) don't allow apps likely to be used by under-18s, and on an
  unpaid key Google may use what people type. The chat and the privacy page say 18 and over.
- 56 venues' `image_url` points at other websites. The app shows a photo only from our own site
  (`mapVenuePreview.js`), and the security headers block the rest. Ten files in `public/images/venues/`
  have no known owner and aren't shown with live data.
- Production errors reach Sentry (read 2027-01-02). Its region is Germany, as the privacy page says.

### Requires production configuration or dashboard verification
- Whether Gemini quota or rate limits protect `chat-sunny`. (Production verified 2026-10-11: the
  hardening migration is applied, `venues` has only a public SELECT policy with RLS on, and the
  deployed `chat-sunny` has `verify_jwt = true`.)
- Whether the Mapbox token is URL-restricted and whether keys from Git history have been rotated.
- Whether `VITE_OPENUV_API_KEY` and `VITE_OPENAQ_API_KEY` are deleted from Netlify and both keys revoked.
  The app stopped using them on 2026-12-21: the OpenUV result was never shown, and nothing imported
  the OpenAQ hook.
- Whether `VITE_OPENWEATHER_KEY` is deleted from Netlify and the OpenWeatherMap key revoked, once the
  map's Cloud cover layer is removed (its only use). The key was in every cloud tile URL.

### Not currently verified in the repository
- Stripe, Airtable integration, and Supabase Auth in the main app.

### Physical iPhone / iOS Safari validation (cannot be replaced by unit tests)
- WebGL context loss and the "Resume map" flow under real memory pressure.
- Background/foreground and back/forward-cache returns redrawing the map at full size.
- Jetsam-kill reporting through `sessionCrashWatch`.
- Sheet drag, touch targets, safe-area insets and scroll behavior on device.
