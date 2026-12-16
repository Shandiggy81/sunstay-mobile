/**
 * The words in the small key beside Ask Sunny while Rain or Wind is on.
 *
 * The wind line is the header's own reading, so the two can't disagree. It is
 * always the wind now, whatever the time control says. The rain line explains
 * an empty map without claiming it's dry: the radar and the header use
 * different weather sources.
 */
import { describeWind } from './headerWeatherSummary.js';
import { presentWind } from './presentWind.js';
import { directionName } from './roomProfiles.js';
import { windOpacity } from './weatherLayers.js';

const NAMES = { rain: 'Rain radar', wind: 'Wind map' };
const BLANK = { state: 'info', title: null, detail: null, arrow: null, scale: false };
// Fainter than this, the streaks can't be seen against the streets.
const BARELY_VISIBLE = 0.1;

function windView(weather, zoom) {
    const { speedKmh, speedLabel } = presentWind(weather);
    const word = describeWind(speedKmh);
    const from = weather?.windDirection ?? weather?.wind?.deg;
    // Weather services often disagree about which way a calm wind blows, so an arrow could point against the streaks.
    const known = word != null && word !== 'Calm' && Number.isFinite(from);
    const words = known ? `${speedLabel} from the ${directionName(from).toLowerCase()}` : speedLabel;
    return {
        title: word ? `${word} now` : 'Wind now',
        detail: windOpacity(zoom) <= BARELY_VISIBLE ? 'Zoom out to see it.' : words,
        arrow: known ? (from + 180) % 360 : null,
    };
}

/**
 * @param {{ layer: 'rain' | 'wind' | null, status: string, weather: object | null, zoom?: number }} input
 * @returns {null | { layer: string, state: 'info' | 'loading' | 'problem', title: string | null, detail: string | null, arrow: number | null, scale: boolean }}
 *   `arrow` is where the wind is going, in degrees clockwise from north. `scale` asks for the rain colour bar.
 */
export function weatherLayerKey({ layer, status, weather, zoom }) {
    // A paused map has its own message, with the Resume map button in it.
    if (!layer || status === 'paused') return null;
    const name = NAMES[layer];
    if (status === 'unavailable') return { ...BLANK, layer, state: 'problem', title: `${name} isn't available right now` };
    if (status === 'failed') return { ...BLANK, layer, state: 'problem', title: `${name} didn't load`, detail: 'Turn it off and on to try again.' };
    if (layer === 'wind') return { ...BLANK, layer, ...windView(weather, zoom) };
    if (status !== 'ready') return { ...BLANK, layer, state: 'loading', title: 'Loading rain radar...' };
    return { ...BLANK, layer, detail: 'No colour means no rain.', scale: true };
}
