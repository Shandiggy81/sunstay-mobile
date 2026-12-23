// Stands in for the lazy VenueMap chunk. This build has no Mapbox token, so the real one can only
// report that Rain and Wind aren't available; this reports a layer that has loaded.
const READY_MAP = `
const times = { rain: new Date(${Date.parse('2026-10-18T23:50:00Z')}), wind: new Date(${Date.parse('2026-10-19T00:00:00Z')}) };
const shown = { rain: { layer: 'rain', at: times.rain }, wind: { layer: 'wind', at: times.wind } };
export default function ReadyMap({ weatherLayer, onWeatherLayerChange, onWeatherLayerStatus, onWeatherLayerTime }) {
  // What the real map does when the phone takes its graphics away: keep Rain, say so again.
  window.pauseMap = () => onWeatherLayerChange('rain');
  setTimeout(() => { onWeatherLayerStatus('ready'); onWeatherLayerTime(shown[weatherLayer] ?? null); });
  return null;
}`;

export const useReadyMap = page => page.route(/\/assets\/VenueMap-[^/]+\.js$/, route => route.fulfill({ contentType: 'text/javascript', body: READY_MAP }));
