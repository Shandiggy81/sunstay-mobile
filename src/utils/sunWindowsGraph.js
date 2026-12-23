import { DEFAULT_TIME_ZONE, formatGuestDate, venueDayBounds } from './balconySunEngine.js';
import { venueTimeAt, venueTimeParts, venueUtcOffsetSeconds } from './venueTime.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WIDTH = 360;
const BASELINE = 104;
const BOTTOM = 116;
// Narrowest hill drawn (of the 360-unit axis), so a short window reads as a
// small mound rather than a spike: 80 minutes' width on a 6am–6pm axis. Only
// the drawing widens; times, positions and totals stay exact.
export const MIN_HILL_WIDTH = 40;
const SHADE_HEIGHT = 8;
// Shade slivers narrower than this (e.g. sunrise to the first window) are
// drawn flat; one thin roof alone reads as a spike.
const MIN_SHADE_WIDTH = 12;
// The clay icons stand on the hill at this size, and need this much of it to stand on.
const ICON_SIZE = 38;
const MIN_ICON_ROOM = 26;
const ZONED_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:\d{2})$/i;

// A date-only or unzoned wall clock is not an unambiguous window endpoint.
function instant(value) {
  if (value instanceof Date || typeof value === 'number') {
    const ms = new Date(value).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value !== 'string') return null;
  const match = ZONED_ISO.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, , zone] = match;
  const y = Number(year);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > days[Number(month) - 1]
    || Number(hour) > 23 || Number(minute) > 59 || Number(second ?? 0) > 59) return null;
  if (zone.toUpperCase() !== 'Z') {
    const [h, m] = zone.slice(1).split(':').map(Number);
    if (h > 23 || m > 59) return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function duration(milliseconds, spoken = false) {
  const hours = Math.floor(milliseconds / HOUR);
  const minutes = Math.floor((milliseconds % HOUR) / MINUTE);
  const seconds = (milliseconds % MINUTE) / 1000;
  const parts = [[hours, 'hour', 'h'], [minutes, 'minute', 'm'], [seconds, 'second', 's']]
    .filter(([amount]) => amount > 0)
    .map(([amount, unit, short]) => spoken ? `${amount} ${unit}${amount === 1 ? '' : 's'}` : `${amount}${short}`);
  return parts.join(' ') || (spoken ? '0 minutes' : '0m');
}

function offsetLabel(offset) {
  const sign = offset < 0 ? '−' : '+';
  const absolute = Math.abs(offset);
  const h = Math.floor(absolute / 3600);
  const m = Math.floor((absolute % 3600) / 60);
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

function clockFormatter(timezone) {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: timezone, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
  });
}

function clockLabel(ms, formatter, compact, offset = null) {
  const p = Object.fromEntries(formatter.formatToParts(new Date(ms)).map(part => [part.type, part.value]));
  const fraction = ((ms % 1000) + 1000) % 1000;
  const seconds = Number(p.second);
  const showSeconds = seconds > 0 || fraction > 0;
  const secondLabel = showSeconds ? `:${p.second}${fraction ? `.${String(fraction).padStart(3, '0').replace(/0+$/, '')}` : ''}` : '';
  const minuteLabel = compact && p.minute === '00' && !showSeconds ? '' : `:${p.minute}`;
  return `${p.hour}${minuteLabel}${secondLabel}${p.dayPeriod.toLowerCase()}${offset === null ? '' : ` (${offsetLabel(offset)})`}`;
}

function wholeHours(bounds, timezone, offsets) {
  const nominal = Date.parse(`${bounds.date}T00:00:00Z`);
  const values = new Set([+bounds.start, +bounds.end]);
  for (let hour = 0; hour < 24; hour++) {
    for (const offset of offsets) {
      const ms = nominal + hour * HOUR - offset * 1000;
      if (ms < +bounds.start || ms >= +bounds.end) continue;
      const p = venueTimeParts(ms, timezone);
      if (p.date === bounds.date && p.hour === hour && p.minute === 0 && p.second === 0) values.add(ms);
    }
  }
  return [...values].sort((a, b) => a - b);
}

function merge(windows) {
  const merged = [];
  for (const window of windows.sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = merged.at(-1);
    if (last && window.start <= last.end) last.end = Math.max(last.end, window.end);
    else merged.push({ ...window });
  }
  return merged;
}

