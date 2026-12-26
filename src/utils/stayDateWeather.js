import { reportDateKey } from './hotelSunReportRoute.js';
import { mapWeatherCode } from './weatherService.js';

export const MELBOURNE_CLIMATE_URL = 'https://www.bom.gov.au/climate/averages/tables/cw_086338.shtml';

// Public daily forecasts for Melbourne run about a week ahead (the Bureau's
// 7-day forecast). Past that, "Too early for a forecast" is true; inside it a
// forecast exists even when the app hasn't loaded that day (status 'later').
export const FORECAST_RANGE_DAYS = 7;

const dayNumber = key => Date.parse(`${key}T00:00:00Z`) / 86_400_000;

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
  // Needs no data: nobody has a daily forecast this far ahead.
  if (dayNumber(date) - dayNumber(today) > FORECAST_RANGE_DAYS) return { status: 'future' };
  if (loading && !weather) return { status: 'loading' };
  if (!weather || unavailable || weather.unavailable || weather.source !== 'open-meteo') return { status: 'unavailable' };
  const daily = weather.daily;
  const dates = Array.isArray(daily?.time) ? daily.time : [];
  const index = dates.indexOf(date);
  if (index < 0) {
    // Past the last day loaded (today and tomorrow, forecast_days 2): say when it will show.
    const last = dates.reduce((max, d) => reportDateKey(d) && d >= today && (!max || d > max) ? d : max, null);
    return last && date > last ? { status: 'later', leadDays: dayNumber(last) - dayNumber(today) } : { status: 'unavailable' };
  }
  const code = validNumber(daily.weather_code?.[index]);
  const condition = code == null ? null : mapWeatherCode(code).label;
  const min = validNumber(daily.temperature_2m_min?.[index]);
  const max = validNumber(daily.temperature_2m_max?.[index]);
  if (!condition || condition === 'Unknown' || min == null || max == null || min > max) return { status: 'unavailable' };
  return { status: 'forecast', condition, min: Math.round(min), max: Math.round(max) };
}

/**
 * What a guest reads for a stayDateWeather result: a short line and an
 * optional detail. `spot` is what the forecast isn't for. The hotel sun report and the booking demo both use it, so
 * a model, typical climate and a forecast never swap words.
 */
export function stayForecastText(result, spot = 'balcony') {
  switch (result?.status) {
    case 'forecast': return { text: `${result.condition} · ${result.min}–${result.max}°C`, detail: `Central Melbourne, whole day. Not a ${spot} forecast.` };
    case 'future': return { text: 'Too early for a forecast', detail: 'Check closer to the date.' };
    case 'later': {
      const lead = result.leadDays;
      return { text: 'No forecast shown yet', detail: !(lead > 0) ? 'It shows here on the day.'
        : `It shows here from ${lead === 1 ? 'the day' : `${lead} days`} before.` };
    }
    case 'loading': return { text: 'Checking the forecast…', detail: null };
    case 'past': return { text: 'No forecast for past dates', detail: null };
    case 'unsupported': return { text: 'No local forecast here yet', detail: null };
    default: return { text: 'Forecast unavailable', detail: 'No local forecast for this date right now.' };
  }
}

const monthName = new Intl.DateTimeFormat('en-AU', { month: 'long', timeZone: 'UTC' });

/** "Typical weather in July": the heading for the date's long-term averages, which are not a forecast. */
export function typicalMonthLabel(date) {
  return reportDateKey(date) ? `Typical weather in ${monthName.format(new Date(`${date}T00:00:00Z`))}` : 'Typical weather';
}
