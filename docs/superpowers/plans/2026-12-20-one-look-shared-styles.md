# One Look: Shared Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every chip, switch and button in SunStay looks the same on every screen, so "this one is on" is always shown one way.

**Architecture:** The looks live once, in `src/styles/primitives.css`: `.ss-chip--selectable`, a new `.ss-switch`, and `.ss-action--*`. Components take those classes, and the competing colours and sizes in the per-screen files are deleted, leaving those files only layout. A browser test compares the computed look of every control across screens, so they can't drift apart again.

**Tech Stack:** React 19, Vite 7, Tailwind v4 `@theme` tokens, hand-written `ss-` CSS, `node --test`, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-18-one-look-design.md`](../specs/2026-12-18-one-look-design.md), part 1, first of its six pull requests.

## Global Constraints

- Choice chip: "44 px pill, 14 px semi-bold, white with one warm edge. On: soft gold, gold edge, gold-brown words".
- Switch or tabs: "Cream track, white pill on the chosen one. After Dark keeps its gold pill". Main button: "Black pill". Second button: "White pill with the warm edge". Small action: "Gold-brown words, still 44 px to tap".
- Values from the approved pictures: warm edge `#ece6d9`, switch track `#f6f1e6`, gold-brown words on second buttons, chip icons 26 px, chip padding `0 14px 0 10px` with an icon and `0 16px` without.
- "Same order, words and places as now." The hotel sun report "gets these styles and nothing else".
- Text only at 22/17/14/13/12 px (16 px in inputs), targets at least 44 px, no new dependency, no new `backdrop-filter`.
- Untouched: the Rain and Wind switches, "Resume map", the header's and sheet's wind words, Filters' full-width rows, After Dark's own chips (pull request 5), the manager's Listing forms and tags (pull request 4), the wind section's hour pills (pull request 2). No screen here has a tile, so the tile style arrives with its first user in pull request 2.
- CSS files keep their CRLF line ends. `src/index.css`, `App.jsx` and `VenueMap.jsx` are never read whole.

## Review Focus

1. **A 375 px phone**, where the third Stays chip ends exactly at the screen edge: the row must still show there's more to swipe to. (Task 2)
2. **The first "Compare" tap in a list row**: "Compare (1/3)" appears at the far end of a swipeable row and must come into view by itself. (Task 2)
3. **A short laptop window** (1366×657, 1280×800): today the list gets 0 px and can't be scrolled to. Rows must be reachable, also after tapping a pin, with a mouse that can't swipe. (Task 6)
4. **Keyboard users**: the focus ring must not be cut off inside a swipeable row. (Tasks 1 and 2)
5. **"cozy" and "cosy" in search** must find the same venues whichever way the venue spells it. (Task 5)

---

### Task 1: One choice chip

**Files:**
- Modify: `src/index.css` (`@theme`; quick chip ~2443; Filters chips ~4944; experience ~5586), `src/styles/primitives.css:14-35`, `src/components/ExploreHeader.css:19-47`, `src/components/ExplorePresentation.css:23-37`, `src/components/MapFirstHome.css:47-56,104-107`, `src/components/Map/MapTimeControls.css:1-7`, `src/main.jsx`
- Modify: `src/App.jsx:524-570,1475-1491`, `src/components/ExperienceFinder.jsx`, `src/components/FilterSheet.jsx:64-76`, `src/components/ChatWidget.jsx:482`, `src/components/Map/MapTimeControls.jsx:66-83`
- Delete: `src/styles/quick-pills.css` (all of it is replaced)
- Create: `e2e/one-look.spec.js`

**Interfaces:**
- Produces: `--color-warm-edge` in `@theme`; `.ss-chip.ss-chip--selectable` as the only chip look, its "on" state keyed on `aria-pressed="true"` alone; in the spec, `boot(page, baseURL)`, `look(locator)` → `{ background, edge, words, text, height, round, shadow }`, and the constants `CHIP_OFF`, `CHIP_ON`.