const coordinate = number => Number(number.toFixed(6));
// A bell with a soft foot and a broad, round crown.
function hillPath(start, end, height) {
  const half = (end - start) / 2;
  const mid = start + half;
  const foot = half * 0.35;
  const crown = half * 0.65;
  const n = coordinate;
  return `M ${n(start)} ${BASELINE} C ${n(start + foot)} ${BASELINE} ${n(mid - crown)} ${n(BASELINE - height)} ${n(mid)} ${n(BASELINE - height)} C ${n(mid + crown)} ${n(BASELINE - height)} ${n(end - foot)} ${BASELINE} ${n(end)} ${BASELINE} L ${n(end)} ${BOTTOM} L ${n(start)} ${BOTTOM} Z`;
}

/** How high the hill stands at `x`: the same curve hillPath draws. */
function hillTopAt(x, start, end, height) {
  const half = (end - start) / 2;
  if (!(half > 0)) return BASELINE - height;
  const across = Math.min(1, Math.max(0, x <= start + half ? (x - start) / half : (end - x) / half));
  let low = 0, high = 1;
  for (let i = 0; i < 18; i++) {
    const t = (low + high) / 2;
    // The foot and crown controls sit 35% along, so across = 3(1-t)t(0.35) + t³ with both controls equal.
    const at = 3 * (1 - t) * (1 - t) * t * 0.35 + 3 * (1 - t) * t * t * 0.35 + t * t * t;
    if (at < across) low = t; else high = t;
  }
  const t = (low + high) / 2;
  return BASELINE - height * (3 * (1 - t) * t * t + t * t * t);
}

// Rooflines for daylight with no direct sun: buildings, not a grey bump. The
// shapes are a picture, never the venue's real skyline.
const ROOFS = [15, 24, 19, 31, 17, 26, 21, 13, 28, 18];
function skylinePath(start, end) {
  const n = coordinate;
  const count = Math.max(1, Math.round((end - start) / 13));
  const width = (end - start) / count;
  let path = `M ${n(start)} ${BOTTOM}`;
  for (let i = 0; i < count; i++) {
    const left = start + i * width;
    const top = BOTTOM - ROOFS[i % ROOFS.length];
    path += ` L ${n(left)} ${top + 2} Q ${n(left)} ${top} ${n(left + 2)} ${top} L ${n(left + width - 2)} ${top} Q ${n(left + width)} ${top} ${n(left + width)} ${top + 2}`;
  }
  return `${path} L ${n(end)} ${BOTTOM} Z`;
}

function bandPath(start, end) {
  const n = coordinate;
  return `M ${n(start)} ${BASELINE} L ${n(end)} ${BASELINE} L ${n(end)} ${BOTTOM} L ${n(start)} ${BOTTOM} Z`;
}

/**
 * Splits a gap at sunrise and sunset. Daylight parts are building shade
 * (rooflines, flat when very thin), the rest is night (a flat band). Without sun times the
 * gap stays one undifferentiated mound with `kind: null`.
 */
function gapSegments(start, end, daylight) {
  if (!daylight) return [{ xStart: start, xEnd: end, kind: null, path: hillPath(start, end, SHADE_HEIGHT) }];
  const cuts = [start, ...[daylight.start, daylight.end].filter(x => x > start && x < end).sort((a, b) => a - b), end];
  const segments = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    if (b <= a) continue;
    const middle = (a + b) / 2;
    const kind = middle >= daylight.start && middle <= daylight.end ? 'shade' : 'night';
    const buildings = kind === 'shade' && b - a >= MIN_SHADE_WIDTH;
    segments.push({ xStart: a, xEnd: b, kind, path: buildings ? skylinePath(a, b) : bandPath(a, b) });
  }
  return segments;
}

/** Forecast cloud and rain as instants on this axis, in order, with overlaps cut so nothing is counted twice. */
function weatherSpans(weather, start, end) {
  const spans = [];
  for (const span of Array.isArray(weather) ? weather : []) {
    const from = instant(span?.start), to = instant(span?.end);
    if (from === null || to === null || (span.kind !== 'cloud' && span.kind !== 'rain')) continue;
    spans.push({ start: Math.max(start, from), end: Math.min(end, to), kind: span.kind });
  }
  spans.sort((a, b) => a.start - b.start);
  let cursor = start;
  return spans.flatMap(span => {
    const from = Math.max(cursor, span.start);
    if (span.end <= from) return [];
    cursor = span.end;
    return [{ ...span, start: from }];
  });
}

/**
 * One window's hill split into the sun the forecast leaves and the parts it
 * hides, with the clay icon each part stands on the hill: the longest clear
 * part gets the sun and the longest hidden part its cloud or rain. When there
 * isn't room for both, one mixed icon says both.
 */
