import { reportDateKey } from './hotelSunReportRoute.js';
import { mapWeatherCode } from './weatherService.js';

export const MELBOURNE_CLIMATE_URL = 'https://www.bom.gov.au/climate/averages/tables/cw_086338.shtml';

// WeatherContext currently fetches one central Melbourne city forecast, not
// a venue-level or global forecast. Only market it as local near that point.
export function hasCentralMelbourneOutlook(venue) {
  const lat = Number(venue?.lat), lon = Number(venue?.lng);
  return Number.isFinite(lat) && Number.isFinite(lon)
    && Math.abs(lat + 37.8136) <= 0.05 && Math.abs(lon - 144.9631) <= 0.06
    && (venue.timeZone ?? venue.timezone ?? 'Australia/Melbourne') === 'Australia/Melbourne';
}

const WMO_CODES = new Set([0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]);
const validNumber = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function stayDateWeather({ venue, date, today, weather, unavailable, loading } = {}) {
  if (!hasCentralMelbourneOutlook(venue)) return { status: 'unsupported' };
  if (!reportDateKey(date) || !reportDateKey(today)) return { status: 'unavailable' };
  if (date < today) return { status: 'past' };
  if (loading && !weather) return { status: 'loading' };
  if (!weather || unavailable || weather.unavailable || weather.source !== 'open-meteo') return { status: 'unavailable' };
  const daily = weather.daily;
  const dates = Array.isArray(daily?.time) ? daily.time : [];
  const index = dates.indexOf(date);
  if (index < 0) return { status: dates.some(d => reportDateKey(d) && d >= today) && !dates.some(d => d > date) ? 'future' : 'unavailable' };
  const code = validNumber(daily.weather_code?.[index]);
  const condition = code == null ? null : mapWeatherCode(code).label;
  const min = validNumber(daily.temperature_2m_min?.[index]);
  const max = validNumber(daily.temperature_2m_max?.[index]);
  if (!condition || condition === 'Unknown' || min == null || max == null || min > max) return { status: 'unavailable' };
  return { status: 'forecast', condition, min: Math.round(min), max: Math.round(max) };
}
