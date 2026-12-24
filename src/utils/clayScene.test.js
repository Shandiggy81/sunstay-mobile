import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { arcSlice, clayScene, plainScene, sceneInputs, sceneKey, sceneLabel, sceneLook, sceneSpot, sceneStretches, sceneTitle, stretchLabels, stretchLayers, sunArc, sunOnArc } from './clayScene.js';
import { venueIconName } from './clayIcons.js';
import { outsideToday, shadeByHour } from './outsideToday.js';
import { deriveSunForecast, formatHour } from './sunForecastState.js';
import { generateHourlyForecast } from '../data/windIntelligence.js';

// The day-model fixtures from outsideToday.test.js: a Melbourne summer-time day (UTC+11), sunrise 6:02am, sunset 8:05pm.
const OFFSET = 39600;
const DAY = '2026-11-12';
const TZ = 'Australia/Melbourne';
const at = (hour, minute = 0) => new Date(`${DAY}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+11:00`);
const VENUE = { id: 'v1', venueName: 'Test Bar', vibe: 'Bar', tags: ['Outdoor Seating'] };

function hourlyBlock({ cloud = () => 10, rainChance = () => 5, wind = () => 20, direction = () => 350, temp = () => 20, from = 0 } = {}) {
    const time = [];
    for (let i = from; i < 48; i += 1) time.push(`${i < 24 ? DAY : '2026-11-13'}T${String(i % 24).padStart(2, '0')}:00`);
    const series = fn => time.map(iso => fn(Number(iso.slice(11, 13))));
    return {
        time,
        cloud_cover: series(cloud), precipitation_probability: series(rainChance), weather_code: series(() => 1), precipitation: series(() => 0),
        temperature_2m: series(temp), wind_speed_10m: series(wind), wind_direction_10m: series(direction),
        wind_gusts_10m: series(hour => wind(hour) * 1.5), relative_humidity_2m: series(() => 50),
    };
}
const forecastAt = (hour, hourly, minute = 0) => deriveSunForecast({
    hourly, utcOffsetSeconds: OFFSET, timeZone: TZ, now: at(hour, minute), sunrise: at(6, 2), sunset: at(20, 5),
});
const rowsFor = (hourly, options = {}) => generateHourlyForecast(20, 20 / 3.6, 50, VENUE, 350, 30 / 3.6,
    { hourly, utcOffsetSeconds: OFFSET, now: at(0), ...options });

const MELBOURNE = { lat: -37.8136, lng: 144.9631, timeZone: TZ };
const WINDOWS = [{ start: at(9, 15), end: at(13, 40) }, { start: at(15, 5), end: at(19, 26) }];
const DAYS = {
    clear: hourlyBlock(),
    cloudy: hourlyBlock({ cloud: hour => (hour >= 11 && hour < 16 ? 70 : 10) }),
    rain: hourlyBlock({ rainChance: hour => (hour >= 12 && hour < 17 ? 90 : 5) }),
};
const dayModel = ({ now = 14, pick = null, windows = null, live = null, cloud, rainChance, hourly = hourlyBlock({ cloud, rainChance }) } = {}) =>
    outsideToday({ forecast: forecastAt(now, hourly), shade: shadeByHour({ windows, timeZone: TZ }), windRows: rowsFor(hourly), live,
        selectedMinutes: pick == null ? null : pick * 60 });
// A bare model for helpers that read only a few fields.
const model = (overrides = {}) => ({ shadeSource: 'windows', sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60, selectedHour: 14,
    isNow: true, timeLabel: '2pm', lanes: [], hourStates: Array(24).fill(null), raining: false, ...overrides });
const round = spans => spans.map(([a, b]) => [+a.toFixed(4), +b.toFixed(4)]);

describe('sunArc', () => {
    const peak = (dayKey, sunriseHour, sunsetHour) => Math.max(...sunArc({ ...MELBOURNE, dayKey, sunriseHour, sunsetHour }).map(p => p.y));

    it('rides high in summer and low in winter', () => {
        const summer = peak('2026-12-21', 5.92, 20.7), winter = peak('2026-06-21', 7.57, 17.13);
        assert.ok(summer >= 0.8 && summer <= 0.86, summer);
        assert.ok(winter >= 0.3 && winter <= 0.34, winter);
    });

    it('starts at sunrise and ends at sunset on the horizon', () => {
        const arc = sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60 });
        assert.deepEqual([arc[0].x, arc.at(-1).x, arc.at(-1).hour], [0, 1, 20 + 5 / 60]);
        assert.ok(arc[0].y <= 0.02 && arc.at(-1).y <= 0.02);
    });

    it('has no arc without sun times', () => {
        assert.deepEqual(sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour: null, sunsetHour: 20 }), []);
    });
});

