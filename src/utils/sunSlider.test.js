import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { modelSky, sideStretches, sliderHours, sliderTrack } from './sunSlider.js';

const DAY = { start: 6, end: 20 };
const SUN_TIMES = { sunrise: 6.52, sunset: 19.68 };
const clear = () => 'sun';
const tones = track => track.map(part => part.tone);
const at = (hour, { start, end } = DAY) => (hour - start) / (end - start);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.002, `${actual} is not ${expected}`);

/** Every track covers the slider once, end to end. */
function assertJoined(track) {
    assert.equal(track[0].from, 0);
    assert.equal(track.at(-1).to, 1);
    track.forEach((part, index) => {
        assert.ok(part.to > part.from, 'a stretch has a width');
        if (index) assert.equal(part.from, track[index - 1].to, 'no gap and no overlap');
    });
}

describe('sliderTrack', () => {
    it('is gold for the sun between two stretches of night, to the minute', () => {
        const track = sliderTrack(DAY, { ...SUN_TIMES, stretches: [{ start: 6.87, end: 19.6 }], skyAt: clear });
        assertJoined(track);
        // The buildings hold the sun back a few minutes at each end. That is less than one step of the slider,
        // so the night runs up to the gold rather than leaving a sliver between them.
        assert.deepEqual(tones(track), ['night', 'sun', 'night']);
        near(track[1].from, at(6.87));
        near(track[1].to, at(19.6));
    });

    it('shows an hour or more of shade after sunrise, and any shade between two spells of sun', () => {
        const track = sliderTrack(DAY, { ...SUN_TIMES, stretches: [{ start: 7.6, end: 12 }, { start: 12.3, end: 19 }], skyAt: clear });
        assertJoined(track);
        assert.deepEqual(tones(track), ['night', 'shade', 'sun', 'shade', 'sun', 'night']);
        near(track[1].from, at(6.52));
        near(track[3].to, at(12.3));
    });

    it('hatches the hours cloud or rain hides, and only where the buildings let the sun in', () => {
        const skyAt = hour => (hour >= 12 && hour < 14 ? 'cloud' : hour >= 16 ? 'rain' : 'sun');
        const track = sliderTrack(DAY, { ...SUN_TIMES, stretches: [{ start: 9, end: 17.5 }], skyAt });
        assertJoined(track);
        assert.deepEqual(tones(track), ['night', 'shade', 'sun', 'hidden', 'sun', 'hidden', 'shade', 'night']);
        near(track[3].from, at(12));
        near(track[3].to, at(14));
        near(track[5].to, at(17.5));
    });

    it('ends on night when its last hour is mostly after dark, as the headline says there', () => {
        // Sunset at 8:05pm: the 8pm stop reads "After dark", so the gold can't run under it.
        const late = { sunrise: 6.03, sunset: 20.08 };
        const track = sliderTrack({ start: 5, end: 20 }, { ...late, stretches: [{ start: 6.03, end: 20.08 }], skyAt: clear });
        assertJoined(track);
        assert.deepEqual(tones(track), ['night', 'sun', 'night']);
        assert.ok(track[2].from > 0.97 && track[2].from < 0.99, 'just before the last stop');
        // With the evening on the slider too, the sun ends at sunset.
        const evening = sliderTrack({ start: 5, end: 22 }, { ...late, stretches: [{ start: 6.03, end: 20.08 }], skyAt: clear });
        near(evening[2].from, (20.08 - 5) / 17);
    });

    it('is plain between two windows, and all day where the sun never reaches', () => {
        const two = sliderTrack(DAY, { ...SUN_TIMES, stretches: [{ start: 8, end: 10 }, { start: 14, end: 16 }], skyAt: clear });
        assert.deepEqual(tones(two), ['night', 'shade', 'sun', 'shade', 'sun', 'shade', 'night']);
        assert.deepEqual(tones(sliderTrack(DAY, { ...SUN_TIMES, stretches: [], skyAt: clear })), ['night', 'shade', 'night']);
    });

    it('draws no night without sun times, and keeps clear-day gold where the sky is not forecast', () => {
        const track = sliderTrack(DAY, { stretches: [{ start: 8, end: 18 }], skyAt: () => 'unknown' });
        assertJoined(track);
        assert.deepEqual(tones(track), ['shade', 'sun', 'shade']);
        assert.deepEqual(tones(sliderTrack(DAY, { stretches: [{ start: 8, end: 18 }] })), ['shade', 'sun', 'shade']);
    });

    it('keeps to the slider when the sun outlasts it, and says nothing about a slider with one hour', () => {
        const winter = sliderTrack({ start: 8, end: 16 }, { sunrise: 7.5, sunset: 17.2, stretches: [{ start: 7.5, end: 17.2 }], skyAt: clear });
        assertJoined(winter);
        assert.deepEqual(winter, [{ from: 0, to: 1, tone: 'sun' }]);
        assert.deepEqual(sliderTrack({ start: 12, end: 12 }, { ...SUN_TIMES, stretches: [{ start: 9, end: 15 }], skyAt: clear }), [{ from: 0, to: 1, tone: 'sun' }]);
        assert.deepEqual(sliderTrack({ start: 21, end: 21 }, { ...SUN_TIMES, stretches: [], skyAt: clear }), [{ from: 0, to: 1, tone: 'night' }]);
        assert.deepEqual(sliderTrack(null, { stretches: [] }), []);
    });
});

