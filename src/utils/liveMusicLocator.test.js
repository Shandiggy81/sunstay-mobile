import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLmlFeed, lmlDateRange, lmlForQuery, lmlUrl, trimLmlBody } from '../../supabase/functions/events-tonight/live-music.js';
import { dedupeEvents, eventsTonight, fetchEventsTonight, normaliseLmlEvent, normaliseLmlResponse } from './afterDarkEvents.js';

const ID = 'e9afb140-b15e-4937-ae35-78ab0cf17557';
const QUERY = { latlong: '-37.82,144.97', radius: '3', startDateTime: '2026-12-22T06:00:00Z', endDateTime: '2026-12-22T18:00:00Z' };
const now = new Date('2026-12-22T06:00:00Z');
const gig = (over = {}) => ({ id: ID, name: 'Sample jazz trio', status: 'confirmed', date: '2026-12-22',
    start_timestamp: '2026-12-22T19:00:00.000+11:00', ticketing_url: null,
    information_tags: ['Free entry', '18+'], prices: [], description: 'not for redisplay',
    venue: { name: 'Sample Bar', latitude: -37.81, longitude: 144.97, address: 'not needed' }, ...over });
test('the city date range spans Melbourne midnight, with no personal origin sent', () => {
    assert.deepEqual(lmlDateRange(QUERY), { date_from: '2026-12-22', date_to: '2026-12-23', location: 'melbourne' });
    const url = new URL(lmlUrl(lmlDateRange(QUERY)));
    assert.equal(url.origin, 'https://api.lml.live');
    assert.equal(url.searchParams.has('latlong'), false);
    assert.deepEqual(lmlDateRange({ ...QUERY, startDateTime: '2027-04-03T13:30:00Z', endDateTime: '2027-04-04T00:00:00Z' }),
        { date_from: '2027-04-04', date_to: '2027-04-04', location: 'melbourne' });
});
test('only confirmed, explicitly timed, geolocated listings survive the edge adapter', () => {
    const result = trimLmlBody([gig(), gig({ status: 'cancelled' }), gig({ start_timestamp: null }),
        gig({ start_timestamp: '2026-12-22T19:00:00' }), gig({ date: '2026-12-23' }),
        gig({ venue: { name: 'Nowhere', latitude: null, longitude: 144.97 } })]);
    assert.equal(result.length, 1);
    assert.ok(!JSON.stringify(result).includes('not for redisplay'));
    assert.ok(!JSON.stringify(result).includes('not needed'));
    assert.throws(() => trimLmlBody({ error: true }));
});
test('a warm instance coalesces date fetches across origins and radii, expires or backs off', async () => {
    let called = 0, clock = 0, failure = false;
    const get = createLmlFeed({ now: () => clock, ttl: 1000, failureTtl: 100, fetchImpl: async () => {
        called++; await Promise.resolve();
        return failure ? { ok:false } : { ok:true, json: async () => [gig()] };
    } });
    const [a,b] = await Promise.all([get(QUERY),get({ ...QUERY, radius:'10', latlong:'-37.86,144.99' })]);
    assert.equal(a.status, 'ready'); assert.deepEqual(a,b); assert.equal(called,1);
    clock = 1001; failure = true;
    assert.equal((await get(QUERY)).status,'unavailable');
    assert.equal((await get(QUERY)).status,'unavailable'); assert.equal(called,2);
    clock = 1102; failure = false; assert.equal((await get(QUERY)).status,'ready'); assert.equal(called,3);
});
test('local rows are clipped to the requested time and padded radius', () => {
    const rows = trimLmlBody([gig(), gig({ name:'Early', start_timestamp:'2026-12-22T15:00:00+11:00' }),
        gig({ name:'Far', venue:{name:'Far',latitude:-37.75,longitude:144.97} }),
        gig({ name:'Following morning',date:'2026-12-23',start_timestamp:'2026-12-23T06:00:00+11:00' })]);
    const feed = { status:'ready', events:rows };
    assert.deepEqual(lmlForQuery(feed, QUERY).events.map(g=>g.name), ['Sample jazz trio']);
    assert.deepEqual(lmlForQuery(feed, { ...QUERY, radius:'10' }).events.map(g=>g.name), ['Sample jazz trio','Far']);
});
test('client normalises honest facts (no guessed price, access, exposure or suburb)', () => {
    const opts={capturedAt:now,status:'approved'};
    const event=normaliseLmlEvent(gig(),opts);
    assert.equal(event.source,'live-music-locator'); assert.equal(event.id,'lml:'+ID);
    assert.equal(event.start,'2026-12-22T08:00:00.000Z'); assert.equal(event.isFree,true); assert.equal(event.adultsOnly,true);
    assert.equal(event.sourceUrl,'https://lml.live/gigs/'+ID);
    for(const field of ['access','suburb','exposure','priceFrom','ticketUrl']) assert.equal(event[field],null);
    assert.equal(normaliseLmlEvent(gig({prices:[{amount:'$10.00'}]}),opts).isFree,null);
    assert.equal(normaliseLmlEvent(gig({status:'cancelled'}),opts),null);
    assert.equal(normaliseLmlEvent(gig({ticketing_url:'https://user:password@x.example/'}),opts).ticketUrl,null);
    assert.equal(normaliseLmlResponse({status:'ready',events:[gig(),gig()]},opts).length,1);
    const twin={...event,id:'tm:unique',source:'ticketmaster',ticketUrl:'https://ticketmaster.com.au/event/unique'};
    assert.equal(dedupeEvents([twin,event]).length,1);
    assert.equal(dedupeEvents([twin,event])[0].source,'ticketmaster');
    assert.equal(eventsTonight([event],{now,origin:{lat:-37.82,lng:144.97},maxKm:3}).length,1);
});
test('client adds the optional feed, preserves old responses and labels partial outages', async () => {
    const base={supabaseUrl:'https://example.invalid',anonKey:'test',now,origin:{lat:-37.82,lng:144.97}};
    const call=body=>fetchEventsTonight({...base,fetchImpl:async()=>({ok:true,json:async()=>body})});
    const fresh={fetchedAt:now.toISOString(),_embedded:{events:[]}};
    assert.equal((await call(fresh)).lmlStatus,undefined);
    const result=await call({...fresh,ticketmasterStatus:'unavailable',liveMusicLocator:{status:'ready',events:[gig()],fetchedAt:now.toISOString()}});
    assert.equal(result.ok,true);assert.equal(result.events.length,1);assert.equal(result.ticketmasterStatus,'unavailable');
    const failed=await call({...fresh,liveMusicLocator:{status:'unavailable',events:[]}});
    assert.equal(failed.ok,true);assert.equal(failed.lmlStatus,'unavailable');
    assert.equal((await call({...fresh,liveMusicLocator:{status:'ready',events:[gig()],fetchedAt:'bad'}})).lmlStatus,'unavailable');
});