describe('sunOnArc and arcSlice', () => {
    const arc = sunArc({ ...MELBOURNE, dayKey: '2026-12-21', sunriseHour: 5.92, sunsetHour: 20.7 });

    it('puts the sun on the path at sunrise, noon and sunset, and nowhere at night', () => {
        assert.deepEqual(sunOnArc(arc, 5.92), { x: 0, y: arc[0].y });
        assert.ok(sunOnArc(arc, 13.27).y >= 0.8); // solar noon, AEDT
        assert.ok(Math.abs(sunOnArc(arc, 20.7).x - 1) < 1e-9);
        assert.equal(sunOnArc(arc, 21.5), null);
        assert.equal(sunOnArc([], 12), null);
    });

    it('slices the path between two hours, with its ends on the path', () => {
        const slice = arcSlice(arc, 12, 13);
        assert.deepEqual([slice[0], slice.at(-1)], [sunOnArc(arc, 12), sunOnArc(arc, 13)]);
        assert.ok(slice.every((point, i) => i === 0 || point.x > slice[i - 1].x));
        assert.deepEqual(arcSlice(arc, 21, 22), []);
    });
});

describe('sceneStretches', () => {
    it('draws one stretch per window', () => {
        const windows = [{ start: at(9), end: at(14) }, { start: at(17), end: at(19) }];
        assert.deepEqual(sceneStretches(model(), { windows, timeZone: TZ }), [{ start: 9, end: 14 }, { start: 17, end: 19 }]);
    });

    it('prints the same minute as the sun sentence, seconds dropped', () => {
        const [stretch] = sceneStretches(model(), { windows: [{ start: at(12, 1), end: new Date(at(19, 26).getTime() + 50_000) }], timeZone: TZ });
        assert.deepEqual([formatHour(stretch.start), formatHour(stretch.end)], ['12:01pm', '7:26pm']);
    });

    it('has no stretch when the buildings block the sun all day', () => {
        assert.deepEqual(sceneStretches(model(), { windows: [], timeZone: TZ }), []);
    });

    it('takes whole hours lit at least 40% from the year-round curve, ending at sunset', () => {
        const share = { 9: 0.5, 10: 1, 11: 1, 12: 1, 13: 1, 14: 0.3, 15: 0.6, 19: 0.9 };
        const lanes = Array.from({ length: 16 }, (_, i) => ({ hour: i + 5, share: share[i + 5] ?? 0 }));
        assert.deepEqual(sceneStretches(model({ shadeSource: 'curve', sunsetHour: 19 + 40 / 60, lanes }), { windows: null, timeZone: TZ }),
            [{ start: 9, end: 14 }, { start: 15, end: 16 }, { start: 19, end: 19 + 40 / 60 }]);
    });

    it('without a shade source the whole daylight is the stretch', () => {
        assert.deepEqual(sceneStretches(model({ shadeSource: null }), { windows: null, timeZone: TZ }), [{ start: 6 + 2 / 60, end: 20 + 5 / 60 }]);
    });
});

describe('stretchLabels', () => {
    const day = model({ sunriseHour: 6, sunsetHour: 20.5 });
    const texts = labels => labels.map(label => `${label.edge} ${label.text}`);

    it('labels both ends of every stretch when they fit', () => {
        assert.deepEqual(texts(stretchLabels([{ start: 9, end: 14 }, { start: 17, end: 19 }], day)), ['start 9am', 'end 2pm', 'start 5pm', 'end 7pm']);
    });

    it('keeps only the first start and the last end when labels would collide at 320', () => {
        assert.deepEqual(texts(stretchLabels([{ start: 9, end: 14 }, { start: 14 + 40 / 60, end: 19 }], day)), ['start 9am', 'end 7pm']);
    });

    it('keeps only the start of a stretch too short for two labels', () => {
        assert.deepEqual(texts(stretchLabels([{ start: 12 + 1 / 60, end: 12 + 40 / 60 }], day)), ['start 12:01pm']);
    });
});

