# Tree shade pilot: ten venues

Offline test, January 2027. Nothing here is in the app, and nothing was written to Supabase.

**Question:** SunStay's sun times count buildings but not trees. Is open tree data good enough to add them?

**Finding:** the tree data is usable, but the map pins aren't precise enough for it yet. Seven of the ten pins
sit inside the building. Moving 8 m, about the distance from a door to a footpath table, can change the
answer from no tree shade to shade all day. Seating positions have to come first.

## Results

Hours on a clear day. "Sun now" is what SunStay's engine gives today, with buildings only. "Behind trees" is the
part of that sun that passes through a tree at the pin; the range covers the pin and eight spots 8 m around it.

<!-- results:start -->
| Venue | Trees in 100 m | January: sun now | behind trees (range) | March: sun now | behind trees (range) | June: sun now | behind trees (range) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mr Tulk, CBD | 42 | 7.0 h | 0.0 h (0.0–7.0) | 4.7 h | 2.5 h (0.7–4.7) | 3.0 h | 3.0 h (1.6–3.0) |
| Arbory Afloat, CBD | 15 | 13.5 h | 0.3 h (0.0–0.6) | 11.7 h | 0.0 h (0.0–0.4) | 5.4 h | 0.0 h (0.0–0.0) |
| Riverland Bar, CBD † | 27 | 14.5 h | 4.9 h (1.8–13.6) | 10.6 h | 0.9 h (0.7–10.6) | 3.8 h | 1.8 h (0.3–3.8) |
| The Boatbuilders Yard, South Wharf | 25 | 11.1 h | 0.0 h (0.0–0.0) | 10.7 h | 0.5 h (0.0–1.4) | 9.4 h | 0.3 h (0.0–0.8) |
| Botanical Hotel, South Yarra † | 100 | 9.1 h | 0.0 h (0.0–0.0) | 8.0 h | 0.0 h (0.0–0.2) | 7.8 h | 2.9 h (0.9–4.4) |
| The Standard, Fitzroy † | 67 | 12.8 h | 2.3 h (0.4–11.9) | 9.8 h | 3.3 h (0.1–9.0) | 6.6 h | 0.8 h (0.0–6.6) |
| The Retreat Hotel, Brunswick † | 43 | 13.1 h | 1.3 h (0.0–8.3) | 10.9 h | 0.8 h (0.5–5.8) | 7.8 h | 0.6 h (0.3–2.1) |
| Union Hotel, Windsor † | 20 | 13.2 h | 0.0 h (0.0–13.2) | 11.2 h | 0.8 h (0.0–11.2) | 7.9 h | 1.8 h (0.0–7.9) |
| The Espy, St Kilda † | 67 | 11.4 h | 0.2 h (0.2–2.2) | 11.2 h | 3.2 h (1.1–5.1) | 8.4 h | 3.1 h (1.9–6.2) |
| The Great Britain Hotel, Richmond † | 47 | 10.5 h | 0.0 h (0.0–2.8) | 9.4 h | 1.3 h (0.0–1.8) | 6.2 h | 0.4 h (0.0–1.1) |
<!-- results:end -->

† The pin is inside the building. Dates: 9 January, 20 March and 21 June 2027.

- **Trees matter wherever you sit:** Mr Tulk in winter, Riverland in summer, and The Espy in autumn and winter.
  Every spot tested loses at least an hour.
- **Trees barely matter:** Arbory Afloat and The Boatbuilders Yard. Arbory's pin is rounded to three decimal places,
  so it could be tens of metres out.
- **It depends on the seat:** the other five, most of all Union Hotel, The Standard and The Retreat.

## On-site check

For each venue, note whether these trees exist, where the outdoor seating is compared with the pin, and whether
the shade times look right. Times are for 9 January 2027 and hold for about a week either side.

<!-- checks:start -->
| Venue | Nearest trees to the pin | Tree shade predicted at the pin |
| --- | --- | --- |
| Mr Tulk | 7 m tall, 10 m north; 9 m tall, 25 m south-east; 9 m tall, 29 m north-west | None over 15 minutes |
| Arbory Afloat | 15 m tall, 33 m south; 10 m tall, 47 m south-west; 10 m tall, 51 m east | 8:22pm–8:37pm |
| Riverland Bar | 6 m tall, 8 m south-east; 13 m tall, 20 m south-west; 13 m tall, 26 m north | 6:48am–9:33am, 6:03pm–8:08pm |
| The Boatbuilders Yard | 10 m tall, 15 m south-west; 12 m tall, 29 m west; 11 m tall, 33 m north | None over 15 minutes |
| Botanical Hotel | 6 m tall, 23 m north-east; 15 m tall, 29 m north; 5 m tall, 33 m south-west | None over 15 minutes |
| The Standard | 8 m tall, 9 m north-west; 9 m tall, 18 m west; 8 m tall, 24 m south-east | 6:33am–7:12am, 6:07pm–7:43pm |
| The Retreat Hotel | 12 m tall, 11 m south-west; 12 m tall, 26 m north-west; 7 m tall, 27 m south-west | 6:36pm–7:51pm |
| Union Hotel | 5 m tall, 9 m north; 13 m tall, 47 m east; 11 m tall, 51 m east | None over 15 minutes |
| The Espy | 8 m tall, 11 m west; 10 m tall, 12 m north-west; 12 m tall, 17 m north | None over 15 minutes |
| The Great Britain Hotel | 11 m tall, 15 m north-east; 9 m tall, 30 m south; 6 m tall, 32 m south-east | None over 15 minutes |
<!-- checks:end -->

## Method

- Trees: [Vicmap Vegetation Tree Urban](https://discover.data.vic.gov.au/dataset/vicmap-vegetation-tree-urban-point),
  © State of Victoria, CC BY 4.0, within 100 m of each pin. Commercial use is allowed with that credit.
- Buildings: each venue's production `sun_horizon_deg`, through the app's own `outdoorSunDay`.
- Each tree is a cylinder of leaves from 30% of its height to the top, seen from 1.5 m above the ground.
- Code: `src/utils/treeShade.js` (tested) and `scripts/treeShadePilot.mjs`. Inputs: `scripts/data/tree-shade-pilot.json`.

## Limits

- **Age:** the records sampled used October 2019 photos and November 2017 heights.
- **Detection:** the publisher states 79% accuracy, with no human checking and known errors among dense trees.
- **Winter is overstated** where trees lose their leaves. Vicmap has no species. The City of Melbourne tree list does,
  for council trees only.
- **Crown base is assumed.** In January, changing 30% to 0% or 50% moved Riverland between 6.0 h and 3.8 h, and
  took The Retreat from 1.3 h to none. The other eight moved by 0.1 h or less.
- The building horizon stays at the pin for all nine spots, so the ranges show the effect of trees only.
- Suburban building heights are mostly a 6 m default, so "sun now" is an estimate at those venues.

## Before this could go in the app

1. Record a seating point for each venue, separate from the map pin.
2. Pass the on-site check.
3. Show tree shade as "dappled", never "no sun", and lower the confidence label.
4. Store trees or a per-venue tree horizon. That is a migration and needs the owner's approval.