function hillWeather(window, spans, x) {
  const { start, end, hillStart, hillEnd, height } = window;
  const edge = ms => (ms <= start ? hillStart : ms >= end ? hillEnd : x(ms));
  const hidden = spans.filter(span => span.end > start && span.start < end)
    .map(span => ({ kind: span.kind, start: Math.max(start, span.start), end: Math.min(end, span.end) }))
    .map(span => ({ ...span, xStart: edge(span.start), xEnd: edge(span.end) }));
  const clear = [];
  let cursor = start;
  for (const span of [...hidden, { start: end, end }]) {
    if (span.start > cursor) clear.push({ xStart: edge(cursor), xEnd: edge(span.start) });
    cursor = Math.max(cursor, span.end);
  }
  const longest = parts => parts.reduce((best, part) => (!best || part.xEnd - part.xStart > best.xEnd - best.xStart ? part : best), null);
  const stand = (name, part) => {
    const at = (part.xStart + part.xEnd) / 2;
    return { name, x: at, y: hillTopAt(at, hillStart, hillEnd, height), size: ICON_SIZE };
  };
  const whole = { xStart: hillStart, xEnd: hillEnd };
  const sunPart = longest(clear), hiddenPart = longest(hidden);
  if (!hiddenPart) return { hidden, icons: [stand('sun', whole)] };
  if (!sunPart) return { hidden, icons: [stand(hiddenPart.kind, whole)] };
  const room = part => part.xEnd - part.xStart >= MIN_ICON_ROOM;
  if (room(sunPart) && room(hiddenPart)) return { hidden, icons: [stand('sun', sunPart), stand(hiddenPart.kind, hiddenPart)] };
  return { hidden, icons: [stand(hiddenPart.kind === 'rain' ? 'sun-shower' : 'sun-cloud', whole)] };
}

const hiddenBy = kinds => (kinds.size === 2 ? 'Cloud or rain' : kinds.has('rain') ? 'Rain' : 'Cloud');

/** What the colours in this graph mean: only the ones it uses. */
function graphLegend({ windows, gaps }) {
  const kinds = new Set(windows.flatMap(window => window.hidden.map(part => part.kind)));
  const allHidden = kinds.size > 0 && windows.every(window => window.icons.every(icon => icon.name === 'cloud' || icon.name === 'rain'));
  const visible = kind => gaps.some(gap => gap.kind === kind && gap.xEnd - gap.xStart >= MIN_SHADE_WIDTH);
  return [
    windows.length && !allHidden ? { key: 'sun', label: kinds.size ? 'Sun expected' : 'Direct sun' } : null,
    kinds.size ? { key: 'hidden', label: `${hiddenBy(kinds)} forecast` } : null,
    visible('shade') ? { key: 'shade', label: 'Building shade' } : null,
    visible('night') ? { key: 'night', label: 'After dark' } : null,
  ].filter(Boolean);
}

/**
 * Layout only: supplied engine windows are never recalculated or weather-adjusted.
 * Endpoints and returned times are instants (epoch ms); `date` is a venue date or
 * a zoned instant/Date. Totals cover exactly the windows displayed after clipping.
 * Millisecond durations retain seconds instead of independently rounding minutes.
 * Optional `sunrise`/`sunset` instants mark gaps in daylight as building shade
 * and the rest as night; unreadable values are ignored rather than guessed.
 * Each window's `hillStart`/`hillEnd` are drawing extents only (at least
 * MIN_HILL_WIDTH where neighbours allow); `xStart`/`xEnd` stay exact.
 * Optional `weather` spans ({ start, end, kind: 'cloud'|'rain' }) mark the parts
 * of each hill the forecast hides (`hidden`). They never change a window, its
 * times or the total, which stay the direct sun a clear day would give.
 */
