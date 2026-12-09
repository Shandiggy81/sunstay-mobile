/** Day-axis geometry for the wind chart. */

export const DAY_CHART_WIDTH = 360;
const LABEL_EVERY = 3;

export const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const round = value => Math.round(value * 10) / 10;

/**
 * The model's whole-hour lanes and where an hour sits across the box.
 * @param {{ lanes?: Array<{ hour: number }> }|null} model an outsideToday() model
 * @returns {null | { lanes: object[], x: (hour: number) => number }}
 */
export function dayAxis(model) {
    const lanes = Array.isArray(model?.lanes) ? model.lanes.filter(lane => Number.isInteger(lane?.hour)) : [];
    if (!lanes.length) return null;
    const first = lanes[0].hour;
    const hours = lanes.at(-1).hour + 1 - first;
    return { lanes, x: hour => round(clamp((hour - first) / hours, 0, 1) * DAY_CHART_WIDTH) };
}

/** Time labels on every third hour, centred on the matching column. */
export function dayTicks({ lanes, x }) {
    return lanes.filter(lane => lane.hour % LABEL_EVERY === 0)
        .map(lane => ({ hour: lane.hour, x: x(lane.hour + 0.5), label: lane.label }));
}
