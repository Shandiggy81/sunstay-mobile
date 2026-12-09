import { angularDifference } from './balconySunEngine.js';

const normalise = degrees => ((degrees % 360) + 360) % 360;

/**
 * How a side of the building sits to the wind, from the way it faces alone.
 * An estimate: it knows nothing about neighbours, height or balcony screens.
 *
 * @param {number} facing bearing the side faces, degrees from north
 * @param {number|null} windFrom bearing the wind blows from
 * @returns {null | { key: 'facing'|'side-on'|'sheltered', text: string }}
 */
export function sideWind(facing, windFrom) {
    if (!Number.isFinite(facing) || !Number.isFinite(windFrom)) return null;
    const gap = angularDifference(normalise(facing), normalise(windFrom));
    if (gap <= 50) return { key: 'facing', text: 'Faces the wind' };
    if (gap >= 130) return { key: 'sheltered', text: 'Sheltered side' };
    return { key: 'side-on', text: 'Side-on to the wind' };
}

const WIND_FROM = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const sideName = side => (/\bside$/i.test(side?.title ?? '') ? `the ${side.title.toLowerCase()}` : side?.title ?? '');
const listOf = names => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * The stay card's one wind line, in place of a wind word on every side:
 * "Wind from the south, 7 km/h in the open. Going by the way each side faces,
 * the north side is sheltered and the south side faces it." Side-on sides go
 * unnamed. An estimate, like sideWind: it knows the facing alone.
 *
 * @param {Array<{ title: string, bearing: number }>} sides the modelled building sides
 * @param {{ from?: number|null, kmh?: number|null }|null} wind the open-air wind now
 * @returns {string|null} null without a wind direction or sides
 */
export function sidesWindLine(sides, wind) {
    const from = Number(wind?.from);
    if (!Array.isArray(sides) || sides.length === 0 || wind?.from == null || !Number.isFinite(from)) return null;
    const kmh = Number(wind?.kmh);
    const head = `Wind from the ${WIND_FROM[Math.round(normalise(from) / 45) % 8]}`
        + `${wind?.kmh != null && Number.isFinite(kmh) ? `, ${Math.round(kmh)} km/h in the open` : ''}.`;
    const named = key => sides.filter(side => sideWind(side.bearing, from)?.key === key).map(sideName).filter(Boolean);
    const sheltered = named('sheltered');
    const facing = named('facing');
    const clauses = [
        sheltered.length ? `${listOf(sheltered)} ${sheltered.length > 1 ? 'are' : 'is'} sheltered` : null,
        facing.length ? `${listOf(facing)} ${facing.length > 1 ? 'face' : 'faces'} it` : null,
    ].filter(Boolean);
    if (!clauses.length) return `${head} Every side sits side-on to it.`;
    return `${head} Going by the way each side faces, ${clauses.join(' and ')}.`;
}