- [ ] **Step 1: Write the failing test** `every choice chip looks the same, on and off` in `e2e/one-look.spec.js`. At 390×844 and at 1280×1000 it collects `look()` of: the time menu (Now on, Lunch and Fine-tune off), the list's experience and quick chips before and after tapping one, "Clear experience", "Clear", Filters' quick picks on and off, Sunny's replies, and on a computer also Stays, Homes, Cosy and Sunny. Each must equal `CHIP_ON` = soft gold `rgb(254, 243, 199)`, edge `1px rgb(251, 191, 36)`, words `rgb(146, 64, 14)`, `14px/600`, 44, round, no shadow; or `CHIP_OFF` = white, `1px rgb(236, 230, 217)`, `rgb(15, 23, 42)`, and the same rest.
- [ ] **Step 2: Write the failing test** `a focused chip shows its whole ring`: tab to the first chip of `.ss-home-list-chips`; its box grown by outline width plus offset must lie inside the scroller's box.
- [ ] **Step 3: Run** `npx playwright test e2e/one-look.spec.js`. Expected: FAIL, listing today's different looks.
- [ ] **Step 4: Implement.** Put the values in the shared rule. Give the class to the experience buttons, "Clear experience", Stays/Homes and the time menu (dropping its inner 34 px `<span>` look); delete the colours, sizes, shadows and `--active` rules they had. `.ss-filter-chip--row` keeps its own look. The time menu's chips wrap at 320 px instead of poking out of the menu.
- [ ] **Step 5: Run** the spec plus `experience-finder`, `search-accessibility`, `sunny-chat`, `mobile-smoke`, `left-open`. Expected: PASS.
- [ ] **Step 6: Commit** "One choice chip on every screen".

### Task 2: Stays' choices in one row

**Files:**
- Modify: `src/components/StaySunPicker.jsx`, `src/App.jsx:386`, `src/index.css:5546-5554,5619-5633`
- Test: `e2e/one-look.spec.js`

**Interfaces:**
- Consumes: the chip from Task 1.
- Produces: `.ss-stay-row`, the swipeable row holding the sun moments, the date and "Compare (n/3)"; list rows' Compare is `ss-chip ss-chip--selectable ss-stay-compare-toggle`.

