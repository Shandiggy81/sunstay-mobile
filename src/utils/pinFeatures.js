import { UPDATE_KINDS, currentAreaUpdates } from './areaUpdates.js';

/**
 * What a map pin shows: the reasons to go to a venue right now. Sun on the
 * outdoor area comes from the pin's own sun reading; everything else only from
 * a running right-now update (areaUpdates.js), never from a listing saying the
 * venue owns a fireplace or umbrellas.
 *
 * Listed in the order they lead a pin. `icon` is a clay pin image
 * (src/assets/clay/pins); `kinds` are the updates that count as the feature.
 */
export const PIN_FEATURES = Object.freeze([
    { key: 'fireplace', icon: 'fireplace', kinds: ['fireplace', 'firepit'] },
    { key: 'sun', icon: 'sun', kinds: [] },
    { key: 'heaters', icon: 'heater', kinds: ['heaters'] },
    { key: 'umbrellas', icon: 'umbrella', kinds: ['umbrellas'] },
    { key: 'shelter', icon: 'wind-sheltered', kinds: ['blinds'] },
    { key: 'aircon', icon: 'air-con', kinds: ['aircon'] },
].map(Object.freeze));

/** Clay pin images the features need, for the asset test. */
export const PIN_FEATURE_ICON_NAMES = Object.freeze(PIN_FEATURES.map(feature => feature.icon));

/** Pins draw this many side by side; the rest are counted on a "+1" chip and named in the label. */
export const PIN_FEATURES_SHOWN = 2;

/**
 * The features of one pin.
 * @param {{ inSun?: boolean, liveFeatures?: { areaUpdates?: object[] }|null, now?: number }} input
 *   inSun: the pin's own reading says direct sun, and the sun is up.
 * @returns {Array<{ key: string, icon: string, label: string|null }>} `label` is
 *   the update's words ("Heaters on"); null for the sun, which the pin's own label says.
 */
export function pinFeatures({ inSun = false, liveFeatures = null, now = Date.now() } = {}) {
    const running = currentAreaUpdates(liveFeatures?.areaUpdates, now);
    return PIN_FEATURES.flatMap(({ key, icon, kinds }) => {
        if (key === 'sun') return inSun ? [{ key, icon, label: null }] : [];
        const update = running.find(entry => kinds.includes(entry.kind));
        return update ? [{ key, icon, label: UPDATE_KINDS[update.kind].label }] : [];
    });
}

/** A short text that changes whenever a pin's features do. */
export function pinFeatureKey(features) {
    return (features ?? []).map(feature => `${feature.key}:${feature.label ?? ''}`).join('|');
}

/** Pins drawn on their own for venues with something switched on, even inside a cluster. */
export const MAX_LIVE_PINS = 24;

/**
 * Venue ids with a running update that are on the map now, so "Fireplace lit"
 * can be seen from city zoom and not only once the cluster has split.
 */
export function livePinIds(liveVenueFeatures, venueIds, now = Date.now(), limit = MAX_LIVE_PINS) {
    if (!liveVenueFeatures || !(venueIds instanceof Set)) return [];
    return Object.keys(liveVenueFeatures)
        .filter(id => venueIds.has(String(id)) && currentAreaUpdates(liveVenueFeatures[id]?.areaUpdates, now).length > 0)
        .slice(0, limit);
}