describe('modelSky', () => {
    it('reads each hour, and gives a mostly dark hour the daylight beside it', () => {
        const model = { lanes: [
            { hour: 6, sky: 'night' }, { hour: 7, sky: 'cloud' }, { hour: 8, sky: 'sun' },
            { hour: 18, sky: 'rain' }, { hour: 19, sky: 'night' }, { hour: 20, sky: 'night' },
        ] };
        const skyAt = modelSky(model);
        assert.equal(skyAt(7.5), 'cloud');
        assert.equal(skyAt(8.2), 'sun');
        assert.equal(skyAt(6.9), 'cloud');
        assert.equal(skyAt(19.4), 'rain');
        assert.equal(skyAt(12), 'unknown');
        assert.equal(modelSky(null)(12), 'unknown');
    });
});

describe('sideStretches', () => {
    const melbourne = (hour, minute = 0) => new Date(Date.UTC(2026, 9, 18, hour + 13, minute));
    const side = (...windows) => ({ windows: windows.map(([start, end]) => ({ start, end })) });

    it('joins the hours when any side has the sun', () => {
        const day = { timeZone: 'Australia/Melbourne', sides: [
            side([melbourne(7), melbourne(13, 48)]), side([melbourne(9), melbourne(17, 19)]), side(), side([melbourne(18), melbourne(19)]),
        ] };
        const stretches = sideStretches(day);
        assert.equal(stretches.length, 2);
        near(stretches[0].start, 7);
        near(stretches[0].end, 17 + 19 / 60);
        near(stretches[1].start, 18);
        near(stretches[1].end, 19);
    });

    it('has none without sides', () => {
        assert.deepEqual(sideStretches({ timeZone: 'Australia/Melbourne', sides: [] }), []);
        assert.deepEqual(sideStretches(null), []);
    });
});

describe('sliderHours', () => {
    it('labels every third hour, and the last one when there is room for it', () => {
        assert.deepEqual(sliderHours({ start: 6, end: 20 }).map(mark => mark.label), ['6am', '9am', '12pm', '3pm', '6pm', '8pm']);
        assert.deepEqual(sliderHours({ start: 6, end: 19 }).map(mark => mark.label), ['6am', '9am', '12pm', '3pm', '6pm']);
        assert.deepEqual(sliderHours({ start: 5, end: 21 }).map(mark => mark.label), ['6am', '9am', '12pm', '3pm', '6pm', '9pm']);
    });

    it('puts each label where the thumb sits at that hour', () => {
        const marks = sliderHours({ start: 6, end: 20 });
        assert.equal(marks[0].at, 0);
        near(marks[2].at, 6 / 14);
        assert.equal(marks.at(-1).at, 1);
        assert.deepEqual(sliderHours({ start: 12, end: 12 }), [{ hour: 12, at: 0, label: '12pm' }]);
        assert.deepEqual(sliderHours(null), []);
    });
});
