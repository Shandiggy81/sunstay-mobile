# Tree shade pilot: ten venues

Offline test, January 2027. Nothing here is in the app, and nothing was written to Supabase.

**Question:** SunStay's sun times count buildings but not trees. Is open tree data good enough to add them?

**Corrected 2 January 2027:** six venues were first tested at pins that were 39 to 187 m out: Mr Tulk, Arbory
Afloat, The Boatbuilders Yard, The Retreat, The Espy and the Great Britain (now Harlow). They were run again at
the corrected pins, and some answers changed a lot. The earlier figures for those six shouldn't be used.

**Finding:** the tree data is usable, but the map pins aren't precise enough for it yet. Nine of the ten pins
sit inside the building. Moving 8 m, about the distance from a door to a footpath table, can change the
answer from no tree shade to shade all day. Seating positions have to come first.

## Results

Hours on a clear day. "Sun now" is what SunStay's engine gives today, with buildings only. "Behind trees" is the
part of that sun that passes through a tree at the pin; the range covers the pin and eight spots 8 m around it.

<!-- results:start -->
| Venue | Trees in 100 m | January: sun now | behind trees (range) | March: sun now | behind trees (range) | June: sun now | behind trees (range) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mr Tulk, CBD † | 47 | 12.5 h | 2.6 h (1.8–9.6) | 10.8 h | 0.5 h (0.2–8.5) | 5.6 h | 4.8 h (2.2–5.5) |
| Arbory Afloat, CBD | 25 | 14.5 h | 0.0 h (0.0–8.5) | 11.7 h | 5.8 h (0.8–10.6) | 7.4 h | 7.4 h (5.8–7.4) |
| Riverland Bar, CBD † | 27 | 14.5 h | 4.9 h (1.8–13.6) | 10.6 h | 0.9 h (0.7–10.6) | 3.8 h | 1.8 h (0.3–3.8) |
| The Boatbuilders Yard, South Wharf † | 23 | 12.8 h | 0.8 h (0.0–12.3) | 11.7 h | 0.0 h (0.0–11.2) | 9.4 h | 0.0 h (0.0–6.4) |
| Botanical Hotel, South Yarra † | 100 | 9.1 h | 0.0 h (0.0–0.0) | 8.0 h | 0.0 h (0.0–0.2) | 7.8 h | 2.9 h (0.9–4.4) |
| The Standard, Fitzroy † | 67 | 12.8 h | 2.3 h (0.4–11.9) | 9.8 h | 3.3 h (0.1–9.0) | 6.6 h | 0.8 h (0.0–6.6) |
| The Retreat Hotel, Brunswick † | 32 | 12.9 h | 0.8 h (0.1–1.6) | 11.7 h | 0.4 h (0.1–1.4) | 2.9 h | 0.1 h (0.0–1.1) |
| Union Hotel, Windsor † | 20 | 13.2 h | 0.0 h (0.0–13.2) | 11.2 h | 0.8 h (0.0–11.2) | 7.9 h | 1.8 h (0.0–7.9) |
| The Espy, St Kilda † | 59 | 12.3 h | 0.5 h (0.0–0.9) | 10.2 h | 0.0 h (0.0–0.0) | 5.7 h | 0.9 h (0.0–0.9) |
| Harlow, Richmond † | 48 | 9.7 h | 0.0 h (0.0–0.0) | 9.5 h | 0.3 h (0.0–0.9) | 8.9 h | 1.2 h (0.3–6.3) |
<!-- results:end -->

† The pin is inside the building. Dates: 9 January, 20 March and 21 June 2027.

- **Trees matter wherever you sit:** Mr Tulk in January and June, Riverland in January and Arbory Afloat in June.
  Every spot tested loses at least an hour.
- **Trees barely matter:** The Espy. No spot loses more than an hour on any of the three dates.
- **It depends on the seat:** the other six, most of all The Boatbuilders Yard, Union Hotel and The Standard.
  Arbory also swings widely in January and March.

## On-site check

For each venue, note whether these trees exist, where the outdoor seating is compared with the pin, and whether
the shade times look right. Times are for 9 January 2027 and hold for about a week either side.

<!-- checks:start -->
| Venue | Nearest trees to the pin | Tree shade predicted at the pin |
| --- | --- | --- |
| Mr Tulk | 10 m tall, 11 m north; 11 m tall, 20 m north-east; 17 m tall, 23 m west | 5:07pm–7:43pm |
| Arbory Afloat | 16 m tall, 15 m north-west; 15 m tall, 19 m north-east; 14 m tall, 30 m north-east | None over 15 minutes |
| Riverland Bar | 6 m tall, 8 m south-east; 13 m tall, 20 m south-west; 13 m tall, 26 m north | 6:48am–9:33am, 6:03pm–8:08pm |
| The Boatbuilders Yard | 8 m tall, 8 m south; 11 m tall, 13 m south-west; 5 m tall, 14 m south-east | 6:52am–7:27am |
| Botanical Hotel | 6 m tall, 23 m north-east; 15 m tall, 29 m north; 5 m tall, 33 m south-west | None over 15 minutes |
| The Standard | 8 m tall, 9 m north-west; 9 m tall, 18 m west; 8 m tall, 24 m south-east | 6:33am–7:12am, 6:07pm–7:43pm |
| The Retreat Hotel | 9 m tall, 20 m south; 9 m tall, 29 m west; 6 m tall, 31 m south | 7:05am–7:55am |
| Union Hotel | 5 m tall, 9 m north; 13 m tall, 47 m east; 11 m tall, 51 m east | None over 15 minutes |
| The Espy | 4 m tall, 32 m north-west; 15 m tall, 49 m east; 8 m tall, 50 m south-east | 7:54pm–8:24pm |
| Harlow | 6 m tall, 17 m north-east; 6 m tall, 17 m north; 5 m tall, 21 m south-east | None over 15 minutes |
<!-- checks:end -->

## Method

- Trees: [Vicmap Vegetation Tree Urban](https://discover.data.vic.gov.au/dataset/vicmap-vegetation-tree-urban-point),
  © State of Victoria, CC BY 4.0, within 100 m of each pin. Commercial use is allowed with that credit.
- Buildings: each venue's production `sun_horizon_deg`, through the app's own `outdoorSunDay`. For the six corrected
  venues it was worked out from production's buildings with the same method, at the new pin.
- Each tree is a cylinder of leaves from 30% of its height to the top, seen from 1.5 m above the ground.
- Code: `src/utils/treeShade.js` (tested) and `scripts/treeShadePilot.mjs`. Inputs: `scripts/data/tree-shade-pilot.json`.

## Limits

- **Age:** the records sampled used October 2019 photos and November 2017 heights.
- **Detection:** the publisher states 79% accuracy, with no human checking and known errors among dense trees.
- **Winter is overstated** where trees lose their leaves. Vicmap has no species. The City of Melbourne tree list does,
  for council trees only.
- **Crown base is assumed.** In January, changing 30% to 0% or 50% moved Riverland between 6.0 h and 3.8 h, The Espy
  between 0.7 h and 0.2 h, and The Boatbuilders Yard from 0.8 h to 0.6 h. The other seven didn't move.
- The building horizon stays at the pin for all nine spots, so the ranges show the effect of trees only.
- Suburban building heights are mostly a 6 m default, so "sun now" is an estimate at those venues.

## Before this could go in the app

1. Record a seating point for each venue, separate from the map pin.
2. Pass the on-site check.
3. Show tree shade as "dappled", never "no sun", and lower the confidence label.
4. Store trees or a per-venue tree horizon. That is a migration and needs the owner's approval.
