/**
 * The frame the venue card's day graphs share: the sun hill ("Today outside",
 * outsideHill.js) and the wind graph (windDay.js). Both put an hour at the same
 * place on the same axis, with the same nights, labels and marker, so the two
 * graphs line up and move together. Geometry only.
 */

// The same box as SunWindowsGraph's hill (sunWindowsGraph.js), so the day graphs draw alike.
export const DAY_CHART_WIDTH = 360;
export const DAY_CHART_BASELINE = 104;
// The tallest curve tops out here, leaving room above for a clay icon and the pill.
export const DAY_CHART_PEAK = 68;
// Weather icons and time labels sit on every third hour, as on the old dot strip.
const LABEL_EVERY = 3;
// A rough pill width at 12px bold, to keep the marker's pill inside the box.
const PILL_CHAR_WIDTH = 7;
const PILL_PADDING = 18;

export const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const round = value => Math.round(value * 10) / 10;

/**
 * The model's whole-hour lanes and where an hour sits across the box.
 * @param {{ lanes?: Array<{ hour: number }> }|null} model an outsideToday() model
 * @returns {null | { lanes: object[], first: number, hours: number, x: (hour: number) => number }}
 */
export function dayAxis(model) {
    const lanes = Array.isArray(model?.lanes) ? model.lanes.filter(lane => Number.isInteger(lane?.hour)) : [];
    if (!lanes.length) return null;
    const first = lanes[0].hour;
    const hours = lanes.at(-1).hour + 1 - first;
    return { lanes, first, hours, x: hour => round(clamp((hour - first) / hours, 0, 1) * DAY_CHART_WIDTH) };
}

/**
 * Merges consecutive lanes that pass `test` into [x0, x1] runs on the axis.
 * @returns {Array<{ x0: number, x1: number, first: object, last: object, kind: unknown }>}
 */
export function runs(lanes, test, x) {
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
 * An open line through the nodes (x rising), as a monotone cubic
 * (Fritsch–Carlson): smooth over a crest, but it never rises above or dips
 * below the heights it passes through, so a flat hour stays flat.
 * @param {Array<{ x: number, y: number }>} nodes
 */
export function smoothLine(nodes) {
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
    return path;
}

/** The same curve closed into an area, for nodes that start and end on the baseline. */
export const smoothArea = nodes => `${smoothLine(nodes)} Z`;

/** Sunrise and sunset as local decimal hours, when the model has both in the right order. */
export function sunTimes(model) {
    const sunrise = finite(model?.sunriseHour);
    const sunset = finite(model?.sunsetHour);
    return { sunrise, sunset, hasSunTimes: sunrise != null && sunset != null && sunset > sunrise };
}

/**
 * The dark night spans: before sunrise and after sunset, or the night lanes
 * when the model has no sun times.
 * @returns {Array<{ x0: number, x1: number }>}
 */
export function dayNights(model, { lanes, first, hours, x }) {
    const { sunrise, sunset, hasSunTimes } = sunTimes(model);
    return hasSunTimes
        ? [
            ...(sunrise > first ? [{ x0: 0, x1: x(sunrise) }] : []),
            ...(sunset < first + hours ? [{ x0: x(sunset), x1: DAY_CHART_WIDTH }] : []),
        ].filter(night => night.x1 > night.x0)
        : runs(lanes, lane => (lane.sky === 'night' ? 'night' : null), x).map(({ x0, x1 }) => ({ x0, x1 }));
}

/** What the spans leave across the box: the daytime between the nights, say. */
export function spansBetween(spans) {
    const out = [];
    let at = 0;
    for (const { x0, x1 } of [...spans].sort((a, b) => a.x0 - b.x0)) {
        if (x0 > at) out.push({ x0: at, x1: x0 });
        at = Math.max(at, x1);
    }
    if (at < DAY_CHART_WIDTH) out.push({ x0: at, x1: DAY_CHART_WIDTH });
    return out;
}

/** The lanes on every third hour, where icons and time labels go, and the time labels. */
export function dayTicks({ lanes, x }) {
    const labelled = lanes.filter(lane => lane.hour % LABEL_EVERY === 0);
    return { labelled, ticks: labelled.map(lane => ({ hour: lane.hour, x: x(lane.hour + 0.5), label: lane.label })) };
}

/**
 * The marker on the chosen hour's centre, where the slider puts it, and its
 * pill, kept inside the box.
 * @param {{ marker?: number }} model
 * @param {string} label
 */
export function dayMarker(model, label) {
    const x = round(clamp(finite(model?.marker) ?? 0, 0, 1) * DAY_CHART_WIDTH);
    const half = (label.length * PILL_CHAR_WIDTH + PILL_PADDING) / 2;
    return { x, labelX: round(clamp(x, half, DAY_CHART_WIDTH - half)), label };
}
