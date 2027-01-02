@AGENTS.md

# SunStay — Claude Code guide

AGENTS.md (above) holds the shared commands, test recipes and browser-verification notes; the
offline-emulation and Netlify deploy-check recipes it links are in `docs/agents/`. Its Cursor Cloud VM steps (tmux, xdotool, X11 capture) live in
`docs/agents/cursor-vm.md` and do not apply on Windows or in the Claude Code cloud container,
where you run `npm run dev` directly. This file adds repository facts and rules for Claude Code.

## Purpose
Mobile-first web app that helps people find Melbourne venues and stays by sun, weather and
comfort: a Mapbox map of venues with sun-score pins, a venue list, and a venue detail card
with forecast, sun, wind, UV and air-quality panels.

## Stack (from package.json)
React 19, Vite 7, Tailwind CSS 4 (`@tailwindcss/postcss`), mapbox-gl 3, @supabase/supabase-js 2,
@sentry/react, @xweather/mapsgl, react-virtuoso, framer-motion, lucide-react, suncalc.
JavaScript/JSX. npm with `package-lock.json`. Hosted on Netlify (`netlify.toml`, Node 22).
`sunstay-admin/` is a separate Vite app with its own package.json and lockfile.

## Scripts
- `npm run dev` — `vite --host` (port 5173 from `vite.config.js`)
- `npm run build` — `vite build`; manual chunks `vendor`, `map`, `ui`, `mapsgl`
- `npm run preview` — `vite preview`
- `npm test` — `node --test src/utils/*.test.js src/hooks/*.test.js`
- `npm run test:smoke` — `playwright test`: the browser suite in `e2e/` at 390×844 (see `e2e/README.md`).
  Needs Chromium; no API credentials.
- `bash scripts/cloud-setup.sh` — install step for a Claude Code cloud environment (`npm ci` plus Chromium).
- `npm run seed` — `node scripts/seedVenues.js`. Do not run without explicit approval.
- There is no lint or typecheck script.

## Testing
- Unit tests use Node's built-in test runner only; no jest, vitest or React Testing Library.
  Browser behaviour is covered by the Playwright specs in `e2e/`, which CI runs after the build.
- Test files must be in `src/utils/` or `src/hooks/` and end in `.test.js`, or the glob skips them.
- Components are not unit-tested. Put logic in pure helpers under `src/utils/` and test those;
  verify components in a browser.
- Single file: `node --test src/utils/mapRecovery.test.js`
- `npm test` and `npm run build` need `npm ci` first. The build's large-chunk advisories for
  `map`, `mapsgl` and `index` are expected warnings, not errors.

## Entry points and data flow
- `index.html` → `src/main.jsx`: Sentry init → `watchSessionCrashes` → `<App/>` in `StrictMode`.
- `/?bookingPreview=1&kind=hotel|stay|table|property` renders `src/components/BookingPreview.jsx` in place of App (a full
  page load, so the map never loads). It is a demo of fictional listings (`src/data/bookingDemoListings.js`, helpers in
  `src/utils/bookingDemo.js`): no live inventory, booking or payment. Its one network read is the shared Melbourne
  forecast (its own `WeatherProvider`: once per page load, never per date or card). The home sheet's "Stays" and
  "Properties" doors (`HomeDemoLinks.jsx`) open it; keep it labelled Demo and apart from live venues and stays.
- `/privacy`, `/terms` and `404.html` are static pages with no JavaScript (`PAGES` in `vite.config.js`). There is no rewrite to
  `index.html`: an unknown address is a real 404. The privacy page says what is collected and who gets it, so a change to either,
  or a new outside service, updates `privacy.html` too.
- Every page is served with the headers in `src/utils/securityHeaders.js`, and so is `vite preview`. An outside host the browser
  contacts has to be listed there or it is blocked.
- `join.html` → `src/join/main.js` is the early access page at `/join`: a second Vite entry in plain JavaScript, with no React or map.
  Sign-ups are off (it says nothing was saved) until Netlify builds with `VITE_JOIN_SIGNUPS=1`.
  They go through the Edge Function `join-early-access` (rate limits, hidden trap field, 300 a day) into
  `early_access_signups`, which only the service role can read. If a save fails, the page says the person isn't on the list.
- A chosen date's weather (`src/utils/stayDateWeather.js`, used by the demo and `HotelSunReport`): the forecast covers
  2 days (`forecast_days: '2'`); a later date inside a week says "No forecast shown yet", past a week "Too early for a
  forecast". Typical climate is a link to the Bureau's averages, never a forecast or a chance of sun.
