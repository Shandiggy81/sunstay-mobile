import { PART_SUN_FRACTION } from './microclimate.js';
import { skyPillWord } from './skyNow.js';

// The same box as SunWindowsGraph's hill (sunWindowsGraph.js), so both draw alike.
export const HILL_WIDTH = 360;
export const HILL_BASELINE = 104;
// The tallest hill tops out here, leaving room above for the clay sun and the Now pill.
const PEAK_HEIGHT = 68;
// Weather icons and time labels sit on every third hour, as on the old dot strip.
const LABEL_EVERY = 3;
// A rough pill width at 12px bold, to keep the marker's pill inside the box.
const PILL_CHAR_WIDTH = 7;
const PILL_PADDING = 18;

const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const round = value => Math.round(value * 10) / 10;

const SKY_ICON = Object.freeze({ sun: 'sun', cloud: 'cloud', rain: 'rain', night: 'night' });

/**
 * Merges consecutive lanes that pass `test` into [x0, x1] runs on the axis.
 * @returns {Array<{ x0: number, x1: number, first: object, last: object }>}
 */
function runs(lanes, test, x) {
    const out = [];
    for (const lane of lanes) {
        if (!test(lane)) continue;
        const last = out.at(-1);
        if (last && last.last.hour === lane.hour - 1 && last.kind === test(lane)) {
            last.x1 = x(lane.hour + 1);
            last.last = lane;
        } else {
            out.push({ x0: x(lane.hour), x1: x(lane.hour + 1), first: lane, last: lane, kind: test(lane) });
        }
    }
    return out;
}

/**
 * A closed area through the nodes (x rising), as a monotone cubic
 * (Fritsch–Carlson): smooth over the crest, but it never rises above or dips
 * below the heights it passes through, so a flat hour stays on the baseline.
 * @param {Array<{ x: number, y: number }>} nodes
 */
function smoothArea(nodes) {
    const n = nodes.length;
    const dx = [];
    const slope = [];
    for (let i = 0; i < n - 1; i += 1) {
        dx.push(nodes[i + 1].x - nodes[i].x);
        slope.push(dx[i] > 0 ? (nodes[i + 1].y - nodes[i].y) / dx[i] : 0);
    }
    const tangent = nodes.map((_, i) => {
        if (i === 0) return slope[0];
        if (i === n - 1) return slope[n - 2];
        return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
    });
    for (let i = 0; i < n - 1; i += 1) {
        if (slope[i] === 0) { tangent[i] = 0; tangent[i + 1] = 0; continue; }
        const a = tangent[i] / slope[i];
        const b = tangent[i + 1] / slope[i];
        const length = Math.hypot(a, b);
        if (length > 3) {
            tangent[i] = (3 / length) * a * slope[i];
            tangent[i + 1] = (3 / length) * b * slope[i];
        }
    }
    let path = `M ${nodes[0].x} ${nodes[0].y}`;
    for (let i = 0; i < n - 1; i += 1) {
        const third = dx[i] / 3;
        path += ` C ${round(nodes[i].x + third)} ${round(nodes[i].y + tangent[i] * third)}`
            + ` ${round(nodes[i + 1].x - third)} ${round(nodes[i + 1].y - tangent[i + 1] * third)} ${nodes[i + 1].x} ${nodes[i + 1].y}`;
    }
    return `${path} Z`;
}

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
    const lanes = Array.isArray(model?.lanes) ? model.lanes.filter(lane => Number.isInteger(lane?.hour)) : [];
    if (!lanes.length) return null;
    const first = lanes[0].hour;
    const hours = lanes.at(-1).hour + 1 - first;
    const x = hour => round(clamp((hour - first) / hours, 0, 1) * HILL_WIDTH);

    const sunrise = finite(model.sunriseHour);
    const sunset = finite(model.sunsetHour);
    const hasSunTimes = sunrise != null && sunset != null && sunset > sunrise;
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
        return { lane, x: x(lane.hour + 0.5), value, y: round(HILL_BASELINE - value * PEAK_HEIGHT) };
    });
    const sunny = points.filter(point => point.value > 0.01);

    const path = sunny.length ? smoothArea([{ x: 0, y: HILL_BASELINE }, ...points, { x: HILL_WIDTH, y: HILL_BASELINE }]) : null;

    const top = sunny.reduce((best, point) => (best === null || point.value > best.value ? point : best), null);
    const peak = top ? { x: top.x, y: top.y, icon: blockedKind(top.lane) ?? 'sun' } : null;

    const blocked = runs(lanes, blockedKind, x).map(({ x0, x1, kind }) => ({ x0, x1, kind }));
    const nights = hasSunTimes
        ? [
            ...(sunrise > first ? [{ x0: 0, x1: x(sunrise) }] : []),
            ...(sunset < first + hours ? [{ x0: x(sunset), x1: HILL_WIDTH }] : []),
        ].filter(night => night.x1 > night.x0)
        : runs(lanes, lane => (lane.sky === 'night' ? 'night' : null), x).map(({ x0, x1 }) => ({ x0, x1 }));

    const labelled = lanes.filter(lane => lane.hour % LABEL_EVERY === 0);
    const icons = labelled
        .filter(lane => SKY_ICON[lane.sky])
        .map(lane => ({ hour: lane.hour, x: x(lane.hour + 0.5), icon: SKY_ICON[lane.sky] }));
    const ticks = labelled.map(lane => ({ hour: lane.hour, x: x(lane.hour + 0.5), label: lane.label }));

    // The marker: the chosen hour's centre, where the slider and the wind bars put it.
    const chosen = lanes.find(lane => lane.hour === model.selectedHour) ?? null;
    const markerX = round(clamp(finite(model.marker) ?? 0, 0, 1) * HILL_WIDTH);
    const word = model.isNow ? skyPillWord(sky) : null;
    // As on SunWindowsGraph's pill: rain is always said, cloud only when it hides sun this spot would get.
    const blockedWord = word && (sky?.kind === 'rain' || (chosen && sunShare(chosen) > 0)) ? word : null;
    const label = model.isNow ? (blockedWord ? `Now · ${blockedWord}` : 'Now') : (chosen?.label ?? model.timeLabel ?? '');
    const half = (label.length * PILL_CHAR_WIDTH + PILL_PADDING) / 2;
    const marker = {
        x: markerX,
        labelX: round(clamp(markerX, half, HILL_WIDTH - half)),
        label,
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
