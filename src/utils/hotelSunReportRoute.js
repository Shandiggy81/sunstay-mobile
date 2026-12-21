import { checkIsAccommodation } from './accommodation.js';
import { propertyTypeCategory } from './propertyTypes.js';

export function readHotelSunReportId(search) {
  return new URLSearchParams(search).get('report')?.trim() || null;
}

export function reportDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function readHotelSunReportRoute(search) {
  const id = readHotelSunReportId(search);
  const date = id ? reportDateKey(new URLSearchParams(search).get('reportDate')) : null;
  return { id, date };
}

/** Preserve the app's other URL state when opening, closing or sharing a report. */
export function hotelSunReportUrl(href, venueId, date = null) {
  const url = new URL(href);
  const id = venueId == null ? '' : String(venueId).trim();
  const reportDate = id ? reportDateKey(date) : null;
  if (id) url.searchParams.set('report', id);
  else url.searchParams.delete('report');
  if (reportDate) url.searchParams.set('reportDate', reportDate);
  else url.searchParams.delete('reportDate');
  return url.toString();
}

export function canShowHotelSunReport(venue) {
  return checkIsAccommodation(venue) && propertyTypeCategory(venue?.typeCategory) !== 'Residential';
}

export function findHotelSunReportVenue(venues, id) {
  if (id == null) return null;
  return venues.find(venue => String(venue.id) === id && canShowHotelSunReport(venue)) ?? null;
}