describe('stretchLayers', () => {
    const lanes = forecast => Array.from({ length: 24 }, (_, hour) => ({ hour, forecast: forecast(hour) }));

    it('a sunny stretch is one unbroken gold line over the clear one', () => {
        const layers = stretchLayers(model({ lanes: lanes(() => 1) }), [{ start: 12 + 1 / 60, end: 19 + 26 / 60 }]);
        assert.deepEqual(round(layers.gold), round([[12 + 1 / 60, 19 + 26 / 60]]));
        assert.deepEqual([round(layers.clear), layers.sunk], [round([[12 + 1 / 60, 19 + 26 / 60]]), false]);
    });

    it('a cloudy hour leaves a centred dash of gold', () => {
        const layers = stretchLayers(model({ lanes: lanes(hour => (hour === 13 ? 0.375 : 1)) }), [{ start: 12, end: 15 }]);
        assert.deepEqual(round(layers.gold), [[12, 13], [13.3125, 13.6875], [14, 15]]);
        assert.equal(layers.sunk, true);
    });

    it('rain keeps the clear line with no gold', () => {
        assert.deepEqual(stretchLayers(model({ lanes: lanes(() => 0) }), [{ start: 12, end: 15 }]), { clear: [[12, 15]], gold: [], sunk: true });
    });

    it('an hour with no forecast gets no gold', () => {
        assert.deepEqual(round(stretchLayers(model({ lanes: lanes(hour => (hour === 12 ? null : 1)) }), [{ start: 12, end: 14 }]).gold), [[13, 14]]);
    });
});

describe('sceneKey', () => {
    const rows = key => key.rows.map(row => `${row.key}: ${row.text}`);
    const daylight = 'daylight: Daylight · 6:02am – 8:05pm';

    it('a clear day with windows reads Direct sun with the moments total', () => {
        const key = sceneKey(model(), { totals: { totalMinutes: 445, clearSky: false, forecastMinutes: 445 } });
        assert.deepEqual([rows(key), key.note], [[daylight, 'direct: Direct sun · 7h 25m'], null]);
    });

    it('a cloudy day shows the clear-sky and forecast totals', () => {
        assert.deepEqual(rows(sceneKey(model(), { totals: { totalMinutes: 445, clearSky: true, forecastMinutes: 360 } })),
            [daylight, 'clear: Clear-sky sun · 7h 25m', 'forecast: Forecast sun · about 6h']);
    });

    it('rain all day reads Forecast sun · none', () => {
        assert.equal(rows(sceneKey(model(), { totals: { totalMinutes: 445, clearSky: true, forecastMinutes: 0 } })).at(-1), 'forecast: Forecast sun · none');
    });

    it('shade all day reads Clear-sky sun · none, with no forecast row', () => {
        assert.deepEqual(rows(sceneKey(model(), { totals: { totalMinutes: 0, clearSky: false, forecastMinutes: null } })),
            [daylight, 'clear: Clear-sky sun · none']);
    });

    it('the year-round curve gives no totals, and says so', () => {
        const key = sceneKey(model({ shadeSource: 'curve' }), { totals: null });
        assert.deepEqual([rows(key), key.note], [[daylight], 'Building shade here is averaged over the year.']);
    });

    it('an unmapped venue keeps the not-mapped note', () => {
        assert.equal(sceneKey(model({ shadeSource: null }), { totals: null }).note,
            'The buildings around this venue are not mapped yet, so the picture shows the sky only.');
    });

    it('no sun times, no daylight row', () => {
        assert.deepEqual(rows(sceneKey(model({ shadeSource: null, sunriseHour: null, sunsetHour: null }), { totals: null })), []);
    });
});

