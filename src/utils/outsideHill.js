import { PART_SUN_FRACTION } from './microclimate.js';
import { skyPillWord } from './skyNow.js';
import {
    DAY_CHART_BASELINE, DAY_CHART_PEAK, DAY_CHART_WIDTH,
    dayAxis, dayMarker, dayNights, dayTicks, finite, round, runs, smoothArea, sunTimes,
} from './dayChart.js';

// The hill's box is the day charts' shared box (dayChart.js).
export const HILL_WIDTH = DAY_CHART_WIDTH;
export const HILL_BASELINE = DAY_CHART_BASELINE;

const SKY_ICON = Object.freeze({ sun: 'sun', cloud: 'cloud', rain: 'rain', night: 'night' });

/**
 * The venue card's day graph, "Today outside": a hill whose height is how much
 * of each hour this spot is in direct sun, shaped by the sun rising and
 * setting. It reads the same hours as the card's words (outsideToday.js), so it
 * never rises in an hour the verdict calls shade. Hours whose sky blocks the
 * sun (rain or cloud) are returned so the hill can turn pale there; night sits
 * before sunrise and after sunset. Weather icons and time labels fall on every
 * third hour, and the marker sits on the chosen hour, where the wind bars and
 * the slider put it. Geometry only, in a HILL_WIDTH × HILL_BASELINE box.
 *
 * @param {ReturnType<typeof import('./outsideToday.js').outsideToday>} model
 * @param {{ sky?: ReturnType<typeof import('./skyNow.js').skyNow>|null }} [options]
 *   today's sky-now verdict, so the Now pill says "raining", "rain likely" or "cloudy" like the other sun graphs
 * @returns {null | {
 *   width: number, baseline: number,
 *   path: string|null,
 *   columns: Array<{ hour: number, x0: number, x1: number }>,
 *   blocked: Array<{ x0: number, x1: number, kind: 'rain'|'cloud' }>,
 *   nights: Array<{ x0: number, x1: number }>,
 *   peak: null | { x: number, y: number, icon: 'sun'|'cloud'|'rain' },
 *   icons: Array<{ hour: number, x: number, icon: 'sun'|'cloud'|'rain'|'night' }>,
 *   ticks: Array<{ hour: number, x: number, label: string }>,
 *   marker: { x: number, labelX: number, label: string, blocked: boolean },
 *   legend: Array<{ key: 'sun'|'clear-sky'|'shade'|'night', label: string }>,
 * }} null without lanes to draw
 */
export function outsideHill(model, { sky = null } = {}) {
    const axis = dayAxis(model);
    if (!axis) return null;
    const { lanes, x } = axis;

    const { sunrise, sunset, hasSunTimes } = sunTimes(model);
    // The sun's climb and fall: zero at sunrise and sunset, highest in between.
    const climb = hour => (hasSunTimes ? Math.max(0, Math.sin(Math.PI * (hour - sunrise) / (sunset - sunrise))) : 1);
    const daylight = lane => lane.sky !== 'night';
    // Below the part-sun share the card's words say shade, so the hill stays flat there too.
    const sunShare = lane => {
        const share = finite(lane.share);
        return daylight(lane) && share != null && share >= PART_SUN_FRACTION ? Math.min(1, share) : 0;
    };
    const blockedKind = lane => (daylight(lane) && (lane.sky === 'rain' || lane.sky === 'cloud') ? lane.sky : null);

    const points = lanes.map(lane => {
        const value = sunShare(lane) * climb(lane.hour + 0.5);
        return { lane, x: x(lane.hour + 0.5), value, y: round(HILL_BASELINE - value * DAY_CHART_PEAK) };
    });
    const sunny = points.filter(point => point.value > 0.01);

    const path = sunny.length ? smoothArea([{ x: 0, y: HILL_BASELINE }, ...points, { x: HILL_WIDTH, y: HILL_BASELINE }]) : null;

    const top = sunny.reduce((best, point) => (best === null || point.value > best.value ? point : best), null);
    const peak = top ? { x: top.x, y: top.y, icon: blockedKind(top.lane) ?? 'sun' } : null;

    const blocked = runs(lanes, blockedKind, x).map(({ x0, x1, kind }) => ({ x0, x1, kind }));
    const nights = dayNights(model, axis);

    const { labelled, ticks } = dayTicks(axis);
    const icons = labelled
        .filter(lane => SKY_ICON[lane.sky])
        .map(lane => ({ hour: lane.hour, x: x(lane.hour + 0.5), icon: SKY_ICON[lane.sky] }));

    // The marker: the chosen hour's centre, where the slider and the wind bars put it.
    const chosen = lanes.find(lane => lane.hour === model.selectedHour) ?? null;
    const word = model.isNow ? skyPillWord(sky) : null;
    // As on SunWindowsGraph's pill: rain is always said, cloud only when it hides sun this spot would get.
    const blockedWord = word && (sky?.kind === 'rain' || (chosen && sunShare(chosen) > 0)) ? word : null;
    const label = model.isNow ? (blockedWord ? `Now · ${blockedWord}` : 'Now') : (chosen?.label ?? model.timeLabel ?? '');
    const marker = {
        ...dayMarker(model, label),
        blocked: Boolean(blockedWord) || Boolean(chosen && blockedKind(chosen)),
    };

    const shownSun = sunny.some(point => !blockedKind(point.lane));
    const shownClearSky = sunny.some(point => blockedKind(point.lane));
    const shownShade = lanes.some(lane => daylight(lane) && lane.sky !== 'unknown' && sunShare(lane) === 0);
    const legend = [
        shownSun ? { key: 'sun', label: 'Direct sun' } : null,
        shownClearSky ? { key: 'clear-sky', label: 'Clear-sky sun' } : null,
        shownShade ? { key: 'shade', label: 'Shade' } : null,
        nights.length ? { key: 'night', label: 'Night' } : null,
    ].filter(Boolean);

    return {
        width: HILL_WIDTH,
        baseline: HILL_BASELINE,
        path,
        columns: lanes.map(lane => ({ hour: lane.hour, x0: x(lane.hour), x1: x(lane.hour + 1) })),
        blocked,
        nights,
        peak,
        icons,
        ticks,
        marker,
        legend,
    };
}
