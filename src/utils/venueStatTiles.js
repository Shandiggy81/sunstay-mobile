import { feelsLikeIconName, forecastKindIconName } from './clayIcons.js';
import { sunStatText } from './venueSun.js';
import { windChip } from './venueConditionChips.js';
import { rainNowText, skyNow } from './skyNow.js';

// "Sun now: Rain now" reads oddly; rain and cloud are the sky, not the sun.
// Rain is worded by the sky-now verdict: "Raining" only with rain in the
// current reading, else "Rain likely · 95%".
function skyNowText(kind, forecast) {
  if (kind === 'cloud') return 'Cloudy';
  if (kind !== 'rain') return null;
  return rainNowText(skyNow(forecast)) ?? 'Rain likely';
}

/**
 * Display values from the same venue forecast and sheltered wind as the list:
 * sun now, wind here and feels-like in °C. `sunNow` (outdoorSunSummary)
 * replaces the forecast's "Sun now" cell when the card shows the venue's
 * building-shaded sun moments. There is no sun-score tile: guests see the
 * hour's condition in words (utils/sunCondition.js), never the 0–100 reading.
 */
export function venueStatTiles({ venue, weather, forecast, feelsLike, sunNow = null, microclimate = null }) {
  const wind = windChip(venue, weather, microclimate);
  const nowKind = sunNow ? sunNow.kind : forecast?.now?.kind;
  const skyText = skyNowText(nowKind, forecast);
  return [
    skyText
      ? { label: 'Right now', icon: forecastKindIconName(nowKind), value: skyText }
      : sunNow
      ? { label: 'Sun now', icon: forecastKindIconName(sunNow.kind), value: sunNow.statText }
      : { label: 'Sun now', icon: forecastKindIconName(forecast?.now?.kind), value: sunStatText(forecast) },
    { label: 'Wind here', icon: 'windsock', value: wind?.text ?? 'Unavailable', note: wind ? `${wind.kmh} km/h` : null },
    { label: 'Feels like', icon: feelsLikeIconName(feelsLike), value: Number.isFinite(feelsLike) ? `${Math.round(feelsLike)}°C` : '–' },
  ];
}