- [ ] **Step 1: Write the failing tests** at 390, 375 and 320 px: `Stays' choices share one row` (moments and date have the same top, the page doesn't scroll sideways); `the row shows there is more` (a chip is cut by the right edge, or the row's `mask-image` is not `none`); `Compare comes into view after the first pick` (tap a row's Compare, then `Compare (1/3)` lies inside the screen). At 1280×1000: `every Stays choice is visible without swiping`. Add Morning, Most sun, the date, Tomorrow and a row's Compare (off, on, and disabled after three) to Task 1's chip test.
- [ ] **Step 2: Run** them. Expected: FAIL (the date sits on a second row; square grey chips).
- [ ] **Step 3: Implement.** Moments, date and Compare in `.ss-stay-row`, `overflow-x: auto` on phones, wrapping from 1024 px. When `compareCount` goes from 0 to 1 the row scrolls itself to its end; nothing else scrolls. The dates stay a wrapping row below. Panel white with one warm line under it.
- [ ] **Step 4: Run** the spec plus `stay-compare-readability` and `experience-finder`. Expected: PASS.
- [ ] **Step 5: Commit** "Put Stays' choices in one row".

### Task 3: One switch

**Files:**
- Modify: `src/styles/primitives.css`, `src/components/HomeSheetMode.jsx`, `src/components/HomeSheetSummary.jsx`, `src/App.jsx:1471`, `src/components/OwnerDashboard.jsx:398-405,510-513`, `src/components/MapFirstHome.css:23-30,76-80`, `src/components/AfterDarkPanel.css:31-34`, `src/components/PartnerPreview.css:9-13,155-159`
- Test: `e2e/one-look.spec.js`

**Interfaces:**
- Produces: `.ss-switch` on the element that wraps the buttons; its colours are the variables `--ss-switch-track`, `--ss-switch-pill`, `--ss-switch-words`, `--ss-switch-on-words`, which After Dark sets. Chosen means `aria-pressed="true"` or `aria-selected="true"`.

- [ ] **Step 1: Write the failing tests.** `every switch looks the same`: the home switch on a phone (closed and open sheet) and on a computer, the manager's Today/Sun/Listing, and Edit/Guest view share track `rgb(246, 241, 230)`, a white pill, ink `14px/700` words and 44 px buttons. `After Dark fits inside its switch`: at 390, 375 and 320 px, in Sun and in After Dark, the label's text ends inside its own button. `After Dark keeps its gold pill`.
- [ ] **Step 2: Run** them. Expected: FAIL (gold on computers, black tabs, gold Edit, label past the edge).
- [ ] **Step 3: Implement** from today's phone switch. `HomeSheetMode` loses its `size` prop. The tabs and Edit/Guest view keep equal widths, and the view bar keeps its safe-area padding around the switch.
- [ ] **Step 4: Run** the spec plus `partner-preview`, `after-dark-panel`, `home-sheet-clause`. Expected: PASS.
- [ ] **Step 5: Commit** "One switch for the home sheet and the manager's tabs".

### Task 4: One set of buttons and lines

**Files:**
- Modify: `src/styles/primitives.css:37-57`, `src/components/VenueCard.jsx:367`, `src/components/VenueCard.css:84-85`, `src/components/StaySunPicker.jsx`, `src/components/HotelSunReport.jsx:241-246`, `src/styles/hotel-sun-report.css:30-35`, `src/components/TopBar.jsx` and `MapFirstTopBar.css` (weather card icons only), the row and section lines in `src/index.css`, `MapFirstHome.css` and `PartnerPreview.css:10`
- Test: `e2e/one-look.spec.js`

**Interfaces:**
- Consumes: `--color-warm-edge`.
- Produces: `.ss-action` is a pill; `--secondary` is white, warm edge, gold-brown words.

- [ ] **Step 1: Write the failing test** `main and second buttons look the same`: Filters' "Show n venues", Sunny's Send, "Get directions", "Visit property website" and the report's Share are ink, white words, fully round; "Website", the report's Back and Print, and "Compare (1/3)" are white, `1px rgb(236, 230, 217)`, words `rgb(146, 64, 14)`, fully round.
- [ ] **Step 2: Run** it. Expected: FAIL on the square corners and the ink words.
- [ ] **Step 3: Implement**, and set the lines between list rows, under the chip rows and under the manager's tabs to `--color-warm-rule`. "Show all" and the computer list's "Clear all" become the small action (`--tertiary`). Weather card icons go to 22 px so the windsock stays inside the card.
- [ ] **Step 4: Run** the spec plus `mobile-smoke`, `sun-report`, `weather-dismiss`. Expected: PASS.
- [ ] **Step 5: Commit** "One set of buttons and lines".

### Task 5: "Cosy"

**Files:**
- Create: `tagLabel` in `src/utils/partnerVenueControls.js`
- Modify: `src/utils/searchText.js`, `src/utils/discoveryExperience.js:12`, `src/data/demoVenues.js:29` (label only), `src/App.jsx:544,1482`, `src/components/HomeSheetSummary.jsx:15`, `src/components/OwnerDashboard.jsx:491,495`, `src/utils/partnerListing.js:100`
- Test: `src/utils/searchText.test.js`, `src/utils/partnerVenueControls.test.js`, `src/utils/partnerListing.test.js`, `e2e/one-look.spec.js`, `e2e/experience-finder.spec.js:231`

**Interfaces:**
- Produces: `tagLabel(tag: string): string`, what a person reads for a stored tag ("Cozy" → "Cosy", "Cozy Inside" → "Cosy Inside", anything else unchanged). Ids, stored tags and filter matching keep `Cozy` and `cozy-mode`.

- [ ] **Step 1: Write the failing tests.** `foldSearchText('Cozy Corner') === foldSearchText('Cosy Corner')`, and "cozy" finds a venue named "The Cosy Corner" and the other way round; "cozzy" isn't changed; `tagLabel` as above; `tagsSummary(['Cozy'])` says "Cosy"; in the browser, no visited screen's text contains "cozy".
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.** Only the whole word folds.
- [ ] **Step 4: Run** `npm test` and the spec. Expected: PASS.
- [ ] **Step 5: Commit** 'Say "Cosy" everywhere a person reads it'.

### Task 6: The list can always be reached on a laptop

**Files:**
- Modify: `src/components/MapFirstHome.css` (its 1024 px block), `src/App.jsx:1225,1356,1474-1476`
- Test: `e2e/one-look.spec.js`

- [ ] **Step 1: Write the failing tests** at 1366×657 and 1280×800: `the list can be reached with the mouse` (plain, and after "Sunny stays": wheel over the column until a venue row is fully on screen); `picking an experience shows its first result`; `the row of a chosen venue comes into view`.
- [ ] **Step 2: Run** them. Expected: FAIL (the list is 0 px high).
- [ ] **Step 3: Implement.** The left column scrolls when its content doesn't fit, the list keeps at least 240 px, `scroll-padding-top` clears the header, and the doubled paddings between the chip groups go, so there's 8 px between all of them. Choosing an experience, or a pin, scrolls the column to the results.
- [ ] **Step 4: Run** the spec plus `after-dark-panel` and `experience-finder`. Expected: PASS.
- [ ] **Step 5: Commit** "Keep the venue list within reach on laptops".

### Task 7: Check everything, open the pull request

- [ ] **Step 1:** `npm test`, `npm run build`, and the whole browser suite. Expected: all pass.
- [ ] **Step 2:** Before and after pictures of every touched screen at 390×844, 375×553, 320×568 and 1280×800. Compare each against the approved pictures.
- [ ] **Step 3:** Review the whole diff against `docs/agents/pr-review-checklist.md`.
- [ ] **Step 4:** Push, open the pull request to `main`, then check its preview at the same four sizes: no page errors, 0 axe violations, targets at least 44 px.