- `src/App.jsx`: `WeatherProvider` > `MicroclimateProvider` > `AppErrorBoundary` > `AppContent`,
  with `NetworkErrorModal` alongside. No router; panels and sheets are toggled with React state.
  `OwnerDashboard`, `HotelSunReport` and `VenueMap` are loaded with `React.lazy`, through `loadPart` (`src/utils/loadPart.js`): a tab
  left open across a release reloads itself once per release, and a dropped download is tried once more. Wrap a new lazy part in it.
  VenueMap (and mapbox-gl, ~450 KB gzipped) is kept out of the startup bundle so the top bar, sheet
  and list paint first; App's map calls are all optional (`mapRef.current?.…`). Venue lists use `react-virtuoso`.
- Search: `src/utils/searchText.js` folds case, accents, straight and curly apostrophes, "&" and
  punctuation for both the suggestions (`searchSuggestions.js`) and the list (`venueMatchesSearch`).
  `searchMatchMode` matches as typed, and allows typo matches only when nothing matches as typed. A
  suburb with fewer than 10 venues of its own also runs the Mapbox place lookup, so the list shows
  the venues near it.
- State: React state and props, plus `WeatherContext` (Open-Meteo, Melbourne CBD, localStorage cache)
  and `MicroclimateContext`. No Redux/Zustand/React Query.
- Venues: `useVenues` starts with `src/data/demoVenues.js` and replaces it with Supabase `venues`
  rows when the client is configured; on failure it keeps the demo data.
  `MicroclimateContext` calls the `venues_in_bbox` RPC. `useVenuesInBbox` re-reads the whole map area every
  20 minutes while the page is on screen, and on a return after 10 (`src/utils/bboxCoverage.js`).
- Sun readings: the list, pins, card and chat must use the same 0–100 reading. Guests never see the number:
  it ranks the list and Sunny's picks, colours the pins and is a hidden `data-sun-reading` test hook. Rows,
  the card header and screen-reader labels say the condition from `src/utils/sunCondition.js` instead,
  which matches the card's scene title. The context's `byId` already holds
  only fresh rows (under 60 minutes old), so look venues up in it and never add a freshness check in a
  component. Pass `useScoreNow()` as the time, not `new Date()`. `heldById` keeps stale rows, for wording only.
- From 1024px an open venue card is a panel, not a dialog: beside the list from 1200px, over it below that. Widths and the
  map's share are in `src/utils/venuePanel.js` (`coveredLeft` on `VenueMap`), matched by `.ss-venue-dock` and
  `.ss-map-first-home--dock`. Anything new on the map's left side has to clear the panel.
- Rain or Wind on (below 1024px) hands the screen to the map: App adds `ss-map-first-home--weather`, which makes the venue
  bar one line (`HomeSheetSummary`'s `slim`) and Ask Sunny a round button, and closes an open list. `ss-map-first-home--tight`
  makes the header two tight rows, and is also on for a phone on its side. The key (`WeatherMapKey.jsx`) starts as a pill and
  opens upwards. The map already fills the screen, so nothing resizes it.
- A tapped pin's preview (`MapVenuePreview.jsx`) reports its height as `--home-preview-height`; the map's buttons, key and
  credits sit just above it. Safari's own bars leave far less than the full screen: see the sizes in the PR review checklist.
- Mapbox's terms: its logo and credits stay in view and the logo unstyled. They sit just above the sheet (`MapFirstHome.css`), and
  nothing may cover them (`e2e/map-credits.spec.js`). Xweather's credit is in the Rain and Wind key.
- `src/components/VenueCard.jsx` is wrapped in `VenueDetailErrorBoundary` and `ForecastErrorBoundary`,
  defers forecast fetching (`useDeferredForecastReady`), and calls `useOpenAQ` (Open-Meteo air quality through
  the `weather` function, despite its name) and `useTomorrowRain`.

## Map lifecycle (src/components/Map/VenueMap.jsx)
Read [`docs/agents/map-lifecycle.md`](docs/agents/map-lifecycle.md) before editing the map or its helpers
(`src/utils/mapLifecycle.js`, `mapRecovery.js`, `mapGpuGuard.js`, `mapMarkerLifecycle.js`,
`webglRecoveryView.js`). It covers init, mobile GPU limits, generations, markers, resize and WebGL
context loss. The rules that always apply: recovery is manual ("Resume map"), one resume per
session, and no automatic WebGL retry loops.

## Monitoring
- `@sentry/react` is initialised in `src/main.jsx`. It sends only when `VITE_SENTRY_DSN` is set;
  otherwise a placeholder DSN keeps it disabled. Global error and unhandled-rejection handlers are on.
- Sentry `environment` is Netlify's build `CONTEXT` (`production`, `deploy-preview`, `branch-deploy`),
  and `release` is `sunstay@<commit>`. Both come through the Vite `define` constants
  `__NETLIFY_CONTEXT__` and `__COMMIT_REF__` (`src/utils/sentryEnvironment.js`). Local and e2e builds
  use Vite's mode. Filter issues to `environment:production` for real users.
- Reports carry no IP address, referring site or request query (`src/utils/errorReportPrivacy.js`), as the privacy page promises.
- `src/utils/sessionCrashWatch.js` keeps a sessionStorage flag (`ss-session-open`) that is cleared on
  `pagehide`. On the next load, a leftover flag is reported to Sentry: `foreground` as a fatal
  "Abnormal Session Termination (Possible Jetsam Kill)", `background` as an info "Background tab evicted".

## Supabase and authentication
The main SunStay app has no user authentication. The separate sunstay-admin app has Supabase email/password sign-in.
- `src/lib/supabase.js` exports `null` when the URL or anon key is missing, and refuses keys that look
  like service-role or `sb_secret_` keys. Callers must guard `if (supabase)`.
- Schema, RPCs and policies: `supabase/migrations/`. Seeds: `supabase/seeds/`.
  `20260917093834_harden_venues_policies.sql` drops the public UPDATE policy on `venues`.
- `supabase/migrations/` matches production's recorded migration history (project
  `fksuqgvsazoxarocmaii`) version for version. Older local files are in
  `supabase/migrations_archive/`; never replay them. Before any `supabase db push`, run
  `supabase migration list` and confirm only the new migrations are local-only; see
  `supabase/reconciliation/README.md`.
