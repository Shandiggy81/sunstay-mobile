import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { layoutSunWindows, MIN_HILL_WIDTH } from './sunWindowsGraph.js';

// Sunrise/sunset gaps and hill shapes. The #203 behaviour is covered, unchanged,
// in sunWindowsGraph.test.js; these tests only add to it.
const DATE = '2026-10-14';
const at = (time) => `${DATE}T${time}:00+11:00`;
const window = (start, end) => ({ start: at(start), end: at(end) });
const layout = (options = {}) => layoutSunWindows({ date: DATE, ...options });
const SUN_TIMES = { sunrise: at('06:30'), sunset: at('19:40') };
const widthsAddUp = (result) => {
    const gaps = result.gaps.reduce((sum, gap) => sum + gap.xEnd - gap.xStart, 0);
    const sun = result.windows.reduce((sum, w) => sum + w.xEnd - w.xStart, 0);
    return Math.abs(gaps + sun - 360) < 1e-9;
};

describe('sunrise and sunset gaps', () => {
    it('keeps one undifferentiated gap kind without sun times', () => {
        const result = layout({ windows: [window('09:00', '11:00')] });
        assert.ok(result.gaps.length > 0);
        assert.ok(result.gaps.every((gap) => gap.kind === null));
    });

    it('marks daylight gaps as building shade and the rest as night', () => {
        const result = layout({
            windows: [window('09:00', '11:00'), window('13:00', '15:00')],
            axisStart: at('05:00'), axisEnd: at('21:00'), ...SUN_TIMES,
        });
        assert.deepEqual(result.gaps.map((gap) => gap.kind), ['night', 'shade', 'shade', 'shade', 'night']);
        const x = (time) => (Date.parse(at(time)) - Date.parse(at('05:00'))) / (16 * 3600_000) * 360;
        assert.ok(Math.abs(result.gaps[0].xEnd - x('06:30')) < 1e-9);
        assert.ok(Math.abs(result.gaps[4].xStart - x('19:40')) < 1e-9);
        assert.ok(widthsAddUp(result));
        for (const gap of result.gaps) {
            if (gap.kind === 'night') assert.doesNotMatch(gap.path, / C /, 'night is a flat band');
            else assert.match(gap.path, /^M .* L .* Q .* Z$/, 'shade is drawn as rooflines');
        }
    });

    it('draws a thin shade sliver flat instead of as a spike', () => {
        const result = layout({ windows: [window('06:42', '11:15')], axisStart: at('05:00'), axisEnd: at('18:00'), ...SUN_TIMES });
        const sliver = result.gaps.find((gap) => gap.kind === 'shade' && gap.xEnd <= result.windows[0].xStart);
        assert.ok(sliver.xEnd - sliver.xStart < 12);
        assert.doesNotMatch(sliver.path, / [CQ] /);
    });

    it('splits an empty day too, and leaves sunrise and sunset outside the axis alone', () => {
        const empty = layout({ ...SUN_TIMES });
        assert.equal(empty.windowCount, 0);
        assert.deepEqual(empty.gaps.map((gap) => gap.kind), ['night', 'shade']);
        const midday = layout({ windows: [window('10:00', '12:00')], ...SUN_TIMES });
        assert.ok(midday.gaps.every((gap) => gap.kind === 'shade'));
    });

    it('uses whichever sun time it has and ignores unreadable ones', () => {
        const onlySunset = layout({ windows: [window('12:00', '14:00')], axisStart: at('11:00'), axisEnd: at('21:00'), sunset: at('19:40') });
        assert.deepEqual(onlySunset.gaps.map((gap) => gap.kind), ['shade', 'shade', 'night']);
        const unreadable = layout({ windows: [window('12:00', '14:00')], sunrise: 'dawn', sunset: new Date('x') });
        assert.ok(unreadable.gaps.every((gap) => gap.kind === null));
        assert.equal(unreadable.totalLabel, '2h');
    });
});

