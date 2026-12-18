import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { staySunNow } from './staySunNow.js';
import { venueSunForecast } from './venueSun.js';

// Melbourne daylight time, 18 Dec 2026: UTC+11, sun up 5:54am to 8:41pm.
const at = (hour, minute = 0) => new Date(Date.UTC(2026, 11, 18, hour - 11, minute));
const between = (from, to) => ({ start: at(...from), end: at(...to) });
// The Pullman Melbourne City Centre's four modelled sides that day.
const DAY = {
    date: '2026-12-18', timeZone: 'Australia/Melbourne', lat: -37.81, lng: 144.97,
    sunrise: at(5, 54), sunset: at(20, 41),
    sides: [
        { id: 'east', name: 'East side', bearing: 70, totalMinutes: 230, windows: [between([9, 51], [13, 41])] },
        { id: 'south', name: 'South side', bearing: 160, totalMinutes: 0, windows: [] },
        { id: 'west', name: 'West side', bearing: 250, totalMinutes: 76, windows: [between([13, 40], [14, 56])] },
        { id: 'north', name: 'North side', bearing: 340, totalMinutes: 491, windows: [between([11, 14], [19, 25])] },
    ],
};

const SKY = {
    sun: { cloud_cover: 10, precipitation_probability: 5, precipitation: 0, weather_code: 1 },
    cloud: { cloud_cover: 95, precipitation_probability: 10, precipitation: 0, weather_code: 3 },
    rain: { cloud_cover: 97, precipitation_probability: 95, precipitation: 1.1, weather_code: 61 },
};

/** `skyAt(hour)` names each hour's sky; with none, there is no forecast at all. */
function sunNow(now, skyAt = () => 'sun') {
    const hours = Array.from({ length: 24 }, (_, hour) => hour);
    const hourly = skyAt && {
        time: hours.map(hour => `2026-12-18T${String(hour).padStart(2, '0')}:00`),
        ...Object.fromEntries(Object.keys(SKY.sun).map(key => [key, hours.map(hour => SKY[skyAt(hour)][key])])),
    };
    const forecast = venueSunForecast({
        venue: { lat: DAY.lat, lng: DAY.lng }, now,
        weather: skyAt ? { utcOffsetSeconds: 11 * 3600, hourly } : null,
    });
    return staySunNow({ day: DAY, now, forecast });
}

describe('staySunNow while the sun is out', () => {
    it('leads with the side in the sun and when that side loses it', () => {
        assert.deepEqual(sunNow(at(17, 46)), {
            title: 'Sun on the north side', icon: 'sun', sentence: 'Until 7:25pm today.',
        });
    });

    it('gives each side its own end when several are in the sun', () => {
        assert.deepEqual(sunNow(at(12)), {
            title: 'Sun on the east side and north side', icon: 'sun',
            sentence: 'East side until 1:41pm. North side until 7:25pm.',
        });
    });

    it('says when cloud or rain is due before the side loses the sun', () => {
        assert.equal(sunNow(at(15), hour => (hour >= 17 ? 'cloud' : 'sun')).sentence, 'Until 7:25pm today. Cloud is due from 5pm.');
        assert.equal(sunNow(at(15), hour => (hour >= 17 ? 'rain' : 'sun')).sentence, 'Until 7:25pm today. Rain is likely from 5pm.');
        // Cloud after the last side is done changes nothing for the guest.
        assert.equal(sunNow(at(15), hour => (hour >= 20 ? 'cloud' : 'sun')).sentence, 'Until 7:25pm today.');
    });

    it('names the next side when none is in the sun yet, without a sun beside it', () => {
        assert.deepEqual(sunNow(at(8)), {
            title: 'No direct sun on the modelled sides', icon: 'shaded', sentence: 'Next sun on the east side from 9:51am.',
        });
    });

    it('does not promise the next side sun while cloud is forecast', () => {
        assert.equal(sunNow(at(8), hour => (hour >= 9 && hour < 12 ? 'cloud' : 'sun')).sentence,
            'Next sun on the east side and north side from 12pm.');
    });

    it('says the sides are done while the open sky is still sunny', () => {
        assert.deepEqual(sunNow(at(20)), {
            title: 'No direct sun on the modelled sides', icon: 'shaded', sentence: 'No more direct sun on any side today.',
        });
    });
});

describe('staySunNow when the sky decides', () => {
    it('keeps the sky as the headline in cloud, and says which side the sun returns to', () => {
        assert.deepEqual(sunNow(at(15, 30), hour => (hour < 17 ? 'cloud' : 'sun')), {
            title: null, icon: null, sentence: 'Cloud is blocking the sun right now. Next sun on the north side from 5pm.',
        });
    });

    it('ignores sun that only returns after every side is done', () => {
        // Clear again at 8pm: the open sky has sun until 8:41pm, the building has none.
        assert.equal(sunNow(at(15, 30), hour => (hour < 20 ? 'cloud' : 'sun')).sentence,
            'Cloud is blocking the sun right now. No more direct sun is forecast today.');
    });

    it('leads with the rain when rain is likely', () => {
        assert.equal(sunNow(at(15, 30), () => 'rain').sentence, 'Rain likely right now. No more direct sun is forecast today.');
    });

    it('before sunrise names the first side, or says none is forecast', () => {
        assert.deepEqual(sunNow(at(5)), { title: null, icon: null, sentence: 'Next sun on the east side from 9:51am.' });
        assert.equal(sunNow(at(5), () => 'cloud').sentence, 'No direct sun is forecast today.');
    });

    it('after sunset gives no open-sky total', () => {
        assert.deepEqual(sunNow(at(21, 30)), { title: null, icon: null, sentence: 'The sun has set for today.' });
    });
});

describe('staySunNow without enough to go on', () => {
    it('leaves the card its own line when there is no forecast', () => {
        assert.equal(sunNow(at(12), null), null);
    });

    it('leaves the card its own line when no side has an estimate', () => {
        const forecast = venueSunForecast({ venue: { lat: DAY.lat, lng: DAY.lng }, weather: null, now: at(12) });
        assert.equal(staySunNow({ day: { ...DAY, sides: [] }, now: at(12), forecast }), null);
        assert.equal(staySunNow({ day: null, now: at(12), forecast }), null);
        assert.equal(staySunNow({ day: DAY, now: at(12), forecast: null }), null);
    });

    it('is only for today: another date on the day says nothing about now', () => {
        const forecast = venueSunForecast({ venue: { lat: DAY.lat, lng: DAY.lng }, weather: null, now: at(12) });
        assert.equal(staySunNow({ day: { ...DAY, date: '2027-01-15' }, now: at(12), forecast }), null);
    });
});