describe('sceneLook', () => {
    const arc = sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour: 6 + 2 / 60, sunsetHour: 20 + 5 / 60 });
    const look = (state, hour = 14) => sceneLook(model({ selectedHour: hour, hourStates: Object.assign(Array(24).fill(null), { [hour]: state }) }), { arc });
    const pick = ({ skyIcons, light, muted, dim, stars }) => ({ skyIcons, light, muted, dim, stars });

    it('draws each state as the design table says', () => {
        assert.deepEqual(pick(look('sun')), { skyIcons: ['sun'], light: 'full', muted: false, dim: false, stars: false });
        assert.deepEqual(pick(look('part')), { skyIcons: ['sun'], light: 'half', muted: false, dim: false, stars: false });
        assert.deepEqual(pick(look('shade')), { skyIcons: ['sun'], light: 'shadow', muted: true, dim: false, stars: false });
        assert.deepEqual(pick(look('cloud')), { skyIcons: ['sun', 'cloud'], light: 'none', muted: false, dim: false, stars: false });
        assert.deepEqual(pick(look('rain')), { skyIcons: ['rain'], light: 'none', muted: true, dim: false, stars: false });
        assert.deepEqual(pick(look('dawn', 5)), { skyIcons: ['night'], light: 'none', muted: false, dim: true, stars: false });
        assert.deepEqual(pick(look('dark', 21)), { skyIcons: ['night'], light: 'none', muted: false, dim: true, stars: true });
        assert.deepEqual([look(null).state, pick(look(null))], ['unknown', { skyIcons: [], light: 'none', muted: false, dim: false, stars: false }]);
    });

    it('puts the sun mid-hour on the path, and none before sunrise or after dark', () => {
        assert.deepEqual(look('sun').sun, sunOnArc(arc, 14.5));
        assert.deepEqual([look('dawn', 5).sun, look('dark', 21).sun], [null, null]);
    });

    it('keeps a lit hour’s sun on the path when the hour’s middle is before sunrise or after sunset', () => {
        // Now's live reading can light sunrise's or sunset's hour while the hour's middle is outside the day.
        const sunriseHour = 6 + 40 / 60;
        const sunsetHour = 19 + 20 / 60;
        const edgeArc = sunArc({ ...MELBOURNE, dayKey: DAY, sunriseHour, sunsetHour });
        const lit = (hour, state) => sceneLook(model({ sunriseHour, sunsetHour, selectedHour: hour,
            hourStates: Object.assign(Array(24).fill(null), { [hour]: state }) }), { arc: edgeArc });
        assert.deepEqual(lit(6, 'sun').sun, sunOnArc(edgeArc, sunriseHour));
        assert.deepEqual(lit(19, 'shade').sun, sunOnArc(edgeArc, sunsetHour));
        assert.deepEqual([lit(6, 'dawn').sun, lit(19, 'dark').sun], [null, null]);
    });

    it('colours the sky by the hour', () => {
        assert.deepEqual([look('sun', 6), look('sun', 12), look('sun', 19), look('dawn', 5), look('dark', 21)].map(l => l.phase),
            ['morning', 'day', 'evening', 'dawn', 'night']);
    });

    it("matches the verdict's state for every hour of a clear, a cloudy and a rain day", () => {
        for (const [name, hourly] of Object.entries(DAYS)) for (let hour = 0; hour < 24; hour += 1) {
            const day = dayModel({ hourly, now: 5, pick: hour, windows: WINDOWS });
            if (day.verdict) assert.equal(sceneLook(day, { arc: [] }).state, day.verdict.state, `${name} ${hour}`);
        }
    });
});