export function layoutSunWindows({ windows = [], date, timezone = DEFAULT_TIME_ZONE, now, axisStart, axisEnd, sunrise, sunset, weather } = {}) {
  if (!Array.isArray(windows)) throw new RangeError('Sun windows must be an array.');
  if (typeof timezone !== 'string' || !timezone) throw new RangeError('Invalid venue timezone.');
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : instant(date);
  if (day === null || day === undefined) throw new RangeError('Invalid venue date.');
  const bounds = venueDayBounds(day, timezone);
  const startOfDay = +bounds.start;
  const endOfDay = +bounds.end;
  const offsets = new Set([startOfDay, Math.floor((startOfDay + endOfDay) / 2), endOfDay - 1]
    .map(ms => venueUtcOffsetSeconds(ms, timezone)));
  const hours = wholeHours(bounds, timezone, offsets);
  const formatter = clockFormatter(timezone);
  const ambiguous = ms => {
    const offset = venueUtcOffsetSeconds(ms, timezone);
    const p = venueTimeParts(ms, timezone);
    return [...offsets].some(other => {
      if (other === offset) return false;
      const q = venueTimeParts(ms + (offset - other) * 1000, timezone);
      return p.date === q.date && p.hour === q.hour && p.minute === q.minute && p.second === q.second;
    });
  };
  let invalidWindowCount = 0;
  const normalised = [];
  for (const window of windows) {
    const start = instant(window?.start);
    const end = instant(window?.end);
    if (start === null || end === null) { invalidWindowCount++; continue; }
    if (end <= start) continue;
    const clippedStart = Math.max(startOfDay, start);
    const clippedEnd = Math.min(endOfDay, end);
    if (clippedEnd > clippedStart) normalised.push({ start: clippedStart, end: clippedEnd });
  }
  const dailyWindows = merge(normalised);
  const first = dailyWindows[0];
  const last = dailyWindows.at(-1);
  const paddedStart = first ? Math.max(startOfDay, first.start - 45 * MINUTE) : +venueTimeAt(bounds.date, 6, timezone);
  const paddedEnd = last ? Math.min(endOfDay, last.end + 45 * MINUTE) : +venueTimeAt(bounds.date, 18, timezone);
  const defaultStart = hours.filter(ms => ms <= paddedStart).at(-1) ?? startOfDay;
  const defaultEnd = hours.find(ms => ms >= paddedEnd) ?? endOfDay;
  const suppliedStart = axisStart === undefined ? defaultStart : instant(axisStart);
  const suppliedEnd = axisEnd === undefined ? defaultEnd : instant(axisEnd);
  if (suppliedStart === null || suppliedEnd === null) throw new RangeError('Invalid sun graph axis timestamp.');
  const start = Math.max(startOfDay, suppliedStart);
  const end = Math.min(endOfDay, suppliedEnd);
  if (end <= start) throw new RangeError('The sun graph axis must span part of the venue date.');
  const x = ms => (ms - start) / (end - start) * WIDTH;
  const clippedByAxis = dailyWindows.some(window => window.start < start || window.end > end);
  const displayed = dailyWindows.flatMap(window => {
    const clippedStart = Math.max(start, window.start);
    const clippedEnd = Math.min(end, window.end);
    return clippedEnd > clippedStart ? [{ start: clippedStart, end: clippedEnd }] : [];
  });
  const positions = displayed.map(window => ({ xStart: x(window.start), xEnd: x(window.end) }));
  const hiddenSpans = weatherSpans(weather, start, end);
  const laidOut = displayed.map((window, index) => {
    const milliseconds = window.end - window.start;
    const minutes = milliseconds / MINUTE;
    const { xStart, xEnd } = positions[index];
    // Widen short hills about their centre, never past the halfway point to a
    // neighbouring window or the axis ends, so hills never overlap.
    const lower = index > 0 ? (positions[index - 1].xEnd + xStart) / 2 : 0;
    const upper = index < positions.length - 1 ? (xEnd + positions[index + 1].xStart) / 2 : WIDTH;
    const centre = (xStart + xEnd) / 2;
    const halfWidth = Math.max(xEnd - xStart, MIN_HILL_WIDTH) / 2;
    const hillStart = Math.min(xStart, Math.max(lower, centre - halfWidth));
    const hillEnd = Math.max(xEnd, Math.min(upper, centre + halfWidth));
    const height = 32 + Math.min(1, Math.sqrt(minutes / 240)) * 32;
    const offsetStart = venueUtcOffsetSeconds(window.start, timezone);
    const offsetEnd = venueUtcOffsetSeconds(window.end, timezone);
    const showOffsets = offsetStart !== offsetEnd || ambiguous(window.start) || ambiguous(window.end);
    const startLabel = clockLabel(window.start, formatter, false, showOffsets ? offsetStart : null);
    const endLabel = clockLabel(window.end, formatter, false, showOffsets ? offsetEnd : null);
    return { ...window, minutes, startLabel, endLabel, rangeLabel: `${startLabel} – ${endLabel}`,
      durationLabel: duration(milliseconds), xStart, xEnd, hillStart, hillEnd, height,
      sun: { x: x((window.start + window.end) / 2), y: BASELINE - height,
        radius: Math.min(9 + Math.min(1, minutes / 240) * 6, Math.max(3, (hillEnd - hillStart) * 0.35)) },
      path: hillPath(hillStart, hillEnd, height),
      ...hillWeather({ ...window, hillStart, hillEnd, height }, hiddenSpans, x) };
  });
  const sunriseMs = sunrise == null ? null : instant(sunrise);
  const sunsetMs = sunset == null ? null : instant(sunset);
  const daylight = sunriseMs === null && sunsetMs === null ? null
    : { start: sunriseMs === null ? -Infinity : x(sunriseMs), end: sunsetMs === null ? Infinity : x(sunsetMs) };
  const gaps = [];
  let cursor = 0;
  for (const window of laidOut) {
    if (window.xStart > cursor) gaps.push(...gapSegments(cursor, window.xStart, daylight));
    cursor = window.xEnd;
  }
  if (cursor < WIDTH) gaps.push(...gapSegments(cursor, WIDTH, daylight));

  const tickLabel = ms => clockLabel(ms, formatter, true, ambiguous(ms) ? venueUtcOffsetSeconds(ms, timezone) : null);
  const labelBounds = ms => {
    // The SVG anchors endpoints at the edge, while interior labels are centred.
    // Leave room for long fractional/offset labels at a conservative 12px font.
    const width = tickLabel(ms).length * 6.5;
    const position = x(ms);
    if (ms === start) return [position, position + width];
    if (ms === end) return [position - width, position];
    return [position - width / 2, position + width / 2];
  };
  const candidates = hours.filter(ms => ms > start && ms < end);
  const selected = new Set([start, end]);
  for (const fraction of [0.25, 0.5, 0.75]) {
    const target = start + (end - start) * fraction;
    const candidate = candidates.reduce((best, ms) => best === null || Math.abs(ms - target) < Math.abs(best - target) ? ms : best, null);
    if (candidate !== null && [...selected].every(other => {
      const a = labelBounds(candidate);
      const b = labelBounds(other);
      return Math.abs(x(candidate) - x(other)) >= 66 && (a[1] + 12 <= b[0] || b[1] + 12 <= a[0]);
    })) selected.add(candidate);
  }
  const ticks = [...selected].sort((a, b) => a - b).map(time => ({ time, x: x(time), label: tickLabel(time) }));
  const totalMilliseconds = laidOut.reduce((sum, window) => sum + window.end - window.start, 0);
  // Sum the returned minute values too, without any per-window display rounding.
  const totalMinutes = laidOut.reduce((sum, window) => sum + window.minutes, 0);
  const ranges = laidOut.map(window => `${window.startLabel} to ${window.endLabel}`);
  let accessibleSummary = ranges.length
    ? `Sun ${ranges.length < 3 ? ranges.join(' and ') : `${ranges.slice(0, -1).join(', ')} and ${ranges.at(-1)}`}, ${duration(totalMilliseconds, true)} total.`
    : invalidWindowCount ? 'Sun times unavailable for this date.'
      : clippedByAxis ? 'No direct sun in the shown hours' : 'No direct sun on this date';
  if (clippedByAxis && ranges.length) accessibleSummary += ' Shown hours only.';
  const hiddenMilliseconds = laidOut.reduce((sum, window) => sum + window.hidden.reduce((part, span) => part + span.end - span.start, 0), 0);
  const legend = graphLegend({ windows: laidOut, gaps });
  if (hiddenMilliseconds > 0) {
    const what = hiddenBy(new Set(laidOut.flatMap(window => window.hidden.map(part => part.kind))));
    accessibleSummary += ` ${what} is forecast for ${hiddenMilliseconds >= totalMilliseconds ? 'all' : duration(hiddenMilliseconds, true)} of it.`;
  }
  if (invalidWindowCount && ranges.length) accessibleSummary += ' Some invalid sun windows were omitted.';
  const nowMs = instant(now);
  const current = nowMs !== null && nowMs >= startOfDay && nowMs < endOfDay ? {
    time: nowMs, x: Math.max(0, Math.min(WIDTH, x(nowMs))),
    labelX: Math.max(22, Math.min(WIDTH - 22, x(nowMs))),
    withinAxis: nowMs >= start && nowMs <= end,
    inWindow: dailyWindows.some(window => nowMs >= window.start && nowMs < window.end),
  } : null;
  return { date: bounds.date, dateLabel: formatGuestDate(bounds.start, timezone), timezone,
    timezoneLabel: timezone === 'UTC' ? 'UTC' : `${timezone.split('/').at(-1).replaceAll('_', ' ')} time`,
    axis: { start, end }, ticks, windows: laidOut, gaps, legend, hiddenMinutes: hiddenMilliseconds / MINUTE, totalMinutes, totalMilliseconds,
    totalLabel: duration(totalMilliseconds), windowCount: laidOut.length, accessibleSummary,
    now: current, invalidWindowCount, clippedByAxis };
}
