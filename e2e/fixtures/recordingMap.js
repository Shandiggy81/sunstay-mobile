// Stands in for the lazy VenueMap chunk, which can't draw without a Mapbox token in this build.
// It keeps what the real map pins from the same props (venues it can place, narrowed to
// filteredVenueIds; see VenueMap's cluster source) and every fitVenues call, on window.mapLog.
const RECORDING_MAP = `
const log = window.mapLog ??= { visibleIds: [], filterKey: null, fits: [] };
const placeable = (v) => Number.isFinite(Number(v?.lat)) && Number.isFinite(Number(v?.lng))
  && v.lat !== null && v.lng !== null && v.lat !== '' && v.lng !== '';
const api = {
  fitVenues: (venues) => { log.fits.push((venues || []).map((v) => String(v.id))); },
};
const handle = new Proxy(api, { get: (target, key) => target[key] ?? (() => undefined) });
export default function RecordingMap({ ref, venues = [], filteredVenueIds, filterKey, focusVenues = null, selectedVenue, coveredLeft = 0, onVenueSelect }) {
  log.mounted = true;
  log.selectedId = selectedVenue ? String(selectedVenue.id) : null;
  log.coveredLeft = coveredLeft;
  // A tap on a venue's pin.
  window.tapPin = (id) => onVenueSelect(venues.find((v) => String(v.id) === id));
  log.focusIds = Array.isArray(focusVenues) ? focusVenues.map((v) => String(v.id)) : null;
  if (ref && typeof ref === 'object') ref.current = handle;
  else if (typeof ref === 'function') ref(handle);
  const ids = Array.isArray(filteredVenueIds) ? new Set(filteredVenueIds.map(String)) : null;
  log.visibleIds = venues.filter(placeable).filter((v) => !ids || ids.has(String(v.id))).map((v) => String(v.id));
  log.filterKey = filterKey ?? null;
  return null;
}`;

const MAP_CHUNK = /\/assets\/VenueMap-[^/]+\.js$/;
export const useRecordingMap = page => page.route(MAP_CHUNK, route => route.fulfill({ contentType: 'text/javascript', body: RECORDING_MAP }));

// The same stand-in, held back until release() is called: the map isn't there yet, as on a
// slow phone where the lazy map chunk arrives after the guest has used Ask Sunny.
export async function holdRecordingMap(page) {
  let release;
  const released = new Promise(resolve => { release = resolve; });
  await page.route(MAP_CHUNK, async route => {
    await released;
    await route.fulfill({ contentType: 'text/javascript', body: RECORDING_MAP });
  });
  return release;
}