describe('hill shapes', () => {
    it('widens a short window to a minimum visual width without moving its times or total', () => {
        const result = layout({ windows: [window('09:00', '09:10')], axisStart: at('06:00'), axisEnd: at('18:00') });
        const [hill] = result.windows;
        assert.ok(hill.hillEnd - hill.hillStart >= MIN_HILL_WIDTH - 1e-9);
        assert.ok(hill.hillStart <= hill.xStart && hill.hillEnd >= hill.xEnd);
        assert.ok(hill.xEnd - hill.xStart < MIN_HILL_WIDTH / 2, 'the true extent is still the short one');
        assert.equal(hill.minutes, 10);
        assert.equal(result.totalMinutes, 10);
        assert.equal(result.totalLabel, '10m');
        assert.ok(Math.abs(hill.sun.x - (hill.xStart + hill.xEnd) / 2) < 1e-9, 'sun stays at the true midpoint');
        assert.ok(widthsAddUp(result));
    });

    it('never lets widened neighbours overlap, or a hill leave the axis', () => {
        const result = layout({
            windows: [window('09:00', '09:05'), window('09:10', '09:15')],
            axisStart: at('09:00'), axisEnd: at('18:00'),
        });
        const [a, b] = result.windows;
        assert.ok(a.hillEnd <= b.hillStart + 1e-9);
        assert.ok(a.hillStart >= 0 && b.hillEnd <= 360);
        assert.ok(a.hillStart <= a.xStart && a.hillEnd >= a.xEnd && b.hillStart <= b.xStart && b.hillEnd >= b.xEnd);
    });

    it('leaves long windows at their true width', () => {
        const [hill] = layout({ windows: [window('08:00', '16:00')] }).windows;
        assert.equal(hill.hillStart, hill.xStart);
        assert.equal(hill.hillEnd, hill.xEnd);
    });

    it('draws a round crown and gives short windows a readable sun', () => {
        const short = layout({ windows: [window('09:00', '09:10')], axisStart: at('06:00'), axisEnd: at('18:00') }).windows[0];
        const numbers = short.path.match(/-?\d+(?:\.\d+)?/g).map(Number);
        // M s B  C c1x c1y c2x c2y midX top  C ...
        const [start, , c1x, , c2x, , midX] = numbers;
        const half = midX - start;
        assert.ok(midX - c2x >= 0.6 * half, 'crown control points sit wide of the apex');
        assert.ok(c1x - start <= 0.4 * half, 'the foot stays soft');
        assert.ok(short.sun.radius >= 9, `sun radius ${short.sun.radius}`);
        assert.doesNotMatch(short.path, /NaN|Infinity/);
    });
});

describe('forecast cloud and rain on the hill', () => {
    const DAY = { windows: [window('08:00', '18:00')], axisStart: at('06:00'), axisEnd: at('20:00'), ...SUN_TIMES };
    const spans = (...list) => list.map(([start, end, kind]) => ({ ...window(start, end), kind }));

    it('marks the part the forecast hides and leaves the windows, times and total alone', () => {
        const clear = layout(DAY);
        const showery = layout({ ...DAY, weather: spans(['15:00', '17:00', 'rain']) });
        for (const key of ['totalMinutes', 'totalLabel', 'windowCount']) assert.equal(showery[key], clear[key], key);
        assert.equal(showery.windows[0].path, clear.windows[0].path);
        assert.equal(showery.windows[0].rangeLabel, clear.windows[0].rangeLabel);
        const [part] = showery.windows[0].hidden;
        assert.equal(part.kind, 'rain');
        assert.ok(Math.abs((part.xEnd - part.xStart) - 2 / 14 * 360) < 1e-9);
        assert.equal(showery.hiddenMinutes, 120);
        assert.deepEqual(showery.windows[0].icons.map(icon => icon.name), ['sun', 'rain']);
        assert.match(showery.accessibleSummary, /Rain is forecast for 2 hours of it\.$/);
        assert.deepEqual(clear.windows[0].hidden, []);
        assert.equal(clear.hiddenMinutes, 0);
        assert.doesNotMatch(clear.accessibleSummary, /forecast/);
    });

    it('cuts overlapping, unreadable and outside spans, so nothing is counted twice', () => {
        const result = layout({ ...DAY, weather: [...spans(['14:00', '16:00', 'cloud'], ['15:00', '17:00', 'rain'], ['18:30', '19:00', 'cloud']),
            { start: 'x', end: at('12:00'), kind: 'rain' }, { ...window('09:00', '10:00'), kind: 'sun' }, null] });
        assert.deepEqual(result.windows[0].hidden.map(part => [part.kind, (part.end - part.start) / 60_000]), [['cloud', 120], ['rain', 60]]);
        assert.equal(result.hiddenMinutes, 180);
    });

    it('stands one mixed icon where two would not fit, and only the weather when no sun is left', () => {
        const short = { ...DAY, windows: [window('09:00', '10:00')] };
        assert.deepEqual(layout({ ...short, weather: spans(['09:30', '10:00', 'cloud']) }).windows[0].icons.map(icon => icon.name), ['sun-cloud']);
        assert.deepEqual(layout({ ...short, weather: spans(['09:30', '10:00', 'rain']) }).windows[0].icons.map(icon => icon.name), ['sun-shower']);
        const grey = layout({ ...DAY, weather: spans(['06:00', '20:00', 'cloud']) });
        assert.deepEqual(grey.windows[0].icons.map(icon => icon.name), ['cloud']);
        assert.match(grey.accessibleSummary, /Cloud is forecast for all of it\.$/);
        assert.ok(!grey.legend.some(entry => entry.key === 'sun'));
    });

    it('lists only the colours it uses', () => {
        const keys = options => layout(options).legend.map(entry => entry.key);
        assert.deepEqual(keys({ windows: [window('06:30', '19:40')], axisStart: at('06:30'), axisEnd: at('19:40'), ...SUN_TIMES }), ['sun']);
        assert.deepEqual(keys({ ...DAY, axisStart: at('05:00'), axisEnd: at('21:00'), weather: spans(['15:00', '17:00', 'rain']) }), ['sun', 'hidden', 'shade', 'night']);
        assert.deepEqual(layout({ ...DAY, weather: spans(['12:00', '14:00', 'cloud'], ['15:00', '17:00', 'rain']) }).legend[1],
            { key: 'hidden', label: 'Cloud or rain forecast' });
    });
});
