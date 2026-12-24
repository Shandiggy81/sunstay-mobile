import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildingSunView } from './buildingSunPlan.js';
import { skyNow } from './skyNow.js';
import { sidesPhrase, stayAnswer } from './stayAnswer.js';
import { venueSunForecast } from './venueSun.js';

// Melbourne daylight time, 18 Dec 2026: UTC+11, sun up 5:54am to 8:41pm.
const at = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 18, hour - 11, minute));
const between = (from, to) => ({ start: at(...from), end: at(...to) });
const side = (name, bearing, ...windows) => ({
    id: name, name, bearing, windows, totalMinutes: windows.reduce((sum, { start, end }) => sum + (end - start) / 60_000, 0),
});
// The Pullman Melbourne City Centre's four modelled sides that day.
const DAY = {
    date: '2026-12-18', timeZone: 'Australia/Melbourne', lat: -37.81, lng: 144.97,
    sunrise: at(5, 54), sunset: at(20, 41),
    sides: [
        side('East side', 70, between([9, 51], [13, 41])),
        side('South side', 160),
        side('West side', 250, between([13, 40], [14, 56])),
        side('North side', 340, between([11, 14], [19, 25])),
    ],
};
const withSides = (...sides) => ({ ...DAY, sides });

const SKY = {
    sun: { cloud_cover: 10, precipitation_probability: 5, precipitation: 0, weather_code: 1 },
    cloud: { cloud_cover: 95, precipitation_probability: 10, precipitation: 0, weather_code: 3 },
    rain: { cloud_cover: 97, precipitation_probability: 95, precipitation: 1.1, weather_code: 61 },
};

/**
 * A stay's answer at `now`. `sky(hour)` names each hour's sky, or null for an hour with no forecast; with no `sky`
 * at all the weather is down. `raining` is rain in the current reading.
 */
function answer(now, sky = () => 'sun', { day = DAY, pick = null, raining = false } = {}) {
    const hours = Array.from({ length: 24 }, (_, hour) => hour);
    const hourly = sky && {
        time: hours.map(hour => `2026-12-18T${String(hour).padStart(2, '0')}:00`),
        ...Object.fromEntries(Object.keys(SKY.sun).map(key => [key, hours.map(hour => SKY[sky(hour)]?.[key] ?? null)])),
    };
    const forecast = venueSunForecast({
        venue: { lat: DAY.lat, lng: DAY.lng }, now,
        weather: sky ? { utcOffsetSeconds: 11 * 3600, hourly, precipitation: raining ? 1.2 : 0 } : null,
    });
    const plan = buildingSunView({ day, now, picked: pick, range: { start: 5, end: 21 }, forecast, sky: skyNow(forecast) });
    return stayAnswer({ day, plan, now, forecast, sky: skyNow(forecast) });
}
/** Its two lines. */
const words = (...input) => {
    const { headline, line } = answer(...input);
    return [headline, line];
};
const until = (hour, before, after) => at => (at < hour ? before : after);

