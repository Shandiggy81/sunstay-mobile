import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoVenues } from '../data/demoVenues.js';
import { partnerProfile } from './partnerStay.js';
import { partnerServiceHours } from './partnerToday.js';
import {
    PARTNER_TABS, accessSummary, eventsSummary, outdoorSetupSummary, partnerListingRows, partnerSheet, partnerTabs, partnerTaskDestination, tagsSummary,
} from './partnerListing.js';

const byId = id => demoVenues.find(venue => venue.id === id);
const corner = byId('dv-18');      // Live music pub, listed "Tue–Sun 12pm–late"
const lancemore = byId('dv-17');   // Boutique hotel with a lobby bar: specials and events
const quest = byId('dv-melb-stay-08'); // Serviced apartments: no specials, no events
const clock = { today: '2026-10-19', nowMinutes: 12 * 60 }; // Monday noon
const TRIVIA = { title: 'Trivia night', kind: 'trivia', date: '2026-10-19', start: '19:30' };
const OPEN_MIC = { title: 'Open mic', kind: 'live-music', date: '2026-10-22', start: '20:00' };

test('three tabs for every partner type; a hotel’s second holds its rooms, so it says Rooms', () => {
    assert.deepEqual(PARTNER_TABS.map(tab => [tab.key, tab.label]), [['today', 'Today'], ['sun', 'Sun'], ['listing', 'Listing']]);
    assert.equal(partnerTabs(partnerProfile(corner)), PARTNER_TABS);
    assert.deepEqual(partnerTabs(partnerProfile(lancemore)).map(tab => [tab.key, tab.label]), [['today', 'Today'], ['sun', 'Rooms'], ['listing', 'Listing']]);
});

test('a pub’s listing: events, hours, access, outdoor setup and tags, each saying what it holds', () => {
    const empty = partnerListingRows({ profile: partnerProfile(corner), serviceHours: partnerServiceHours(corner), clock });
    assert.deepEqual(empty.map(row => [row.key, row.title, row.value, row.empty, row.note]), [
        ['events', 'Tonight & events', 'None added yet', true, null],
        ['hours', 'Service hours', 'Mon closed · Tue to Sun 12pm to late', false, 'From your listing'],
        ['access', 'Access facts', 'Not filled in yet', true, null],
        ['areas', 'Areas', 'Not set up yet', true, null],
        ['outdoor', 'Outdoor setup', 'Not filled in yet', true, null],
        ['menu', 'Menu and allergies', 'Not filled in yet', true, null],
        ['tags', 'Your venue’s tags', 'None yet', true, null],
    ]);

    const tools = {
        events: [TRIVIA, OPEN_MIC],
        access: { access_step_free_entry: true, access_entry_steps: null, access_lift: null, access_lift_floors: null,
            access_accessible_toilet: null, access_toilet_level: null, access_toilet_distance_m: null },
        outdoor: { seats: 24, umbrellas: true, awning: false, retractableRoof: false, heaters: true, dogFriendly: false },
        happyHour: { deal: 'Pints $8' },
        areas: [{ id: 'a1', name: 'Front bar', kind: 'inside', kids: 'adult' }, { id: 'a2', name: 'Beer garden', kind: 'open' }],
        menu: { options: ['vegan', 'gluten-free'], allergens: 'talk' },
    };
    const tags = ['Beer garden', 'Live music', 'Dog friendly', 'Pool table', 'Footy'];
    const filled = partnerListingRows({ profile: partnerProfile(corner), tools, serviceHours: { hours: {}, source: 'set' }, tags, clock });
    assert.deepEqual(filled.map(row => [row.key, row.value, row.note]), [
        ['events', '2 coming up · next Trivia night · Tonight 7:30pm', null],
        ['hours', 'Not set yet', null],
        ['access', 'Step-free entry · Lift and toilet not sure yet', null],
        ['areas', 'Front bar · Beer garden · rules for 1', null],
        ['outdoor', '24 outdoor seats · Umbrellas · Outdoor heaters', null],
        ['menu', 'Vegan, Gluten-free options · allergy answer set', null],
        ['tags', '5 of 8 · Beer garden, Live music, Dog friendly and 2 more', null],
    ]);
    // A pub sets today's special from Today's list, so it isn't repeated here.
    assert.ok(!filled.some(row => row.key === 'special'));
});

test('stays list their special and events only when their type has them; hours and outdoor setup are for venues', () => {
    const hotel = partnerListingRows({ profile: partnerProfile(lancemore), tools: { happyHour: { deal: '  Spritz $12 ' } }, clock });
    assert.deepEqual(hotel.map(row => [row.key, row.value]),
        [['special', '“Spritz $12”'], ['events', 'None added yet'], ['access', 'Not filled in yet'], ['tags', 'None yet']]);
    assert.deepEqual(partnerListingRows({ profile: partnerProfile(quest), clock }).map(row => row.key), ['access', 'tags']);
});

test('access facts say what is known, then what isn’t yet', () => {
    const facts = (entry, lift, toilet, steps = null) => ({ access_step_free_entry: entry, access_entry_steps: steps, access_lift: lift, access_accessible_toilet: toilet });
    assert.equal(accessSummary(facts(true, true, true)), 'Step-free entry · Lift · Accessible toilet');
    assert.equal(accessSummary(facts(false, false, false, 3)), '3 steps at the entry · No lift · No accessible toilet');
    assert.equal(accessSummary(facts(false, null, true)), 'Steps at the entry · Accessible toilet · Lift not sure yet');
    assert.equal(accessSummary(facts(null, null, null, 1)), '1 step at the entry · Lift and toilet not sure yet');
    assert.equal(accessSummary(facts(null, true, null)), 'Lift · Entry and toilet not sure yet');
    assert.equal(accessSummary(facts(null, null, null)), null);
    assert.equal(accessSummary(null), null);
});

test('outdoor setup, tags and events read as one short line each', () => {
    assert.equal(outdoorSetupSummary({ seats: 0, umbrellas: false, awning: true, retractableRoof: true, heaters: false, dogFriendly: true }),
        'Awning · Retractable roof · Dog friendly');
    assert.equal(outdoorSetupSummary(null), null);
    assert.equal(tagsSummary(['Rooftop', ' ', 'Sunset views ']), '2 of 8 · Rooftop, Sunset views');
    assert.equal(tagsSummary(['Cozy', 'Rooftop']), '2 of 8 · Cosy, Rooftop');
    assert.equal(tagsSummary([]), null);
    assert.equal(eventsSummary([OPEN_MIC], clock), 'Open mic · Thu 8pm');
    // Past events drop off: an event that started over an hour ago isn't coming up.
    assert.equal(eventsSummary([{ ...TRIVIA, start: '10:00' }], clock), null);
    assert.equal(eventsSummary(null, clock), null);
});

test('Today’s tasks lead to a sheet, a stay’s editors on the Sun tab, or the guest view', () => {
    for (const target of ['special', 'events', 'hours', 'outdoor', 'heating']) assert.deepEqual(partnerTaskDestination(target), { sheet: target });
    for (const target of ['rooms', 'pool', 'garden']) assert.deepEqual(partnerTaskDestination(target), { tab: 'sun', focus: target });
    assert.deepEqual(partnerTaskDestination('guest'), { view: 'guest' });
    assert.equal(partnerTaskDestination('nope'), null);
    assert.deepEqual(partnerSheet('access'), { key: 'access', title: 'Access facts', icon: 'wheelchair' });
    assert.equal(partnerSheet('toString'), null);
});
