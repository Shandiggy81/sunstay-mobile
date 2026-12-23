# Sun and wind graphs

Every sun and wind graph uses the same parts, so a change in one place shows everywhere.

| Part | File | Used on |
| --- | --- | --- |
| Sun hill (full, `bare`, `mini`) | `src/components/SunWindowsGraph.jsx`, drawn from `src/utils/sunWindowsGraph.js` | List rows, venue cards, stays and rooms, booking demo, partner preview |
| Inputs for a day | `src/utils/dayGraph.js` | `dayModelSun` (the card's day model), `forecastSpans` (cloud and rain), `windRibbon` (list rows) |
| Wind chart, legend, wind scale, compass | `src/components/WindToday.jsx`, `src/components/graphs/GraphParts.jsx` | Venue cards, partner preview, the wind map's key |
| Colours | `src/components/graphs/graphs.css` (`--ss-graph-*`), `src/utils/weatherScales.js` (wind and rain) | All of them |

What the sun hill says:
- **Gold**: direct sun the building model allows on a clear day.
- **Hatched, with a cloud or rain icon**: the same sun, hidden by today's forecast. Pass `weather` only for a day the
  forecast covers. It never changes a window, its times or the total.
- **Rooflines**: daylight with no direct sun, because buildings block it. The shapes are a picture, not the real skyline.
- **Dusk blue**: before sunrise and after sunset.

Wind bars use the wind map's five bands. Dashed caps are gusts and the dashed line is the regional wind in the open.
Speeds at a venue are estimates from that forecast, so keep the "Estimate" stamp beside them.

Don't draw a new strip or gradient for sun or wind. Add a prop or a variant to these parts instead.