describe('sceneTitle', () => {
    const noon = [{ start: at(12, 1), end: at(19, 26) }];
    const title = options => {
        const day = dayModel(options);
        return sceneTitle(day, { stretches: sceneStretches(day, { windows: options.windows ?? null, timeZone: TZ }) })?.text ?? null;
    };

    it('in the sun until the window ends, to the minute', () => assert.equal(title({ now: 14, windows: noon }), 'In the sun until 7:26pm'));

    it("cloud ends the sun at its hour, not at the window's", () =>
        assert.equal(title({ now: 14, windows: noon, cloud: hour => (hour >= 16 ? 70 : 10) }), 'In the sun until 4pm'));

    it('part sun until the hour changes', () =>
        assert.equal(title({ now: 14, windows: [{ start: at(14, 30), end: at(19, 26) }] }), 'Part sun until 3pm'));

    it('in shade · sun from the window start, to the minute', () => assert.equal(title({ now: 10, windows: noon }), 'In shade · sun from 12:01pm'));

    it('sun from waits for the cloud to clear', () =>
        assert.equal(title({ now: 10, windows: [{ start: at(14, 30), end: at(19, 26) }], cloud: hour => (hour === 14 ? 70 : 10) }), 'In shade · sun from 3pm'));

    it('in shade for the rest of the day once the last window has passed', () =>
        assert.equal(title({ now: 19, windows: [{ start: at(12, 1), end: at(18, 10) }] }), 'In shade for the rest of the day'));

    it('just In shade when cloud hides the rest of the window', () =>
        assert.equal(title({ now: 10, windows: noon, cloud: hour => (hour >= 12 ? 100 : 10) }), 'In shade'));

    it('cloudy · sun from the clearing hour, or just Cloudy', () => {
        assert.equal(title({ now: 13, cloud: hour => (hour === 13 ? 70 : 10) }), 'Cloudy · sun from 2pm');
        assert.equal(title({ now: 13, cloud: hour => (hour >= 13 ? 100 : 10) }), 'Cloudy');
    });

    it('raining only for rain falling now, rain likely otherwise', () => {
        const rain = { now: 11, rainChance: hour => (hour === 11 || hour === 13 ? 95 : 5) };
        assert.equal(title({ ...rain, live: { sunKind: 'rain', rain: 'raining' } }), 'Raining');
        assert.equal(title({ ...rain, live: { sunKind: 'rain', rain: 'likely' } }), 'Rain likely');
        assert.equal(title({ ...rain, pick: 13 }), 'Rain likely');
    });

    it('names sunrise before dawn and says after dark at night', () => {
        assert.deepEqual([title({ now: 5 }), title({ now: 21 })], ['Before sunrise · sunrise 6:02am', 'After dark']);
    });

    it('hands the time it names to the sentence under it as `at`, and null where it names none', () => {
        const titled = options => {
            const day = dayModel(options);
            const named = sceneTitle(day, { stretches: sceneStretches(day, { windows: options.windows ?? null, timeZone: TZ }) });
            return [named.text, named.at == null ? null : formatHour(named.at)];
        };
        assert.deepEqual([
            titled({ now: 14, windows: noon }),
            titled({ now: 10, windows: noon }),
            titled({ now: 13, cloud: hour => (hour === 13 ? 70 : 10) }),
            titled({ now: 5 }),
        ], [
            ['In the sun until 7:26pm', '7:26pm'],
            ['In shade · sun from 12:01pm', '12:01pm'],
            ['Cloudy · sun from 2pm', '2pm'],
            ['Before sunrise · sunrise 6:02am', '6:02am'],
        ]);
        assert.deepEqual([
            titled({ now: 19, windows: [{ start: at(12, 1), end: at(18, 10) }] }),
            titled({ now: 13, cloud: hour => (hour >= 13 ? 100 : 10) }),
            titled({ now: 11, rainChance: hour => (hour === 11 ? 95 : 5), live: { sunKind: 'rain', rain: 'raining' } }),
            titled({ now: 21 }),
        ], [['In shade for the rest of the day', null], ['Cloudy', null], ['Raining', null], ['After dark', null]]);
    });

    it('never names a time past sunset', () => {
        const hourStates = Array.from({ length: 24 }, (_, hour) => (hour < 6 ? 'dawn' : hour <= 19 ? 'sun' : 'dark'));
        const lanes = Array.from({ length: 24 }, (_, hour) => ({ hour, sky: hour >= 6 && hour <= 19 ? 'sun' : 'night' }));
        assert.equal(sceneTitle(model({ shadeSource: null, sunsetHour: 19 + 40 / 60, hourStates, lanes }), { stretches: [] }).text, 'In the sun until 7:40pm');
    });

    it('agrees with the verdict, hour by hour, on a clear, a cloudy and a rain day', () => {
        const words = { sun: /^In the sun/, part: /^Part sun/, shade: /^In shade/, cloud: /^Cloudy/, rain: /^Rain/, dawn: /^Before sunrise/, dark: /^After dark$/ };
        for (const [name, hourly] of Object.entries(DAYS)) for (let hour = 0; hour < 24; hour += 1) {
            const day = dayModel({ hourly, now: 5, pick: hour, windows: WINDOWS });
            if (day.verdict) assert.match(sceneTitle(day, { stretches: sceneStretches(day, { windows: WINDOWS, timeZone: TZ }) }).text, words[day.verdict.state], `${name} ${hour}`);
        }
    });
});