- New `public` functions and tables get anon/authenticated grants by default in this project.
  Revoke from `public, anon, authenticated` by name, and enable RLS on every new table.
  `npm test` enforces this (`src/utils/migrationGrants.test.js`): it replays `supabase/migrations/` and fails on
  a public SECURITY DEFINER function anon or authenticated can still execute, a table without RLS, or an
  owner-rights view. Fix the migration; don't add to its allow list without the owner's approval.
- `OwnerDashboard.jsx` is reachable from the venue card (the "Run {venue}?" button in `ListingActions`,
  `VenueCardSections.jsx`) without sign-in. It is a device-local preview: production has no UPDATE
  policy on `venues` for anon or authenticated, so it makes no Supabase writes and says so. Its timed
  area updates (`useVenueFeatures`), areas, menu and hotel room confirmations stay on the phone and
  say so on the card; what a publishing backend needs is in `docs/agents/partner-publishing.md`.
- Edge Function `supabase/functions/chat-sunny` calls Gemini with a server-side `GEMINI_API_KEY`
  secret. `supabase/config.toml` sets `verify_jwt = true`; the client sends the user token or the anon key.
  Before calling Gemini it takes a slot from a daily cap (`dailyCap.js`: 500 asks per Melbourne day in
  `chat_sunny_daily_usage`, service role only). Past the cap it answers 429 `daily_cap`. It fails open.
- Edge Function `supabase/functions/enrich-microclimate` runs every 20 minutes from pg_cron
  (`20260918034428_schedule_enrich_microclimate_cron.sql`); changing either is a production change.
  It and the `weather` function use Open-Meteo's paid host once the `OPEN_METEO_API_KEY` secret is set.
- Edge Function `supabase/functions/events-tonight` serves After Dark from Ticketmaster's Discovery API with a
  server-side `TICKETMASTER_API_KEY` secret, up to 10 km (`MAX_RADIUS_KM`), trimmed to the fields the list reads.
  Coverage, what it keeps and the second-source options are in `docs/agents/after-dark-sources.md`.
- Do not apply migrations, deploy functions or change remote Supabase without explicit approval.
- **Merging to `main` deploys to production.** The Supabase GitHub integration redeploys every
  function in `supabase/functions/` from `main` and may also push pending migrations. Treat
  merging a PR that touches `supabase/` as a production deploy.

## Integrations and environment variables
Every `VITE_*` value is compiled into the browser bundle. See `.env.example`.
- `VITE_MAPBOX_TOKEN` — Mapbox (required for the map)
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — optional; demo data is used without them
- `VITE_SENTRY_DSN` — optional
- `VITE_SKYLINE_PILOT` — set at build time per Netlify context in `netlify.toml`. A value of `1`
  tells phones to fetch `/api/skyline-pilot`. At runtime, `src/utils/skylinePilotEndpoint.js` reads
  `SUNSTAY_SKYLINE_PILOT` (Netlify Functions scope). Production serves the pilot only when the value
  is `"on"`. Deploy previews serve it unless the value is `"off"`.
- `VITE_XWEATHER_KEY` — Xweather rain radar and wind map via `@xweather/mapsgl`, loaded with dynamic `import()` in VenueMap.
  Holds `CLIENTID_CLIENTSECRET` (or `ID:SECRET`); `VITE_XWEATHER_ID` + `VITE_XWEATHER_SECRET` may be set
  instead. Parsed by `src/utils/xweatherKey.js`; both layers are skipped when no id/secret pair is found.
  Both layers' colours and the key's bands are in `src/utils/weatherScales.js`; change them only there, so the map and its key
  still match. Rain colours are set by path after the layer is added: passed as options they drop the snow colours.
