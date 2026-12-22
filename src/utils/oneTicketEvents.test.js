import test from 'node:test';
import assert from 'node:assert/strict';
import {oneTicketUrl,oneTicketVenue,trimOneTicketBody,createOneTicketFeed} from '../../supabase/functions/events-tonight/one-ticket.js';
import {lmlDateRange,lmlForQuery} from '../../supabase/functions/events-tonight/live-music.js';
import {normaliseOneTicketResponse, normaliseOneTicketEvent, fetchEventsTonight, dedupeEvents} from './afterDarkEvents.js';
const NOW=new Date('2026-12-23T06:00:00Z');
const QUERY={latlong:'-37.82,144.97',radius:'3',startDateTime:'2026-12-23T06:00:00Z',endDateTime:'2026-12-23T18:00:00Z'};
const row=(over={})=>({slug:'sample-comedy',title:'Sample Comedy',start:'2026-12-23T19:30:00+11:00',online:false,venue:'Bar HumBug',
  location:'586 Little Bourke Street, Melbourne, VIC 3000',bookUrl:'https://oneticket.com.au/e/sample-comedy',currency:'AUD',priceFrom:null,free:false,
  summary:'Stand-up comedy. Free!', ...over});
test('exact reviewed address and venue name are required; similar or moved venues not guessed',()=>{
  assert.ok(oneTicketVenue('Bar HumBug','586 Little Bourke St, Melbourne VIC 3000'));
  assert.ok(oneTicketVenue('Melbourne Comedy Club','313 Flinders Ln, Melbourne, VIC 3000'));
  assert.ok(oneTicketVenue('Marrakech Lounge','25 Bank Pl Melbourne VIC 3000'));
  for(const pair of [['Bar Humbug','585 Little Bourke Street Melbourne VIC 3000'],['Other venue','586 Little Bourke Street Melbourne VIC 3000'],
    ['Bar Humbug','586 Little Bourke Street Sydney NSW 2000'],['Bar Humbug','Melbourne']]) assert.equal(oneTicketVenue(...pair),null);
});
test('only matched, timed comedy, public local rows, original seller link; no guesses from promo',()=>{
 const valid = trimOneTicketBody({events:[row()]})[0];
 assert.equal(valid.isFree,false);assert.equal(valid.priceFrom,null);assert.ok(!('summary' in valid));
 assert.equal(valid.bookUrl,'https://oneticket.com.au/e/sample-comedy');
 assert.equal(trimOneTicketBody({events:[row({free:true,priceFrom:null})]})[0].isFree,true);
 assert.equal(trimOneTicketBody({events:[row({free:true,priceFrom:10})]})[0].isFree,false);
 for(const bad of [row({online:true}),row({location:'other'}),row({start:null}),row({title:'Yoga',summary:'Yoga class'}),row({status:'cancelled'}),row({bookUrl:'https://other.example/'})])
  assert.deepEqual(trimOneTicketBody({events:[bad]}),[]);
 assert.throws(()=>trimOneTicketBody({error:'unavailable'}));
});
test('no visitor origin, bounded cursor pagination and shared date cache',async()=>{
 const url=new URL(oneTicketUrl(lmlDateRange(QUERY)));
 assert.equal(url.origin,'https://oneticket.com.au');assert.equal(url.searchParams.get('q'),'comedy');assert.equal(url.searchParams.get('city'),'Melbourne');assert.equal(url.searchParams.has('latlong'),false);
 let count=0,clock=0,failed=false;
 const get=createOneTicketFeed({now:()=>clock,ttl:1000,failureTtl:50,fetchImpl:async url=>{
  count++;if(failed)return {ok:false};
  return {ok:true,json:async()=>({events:[row()],nextCursor:new URL(url).searchParams.has('cursor')?'more':'next'})};
 }});
 const [a,b]=await Promise.all([get(QUERY),get({...QUERY,radius:'10',latlong:'-37.86,144.99'})]);
 assert.equal(count,2);assert.deepEqual(a,b);assert.equal(a.events.length,1);assert.equal(a.limited,true);
 assert.equal(lmlForQuery(a,QUERY).events.length,1);
 clock=1001;failed=true;assert.equal((await get(QUERY)).status,'unavailable');assert.equal((await get(QUERY)).status,'unavailable');assert.equal(count,3);
});
test('normalisation retains occurrence identity and explicit price, does not promise access or age',()=>{
 const raw=trimOneTicketBody({events:[row({priceFrom:12.50})]})[0];
 const opts={capturedAt:NOW,status:'approved'};
 const e=normaliseOneTicketEvent(raw,opts);assert.equal(e.category,'comedy');assert.equal(e.priceFrom,12.50);assert.equal(e.access,null);
 assert.equal(e.source,'one-ticket');assert.equal(e.isFree,null);assert.equal(e.ticketUrl,raw.bookUrl);
 const next={...raw,start_timestamp:'2026-12-24T19:30:00+11:00'};
 assert.equal(normaliseOneTicketResponse({status:'ready',events:[raw,raw,next]},opts).length,2);
 assert.equal(dedupeEvents([{...e,source:'ticketmaster',id:'tm:foo'},e]).length,1);
});
test('one ticket feeds coexist with prior server versions and optional outage labels',async()=>{
 const raw=trimOneTicketBody({events:[row()]})[0];
 const base={supabaseUrl:'https://example.invalid',anonKey:'fake',now:NOW,origin:{lat:-37.82,lng:144.97}};
 const body={_embedded:{events:[]},fetchedAt:NOW.toISOString()};
 const call=b=>fetchEventsTonight({...base,fetchImpl:async()=>({ok:true,json:async()=>b})});
 assert.equal((await call(body)).oneStatus,undefined);
 const ok=await call({...body,ticketmasterStatus:'unavailable',oneTicket:{status:'ready',events:[raw],fetchedAt:NOW.toISOString(),limited:true}});
 assert.equal(ok.events.length,1);assert.equal(ok.oneStatus,'ready');assert.equal(ok.oneLimited,true);
 const bad=await call({...body,oneTicket:{status:'unavailable',events:[]}});assert.equal(bad.ok,true);assert.equal(bad.oneStatus,'unavailable');
});