describe('stayAnswer while the sun is out', () => {
    it('leads with the side in the sun and when that side loses it', () => {
        const { state, headline, line } = answer(at(17, 46));
        assert.deepEqual({ state, headline, line }, { state: 'sun', headline: 'Sun on the north side', line: 'Until 7:25pm' });
    });

    it('gives each side its own end when two are in the sun', () => {
        assert.deepEqual(words(at(12)), ['Sun on the east and north sides', 'East until 1:41pm, north until 7:25pm']);
    });

    it('says once when they lose it together', () => {
        const day = withSides(side('East side', 90, between([9, 0], [14, 0])), side('North side', 0, between([10, 0], [14, 0])));
        assert.deepEqual(words(at(12), undefined, { day }), ['Sun on the east and north sides', 'Until 2pm']);
    });

    it('with three or more, says which keeps it longest', () => {
        const day = withSides(side('North side', 340, between([11, 14], [19, 25])), side('East side', 70, between([9, 51], [13, 41])),
            side('South-east side', 115, between([7, 0], [12, 20])));
        assert.deepEqual(words(at(12), undefined, { day }),
            ['Sun on the south-east, east and north sides', 'North longest, until 7:25pm']);
    });

    it('stops at the cloud or rain that comes before the sides lose the sun', () => {
        assert.deepEqual(words(at(15), until(17, 'sun', 'cloud')), ['Sun on the north side', 'Until 5pm, then cloud']);
        assert.equal(answer(at(15), until(17, 'sun', 'rain')).line, 'Until 5pm, then rain likely');
        assert.equal(answer(at(12), until(17, 'sun', 'cloud')).line, 'East until 1:41pm, north until 5pm, then cloud');
        assert.equal(answer(at(12), until(13, 'sun', 'cloud')).line, 'Until 1pm, then cloud');
        // Cloud after the last side is done changes nothing for the guest.
        assert.equal(answer(at(15), until(20, 'sun', 'cloud')).line, 'Until 7:25pm');
    });

    it('names the next side when none has the sun yet', () => {
        const { state, headline, line } = answer(at(8));
        assert.deepEqual({ state, headline, line }, { state: 'shade', headline: 'No direct sun on any side', line: 'Next sun on the east side from 9:51am' });
    });

    it('does not promise the next side sun while cloud is forecast', () => {
        assert.equal(answer(at(8), hour => (hour >= 9 && hour < 12 ? 'cloud' : 'sun')).line, 'Next sun on the east and north sides from 12pm');
    });

    it('says the sides are done while the open sky is still sunny', () => {
        assert.deepEqual(words(at(20)), ['No direct sun on any side', 'No more sun today']);
    });

    it('speaks for the modelled sides only when one has no estimate', () => {
        const day = withSides(...DAY.sides.slice(0, 3), { ...DAY.sides[3], windows: [], totalMinutes: null });
        assert.equal(answer(at(8), undefined, { day }).headline, 'No direct sun on the modelled sides');
    });

    it('says a building in shade all day has none, rather than no more', () => {
        const day = withSides(side('South side', 180), side('West side', 270));
        assert.deepEqual(words(at(12), undefined, { day }), ['No direct sun on any side', 'Shade all day']);
    });
});

describe('stayAnswer when the sky decides', () => {
    it('makes the sky the headline in cloud, and says which side the sun returns to', () => {
        assert.deepEqual(words(at(15, 30), until(17, 'cloud', 'sun')), ['Cloudy', 'Next sun on the north side from 5pm']);
    });

    it('ignores sun that only returns after every side is done', () => {
        // Clear again at 8pm: the open sky has sun until 8:41pm, the building has none.
        assert.deepEqual(words(at(15, 30), until(20, 'cloud', 'sun')), ['Cloudy', 'No more sun today']);
    });

    it('says raining only for rain in the reading now', () => {
        assert.deepEqual(words(at(15, 30), () => 'rain'), ['Rain likely', 'No more sun today']);
        assert.equal(answer(at(15, 30), () => 'rain', { raining: true }).headline, 'Raining');
        assert.equal(answer(at(15, 30), () => 'rain', { raining: true, pick: 17 }).headline, 'Rain likely');
    });

    it('before sunrise names the first side, or says none is forecast', () => {
        assert.deepEqual(words(at(5)), ['Before sunrise', 'Next sun on the east side from 9:51am']);
        assert.equal(answer(at(5), () => 'cloud').line, 'No direct sun is forecast today');
    });

    it('after sunset says so', () => {
        const { state, headline, line } = answer(at(21, 30));
        assert.deepEqual({ state, headline, line }, { state: 'dark', headline: 'After dark', line: 'The sun has set' });
    });
});

describe('stayAnswer for the hour picked', () => {
    it('is that hour, at its own sky', () => {
        const { isNow, when, spokenWhen, headline, line, slider } = answer(at(12), until(17, 'sun', 'cloud'), { pick: 15 });
        assert.deepEqual({ isNow, when, spokenWhen, headline, line }, {
            isNow: false, when: '3pm', spokenWhen: 'At 3pm', headline: 'Sun on the north side', line: 'Until 5pm, then cloud',
        });
        assert.deepEqual([slider.value, slider.valueText], [15, '3pm: Sun on the north side']);
        assert.deepEqual(words(at(12), until(17, 'sun', 'cloud'), { pick: 18 }), ['Cloudy', 'No more sun today']);
        assert.deepEqual(words(at(12), undefined, { pick: 7 }), ['No direct sun on any side', 'Next sun on the east side from 9:51am']);
    });

    it('is now until one is picked', () => {
        const { isNow, when, spokenWhen, slider } = answer(at(17, 46));
        assert.deepEqual([isNow, when, spokenWhen, slider.value, slider.valueText], [true, 'Now', 'Right now', 17, 'Now: Sun on the north side']);
    });
});