describe('sceneLabel', () => {
    const label = (options, spot) => {
        const day = dayModel(options);
        const stretches = sceneStretches(day, { windows: options.windows ?? null, timeZone: TZ });
        return sceneLabel(day, { spot, title: sceneTitle(day, { stretches }), stretches });
    };
    const courtyard = { icon: 'courtyard-terrace', name: 'The courtyard' };
    const spot = { icon: 'pub', name: 'This spot' };

    it("says the hour, its state and the day's sun times", () =>
        assert.equal(label({ now: 11, pick: 14, windows: [{ start: at(12, 1), end: at(19, 26) }] }, courtyard),
            'The courtyard at 2pm: in the sun until 7:26pm. Sun reaches it from 12:01pm to 7:26pm today.'));

    it('names no space when none is known, and joins two windows', () =>
        assert.equal(label({ now: 8, windows: WINDOWS }, spot),
            'This spot now: in shade, sun from 9:15am. Sun reaches it from 9:15am to 1:40pm and from 3:05pm to 7:26pm today.'));

    it('says when no sun reaches it today', () =>
        assert.equal(label({ now: 14, windows: [] }, courtyard), 'The courtyard now: in shade for the rest of the day. No sun reaches it today.'));

    it('an unmapped venue gives the daylight', () =>
        assert.equal(label({ now: 14 }, spot), 'This spot now: in the sun until 8:05pm. Daylight from 6:02am to 8:05pm today.'));
});

describe('sceneSpot', () => {
    const bar = typeLabel => ({ typeCategory: 'Bar', typeLabel });

    it("draws the venue type's outdoor space", () => {
        assert.deepEqual(['Rooftop Bar', 'Beer Garden', 'Courtyard Bar', 'Cafe'].map(label => sceneSpot(bar(label))), [
            { icon: 'rooftop-terrace', name: 'The rooftop' }, { icon: 'beer-garden', name: 'The beer garden' },
            { icon: 'courtyard-terrace', name: 'The courtyard' }, { icon: 'balcony-coffee', name: 'The outdoor tables' }]);
    });

    it("falls back to the venue's own icon as This spot", () => {
        const pub = bar('Classic Pub');
        assert.deepEqual(sceneSpot(pub), { icon: venueIconName(pub), name: 'This spot' });
    });
});

describe('clayScene', () => {
    const venue = { typeCategory: 'Bar', typeLabel: 'Courtyard Bar' };
    const daily = { windows: [{ start: at(12, 1), end: at(19, 26) }], totalMinutes: 445 };
    const inputs = (extra = {}) => sceneInputs({ venue, lat: MELBOURNE.lat, lng: MELBOURNE.lng, daily, forecast: forecastAt(11, DAYS.clear), dayKey: DAY, timeZone: TZ, ...extra });

    it('puts a clear courtyard afternoon together', () => {
        const scene = clayScene(dayModel({ now: 11, pick: 14, windows: daily.windows }), inputs());
        assert.deepEqual([scene.state, scene.title.text, scene.gold.length], ['sun', 'In the sun until 7:26pm', 1]);
        assert.deepEqual(scene.ends.map(end => end.text), ['12:01pm', '7:26pm']);
        assert.match(scene.label, /^The courtyard at 2pm: in the sun until 7:26pm\./);
        assert.deepEqual(scene.key.rows.map(row => row.key), ['daylight', 'direct']);
    });

    it('has no scene without a day model, and survives a day with no sun times', () => {
        assert.equal(clayScene(null, inputs()), null);
        const scene = clayScene({ ...dayModel({ now: 14 }), sunriseHour: null, sunsetHour: null }, inputs({ daily: null, forecast: null }));
        assert.deepEqual([scene.path, scene.gold, scene.ends, scene.sun, scene.title.text], [[], [], [], null, 'In the sun until 8pm']);
    });
});

describe('plainScene', () => {
    const courtyard = { id: 'v2', typeLabel: 'Courtyard Bar' };

    it('is the venue’s own picture with no sun, no path and no times to read out', () => {
        const scene = plainScene(courtyard);
        assert.deepEqual([scene.spot.icon, scene.phase, scene.state, scene.label], ['courtyard-terrace', 'day', 'unknown', '']);
        assert.deepEqual([scene.path, scene.clear, scene.gold, scene.ends, scene.skyIcons], [[], [], [], [], []]);
        assert.equal(scene.sun, null);
        assert.equal(plainScene({ id: 'v3', vibe: 'Cafe' }).spot.icon, sceneSpot({ id: 'v3', vibe: 'Cafe' }).icon);
    });

    it('has the night sky after dark', () => {
        const scene = plainScene(courtyard, { night: true });
        assert.deepEqual([scene.phase, scene.stars, scene.dim, scene.skyIcons], ['night', true, true, ['night']]);
        assert.deepEqual([scene.path, scene.gold, scene.sun], [[], [], null]);
    });
});