- `VITE_TOMORROW_API_KEY` — optional detail-card rain arrival (`useTomorrowRain`)
- Keyless: Open-Meteo forecast and air quality.
- Netlify Edge Function `netlify/edge-functions/venue-preview.js` (logic and tests in
  `src/utils/venuePreviewMeta.js`): for crawler user agents only, it fills a `/?venue=<id>` link's
  title and description from Supabase so link previews name the venue. It reads `VITE_SUPABASE_URL`
  and `VITE_SUPABASE_ANON_KEY` at runtime, so those Netlify variables need the Functions scope;
  without them, or on any error, crawlers get the general card.
- Startup hints: a small plugin in `vite.config.js` (`src/utils/preconnect.js`) adds
  `<link rel="preconnect">` for api.mapbox.com and the `VITE_SUPABASE_URL` origin. `netlify.toml`
  caches hashed `/assets/*.{js,css,png,jpg,webp,woff2,woff}` as immutable. `public/robots.txt` is
  committed through a `!public/robots.txt` exception to `.gitignore`'s `*.txt` rule.
- Stripe: Not currently verified in the repository.
- Airtable: Not currently verified in the repository (mentioned only in a code comment in `src/data/demoVenues.js`).
- Supabase Auth in the main app: Not currently verified in the repository.

## Styling
- Tailwind v4 through `@import "tailwindcss"` and an `@theme` block in `src/index.css`:
  `--color-accent` (amber-500), `--color-ink` (slate-900), `--color-surface` (slate-50),
  `--font-sans` (Plus Jakarta Sans, Inter). Prefer these tokens.
- Most component styling is hand-written `ss-` prefixed, BEM-style classes in `src/index.css`;
  Tailwind utilities and inline styles also appear. Follow the file you are editing.
- The base reset is inside `@layer base` on purpose; keep it there.
- Every sun and wind graph uses the shared parts and colours in [`docs/agents/graphs.md`](docs/agents/graphs.md); don't draw a new strip.
- Mascot images are ES-module imports from `src/assets/mascots/` so they get hashed filenames;
  do not move them to `public/` (see AGENTS.md).

## Project rules
- Make minimal, focused diffs.
- Preserve the current React/Vite/Tailwind/Mapbox/Supabase/Netlify stack unless a task explicitly changes it.
- Preserve the existing amber/slate visual language and mobile-first UX.
- Preserve 44×44-point minimum mobile touch targets.
- Preserve manual Mapbox recovery behavior.
- Do not add automatic WebGL retry loops.
- Never expose API keys, tokens, secrets, or private user data.
- Never hard-code secrets or commit `.env` files, except approved example files.
- Do not run destructive commands.
- Do not force-push.
- Changes reach `main` only through a reviewed pull request. Do not merge a PR or deploy to
  production without explicit approval.
- Run `npm test` and `npm run build` after relevant code changes.
- Separate automated validation from physical-device-only validation.
- Do not run `npm run seed` without explicit approval.

## Working cheaply
- Never read `src/index.css`, `src/components/Map/VenueMap.jsx` or `src/App.jsx` whole (each is over
  100 KB). Search for the selector or symbol, then read only those lines.
- Do not read `docs/screenshots/` JSON or the old root reports (`CODE_AUDIT_REPORT.md`,
  `QUICK_FIX_GUIDE.md`, `ARCHITECTURE_OPTIMIZATIONS.md`, `ERROR_REPORT.md`) unless the task names them.
- Model choice: Opus 5.5 for everyday work (Codex prompts, small UI reviews, CSS, copy, pure helpers
  with tests, preview checks). Use Fable 5.2 for the map lifecycle and WebGL recovery, the sun engine
  and room profiles, Supabase migrations, RLS and Edge Functions, changes that cut across `App.jsx`,
  and production incidents.
- Review a PR against [`docs/agents/pr-review-checklist.md`](docs/agents/pr-review-checklist.md).

## Known risks and gaps
The full list is in [`docs/agents/known-risks.md`](docs/agents/known-risks.md): verified repository
facts, what still needs dashboard verification, and what is not verified. Read it before work on API
keys, the owner dashboard, `chat-sunny`, Xweather radar or launch readiness. Three points to keep in mind:
- Third-party keys are `VITE_*` variables and ship in the client bundle.
- Open-Meteo's free API is non-commercial; commercial use needs a paid plan before launch.
- WebGL context loss and "Resume map", background/foreground returns, jetsam-kill reporting, and
  sheet drag, touch targets and safe-area insets need a physical iPhone; unit tests cannot replace that.
