# Sun and wind graphs

Every sun and wind graph uses the same parts, so a change in one place shows everywhere.

| Part | File | Used on |
| --- | --- | --- |
| Sun hill (full, `bare`, `mini`) | `src/components/SunWindowsGraph.jsx`, drawn from `src/utils/sunWindowsGraph.js` | List rows, venue cards, stays and rooms, booking demo, partner preview |
| Inputs for a day | `src/utils/dayGraph.js` | `dayModelSun` (the card's day model), `forecastSpans` (cloud and rain), `windRibbon` (list rows) |
| Time slider | `src/components/SunSlider.jsx`, coloured by `src/utils/sunSlider.js` | The top of a venue's or stay's card, and the manager's Sun tab |
| The card's day graph | `src/components/DaySun.jsx` | The card's own sun section, with its sentence, and the manager's Sun tab |
| Legend, compass | `src/components/graphs/GraphParts.jsx` | The sun hill, `src/components/WindToday.jsx` |
| Colours | `src/components/graphs/graphs.css` (`--ss-graph-*`), `src/utils/weatherScales.js` (wind and rain) | All of them |

What the sun hill says:
- **Gold**: direct sun the building model allows on a clear day.
- **Hatched, with a cloud or rain icon**: the same sun, hidden by today's forecast. Pass `weather` only for a day the
  forecast covers. It never changes a window, its times or the total.
- **Rooflines**: daylight with no direct sun, because buildings block it. The shapes are a picture, not the real skyline.
- **Dusk blue**: before sunrise and after sunset.

The card's wind section (`WindToday.jsx`) has no chart, at the owner's request: one reading with its hour slider, the day
in three parts, the best time to sit outside, and how sheltered the spot is in words (`shelterLine`). Sun moments give one
short answer each (`sunMomentAnswer`). Don't bring back the bars. A pub's or café's card passes `brief`: its best time is at
the top, so the section leaves the good times out and the shelter is one row that opens. Stays and the partner preview
show it all. The list row's wind ribbon uses the wind map's five bands.
Speeds at a venue are estimates from that forecast, so keep the "Estimate" stamp beside them.

Don't draw a new strip or gradient for sun or wind. Add a prop or a variant to these parts instead.

## The parts around the graphs

- `common/FeatureMedallion.jsx` is a clay icon in a round frame. With `on` it takes the glow its map pin has
  (`common/featureGlow.css`), so a lit fireplace looks the same on the map, the list row and the card. `on` is only for
  something switched on now; a listed amenity stays plain.
- `ScaleCard.jsx` is one reading on a labelled scale (UV, air, the sun rating). The words always say what the marker does.
- `OutdoorSun.jsx` is how a stay or property shows its outdoor space: `FacingDial`, sunrise and sunset, the sun graph, the
  sun rating (`SunRatingPill` in a row) and `SeasonBars`. The booking demo's cards, review and confirmation, a real
  hotel's sides and its sun report use its parts.
- The sun rating (`src/utils/outdoorSun.js`) is hours of direct sun on a clear day, in words: a little under 3 hours, good
  3 to 6, lots 6 or more. Show it with its hours. It is not the 0 to 100 reading, which guests never see.
- The card opens on `VenuePicture.jsx` (the clay scene, or a stay's building) behind its buttons, then `VenueAnswer.jsx`:
  the headline, one sun line and the time slider. Words come from `src/utils/venueAnswer.js` and `stayAnswer.js`. The
  slider is gold for direct sun, hatched where cloud or rain hides it, plain for shade and blue-grey after dark. It must not
  move while it is dragged, and the sun and moon must never touch the buttons.
- The manager's board (`PartnerToday.jsx`, words from `src/utils/partnerBoard.js`) opens on the same picture. Today is always
  about now; on the Sun tab the picture follows the slider. Its seating time is the same `goodTimes`, kept inside the
  venue's hours, and its side lanes are `SunSideLane.jsx`.
- `VenueGlance.jsx` comes next on the card: the best time outside, then tonight. Its best time repeats
  the wind section's, so change `goodTimes` in
  `src/utils/windToday.js`, never the tile.
