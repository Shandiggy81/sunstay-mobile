import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { demoVenues } from '../data/demoVenues.js';
import { partnerStayBoard, seatingStrip, serviceVisitHours, venueFacts } from './partnerBoard.js';

const ZONE = 'Australia/Melbourne';
const at = (day, hour, minute = 0) => new Date(Date.UTC(2026, 9, day, hour - 11, minute));
const GARDEN = { label: 'beer garden', icon: 'beer-garden' };
const BEST = { tone: 'sun', value: 'Now – 8pm', note: 'Full sun, light wind' };
const open = { status: 'open', start: at(19, 12), end: at(19, 17) };

describe('serviceVisitHours', () => {
    it('keeps suggestions inside the service', () => {
        assert.deepEqual(serviceVisitHours(open, at(19, 12, 15), ZONE), { minuteNow: 735, windows: [{ start: 735, end: 1020 }] });
        assert.deepEqual(serviceVisitHours({ status: 'today', start: at(19, 17), end: at(20, 1) }, at(19, 12), ZONE), { minuteNow: 720, windows: [{ start: 1020, end: 1440 }] });
    });
    it('has nothing to say about another day, or without hours', () => {
        assert.equal(serviceVisitHours({ ...open, status: 'tomorrow' }, at(19, 12), ZONE), null);
        assert.equal(serviceVisitHours(null, at(19, 12), ZONE), null);
    });
});

describe('seatingStrip', () => {
    const now = at(19, 12);
    it('shows the guest card’s best time, with the gust tip in place of its note', () => {
        assert.deepEqual(seatingStrip({ space: GARDEN, best: BEST, service: open, now }),
            { tone: 'sun', label: 'Best time to seat people outside', value: 'Now – 8pm', note: 'Full sun, light wind', gusts: false });
        const tip = { key: 'wind', time: at(19, 15).toISOString(), timeLabel: '3pm' };
        assert.equal(seatingStrip({ space: GARDEN, best: BEST, service: open, tip, now }).note, 'Gusty from 3pm. Check umbrellas and loose furniture.');
        assert.equal(seatingStrip({ space: GARDEN, best: BEST, service: open, tip: { ...tip, time: now.toISOString() }, now }).note,
            'Gusty at times. Check umbrellas and loose furniture.');
    });
    it('needs an outdoor area of the venue’s own, something to judge, and a service today', () => {
        assert.equal(seatingStrip({ space: null, best: BEST, service: open, now }), null);
        assert.equal(seatingStrip({ space: { label: 'pool area', communal: true }, best: BEST, now }), null);
        assert.equal(seatingStrip({ space: GARDEN, best: null, service: open, now }), null);
        assert.equal(seatingStrip({ space: GARDEN, best: BEST, service: { ...open, status: 'tomorrow' }, now }), null);
    });
});

describe('venueFacts', () => {
    const day = { rainChance: 20, feelsLike: 16.4, wind: { now: { kmh: 12, gustKmh: 37 } } };
    const values = facts => facts.map(fact => `${fact.label}: ${fact.value}`);
    it('leads with the outdoor area’s sun, or the chance of rain without one', () => {
        const sunLine = { icon: 'sun', label: 'Beer garden', value: 'Sun until 8:40pm' };
        assert.deepEqual(values(venueFacts({ sunLine, day, service: open })), ['Beer garden: Sun to 8:40pm', 'Feels like: 16°', 'Gusts: 37 km/h']);
        assert.deepEqual(values(venueFacts({ day, service: open })), ['Chance of rain: 20%', 'Feels like: 16°', 'Gusts: 37 km/h']);
    });
    it('says now’s readings are now’s before opening, and never makes one up', () => {
        assert.deepEqual(values(venueFacts({ day, service: { ...open, status: 'today' } })).slice(1), ['Feels like now: 16°', 'Gusts now: 37 km/h']);
        assert.deepEqual(venueFacts({ day: null, service: open }), []);
        assert.deepEqual(venueFacts({ day, service: { ...open, status: 'tomorrow' } }), []);
    });
});

describe('partnerStayBoard', () => {
    const hotel = demoVenues.find(venue => venue.id === 'dv-17');
    const board = now => partnerStayBoard({ venue: hotel, lead: 'rooms', date: '2026-10-19', now });
    it('lists each modelled side clockwise from north, with its sun through the day', () => {
        const { sides, plan, facts } = board(at(19, 12, 15));
        assert.deepEqual(sides.map(side => side.name), sides.toSorted((a, b) => a.bearing - b.bearing).map(side => side.name));
        assert.ok(plan.view);
        assert.equal(facts[0].label, 'Sunniest side');
        for (const side of sides) assert.match(side.status, /^(Until|Ended|From|Shade|No )/);
    });
    it('without a forecast it says clear-sky sun, not that rooms have the sun', () => {
        assert.match(board(at(19, 12, 15)).title, /^Clear-sky sun/);
    });
    it('a stay with no modelled sides makes nothing up', () => {
        const bare = partnerStayBoard({ venue: { ...hotel, roomTypes: [] }, lead: 'rooms', date: '2026-10-19', now: at(19, 12) });
        assert.deepEqual([bare.title, bare.sides, bare.facts, bare.plan], [null, [], [], null]);
        assert.match(bare.detail, /No sides of your building are modelled yet/);
    });
});
