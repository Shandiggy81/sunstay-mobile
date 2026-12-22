# After Dark: wider reach, suburb, access and one row per show

Local mobile Chromium at Monday 19 October 2026, 3pm Melbourne time, with fictional events in
Ticketmaster's Discovery v2 shape and fixture weather. Every outside request is answered by a fixture
or blocked: no live Ticketmaster, Supabase or Open-Meteo calls. Before is `main` at `64655a6`; after
is this branch. Both builds use the browser tests' fake Supabase address.

| View | Screenshot |
| --- | --- |
| Nearby list, 390×844 | [list-390.png](list-390.png) |
| Nearby list, 320×568 | [list-320.png](list-320.png) |
| Wider Melbourne (after only), 390 and 320 | [wider.png](wider.png) |
| Nothing listed tonight, 390×844 | [empty-390.png](empty-390.png) |

The panel images are taken with the viewport grown to fit the whole list, so the footer shows.

## What the fixture tests

- **A VIP package listed before the show.** Before: the package row replaces the show, as "The
  Clockmaker (VIP Package)" from $250. After: "The Clockmaker" from $45.
- **Two different 10:30pm shows in one room** ("Laughs Lab Late Show" and "Laughs Lab Showcase").
  Before: merged into one row, so the Showcase disappears. After: two rows.
- **Venue suburb and access text supplied by the listing.** After: "Athenaeum Theatre One,
  Melbourne" and an Access line in the listing's own words. "Melbourne Town Hall" doesn't repeat the
  suburb, and rows without these fields show neither.
- **Late times.** Before: "10:30pm" overruns the 56px time column into the category icon. After:
  when any time has minutes, every row in the list uses a 76px column.
- **Wider Melbourne.** One request at 10 km; shows further than a 30-minute walk say "6.0 km away".
  Going back to Nearby uses the saved answer.

axe-core 4.14 (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice) found 0 violations on
the nearby list, the wider list, the wider list filtered to Comedy, the empty state and the error
state, each at 390 and 320.