describe('stayAnswer without today’s forecast', () => {
    it('says clear-sky sun while the weather is down', () => {
        assert.deepEqual(words(at(12), null), ['Clear-sky sun on the east and north sides', 'East until 1:41pm, north until 7:25pm']);
        assert.deepEqual(words(at(8), null), ['No direct sun on any side', 'Next clear-sky sun on the east side from 9:51am']);
        assert.deepEqual(words(at(21, 30), null), ['After dark', 'The sun has set']);
    });

    it('does not say no more sun for hours the forecast doesn’t cover', () => {
        assert.equal(answer(at(15, 30), until(17, 'cloud', null)).line, 'Next clear-sky sun on the north side from 5pm');
    });

    it('gives another date by name, with nothing from today’s weather', () => {
        // Melbourne, 15 July 2027: UTC+10.
        const july = (hour, minute = 0) => new Date(Date.UTC(2027, 6, 15, hour - 10, minute));
        const day = {
            ...DAY, date: '2027-07-15', sunrise: july(7, 32), sunset: july(17, 18),
            sides: [
                { id: 'east', name: 'East side', bearing: 70, totalMinutes: 180, windows: [{ start: july(9, 5), end: july(12, 5) }] },
                { id: 'north', name: 'North side', bearing: 340, totalMinutes: 300, windows: [{ start: july(11, 0), end: july(16, 0) }] },
            ],
        };
        const rainy = () => 'rain';
        const { isNow, when, spokenWhen, state, headline, line, slider, hold } = answer(at(11, 20), rainy, { day });
        assert.deepEqual({ isNow, when, spokenWhen, state, headline, line }, {
            isNow: false, when: 'Thu 15 Jul, 11am', spokenWhen: 'On Thu 15 Jul at 11am', state: 'sun',
            headline: 'Clear-sky sun on the east and north sides', line: 'East until 12:05pm, north until 4pm',
        });
        assert.deepEqual([slider.range, slider.value, slider.valueText],
            [{ start: 8, end: 17 }, 11, 'Thu 15 Jul, 11am: Clear-sky sun on the east and north sides']);
        assert.deepEqual(slider.track.map(part => part.tone), ['shade', 'sun', 'shade']);
        assert.deepEqual([hold.when, hold.button], ['Thu 15 Jul, 12pm', false]);
        assert.deepEqual(words(at(11), rainy, { day, pick: 8 }), ['No direct sun on any side', 'Next clear-sky sun on the east side from 9:05am']);
        assert.deepEqual(words(at(11), rainy, { day, pick: 17 }), ['No direct sun on any side', 'No more sun that day']);
    });
});

describe('the stay’s slider and the room its words need', () => {
    it('is gold while any side has the sun, hatched where the sky hides it', () => {
        assert.deepEqual(answer(at(12)).slider.track.map(part => part.tone), ['night', 'shade', 'sun', 'shade', 'night']);
        assert.deepEqual(answer(at(12), hour => (hour === 15 ? 'rain' : 'sun')).slider.track.map(part => part.tone),
            ['night', 'shade', 'sun', 'hidden', 'sun', 'shade', 'night']);
    });

    it('lists everything the day can say, once, so the card can keep room for the longest', () => {
        const { hold } = answer(at(12), until(17, 'sun', 'cloud'));
        assert.deepEqual([...hold.headlines].sort(), ['After dark', 'Before sunrise', 'Cloudy', 'No direct sun on any side',
            'Sun on the east and north sides', 'Sun on the east side', 'Sun on the west and north sides', 'Sun on the north side'].sort());
        assert.deepEqual([hold.when, hold.button], ['12pm', true]);
        assert.ok(hold.lines.includes('East until 1:41pm, north until 5pm, then cloud'));
        assert.ok(hold.lines.includes('No more sun today'));
        assert.equal(new Set(hold.lines).size, hold.lines.length);
    });
});

describe('sidesPhrase', () => {
    it('joins the sides, says a shared name once, and leaves a room its own name', () => {
        assert.equal(sidesPhrase(['North side']), 'the north side');
        assert.equal(sidesPhrase(['East side', 'North-west side', 'East side']), 'the east and north-west sides');
        assert.equal(sidesPhrase(['Deluxe King']), 'Deluxe King');
        assert.equal(sidesPhrase(['Deluxe King', 'North side']), 'Deluxe King and the north side');
    });
});

describe('stayAnswer without enough to go on', () => {
    it('leaves the card its own line when there is no building to read', () => {
        assert.equal(answer(at(12), undefined, { day: withSides() }), null);
        assert.equal(stayAnswer({ day: null, plan: null, now: at(12) }), null);
    });
});
