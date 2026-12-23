// One Ticket exposes public events without a key. Current pilot is comedy
// only, with reviewed building coordinates; no runtime geocoding.
import { lmlDateRange } from './live-music.js';
const BASE = 'https://oneticket.com.au/api/v1/events';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const stampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '';
const key = value => clean(value).toLowerCase().replace(/[,\.]/g,'').replace(/\bst\b/g,'street').replace(/\bln\b/g,'lane').replace(/\bpl\b/g,'place').replace(/\baustralia$/, '').replace(/\s+/g,' ').trim();
// City of Melbourne CLUE café/restaurant/bistro seats dataset (CC BY).
// Coordinates are building locations, not accessible entrances. Exact address
// and reviewed venue names both must match, not merely suburb or postcode.
const places = [
  { address:'586 Little Bourke Street Melbourne VIC 3000', names:['bar humbug'],
    latitude:-37.815389, longitude:144.954969 },
  { address:'313 Flinders Lane Melbourne VIC 3000', names:['melbourne comedy club','miranda bar'],
    latitude:-37.817639, longitude:144.963851 },
  { address:'25 Bank Place Melbourne VIC 3000', names:['marrakech lounge','marrakech bar','marrakech cocktail & shisha lounge'],
    latitude:-37.816386, longitude:144.960086 },
];

export function oneTicketVenue(venue, address) {
  const found = places.find(p => key(p.address) === key(address) && p.names.includes(clean(venue).toLowerCase()));
  return found ? {name: clean(venue).slice(0,100), latitude:found.latitude, longitude:found.longitude} : null;
}
export function oneTicketUrl(range, cursor = null) {
  const q = new URLSearchParams({city:'Melbourne', q:'comedy', from:range.date_from, to:range.date_to, limit:'20'});
  if (cursor) q.set('cursor', cursor);
  return `${BASE}?${q}`;
}
export function trimOneTicketBody(body) {
  if (!Array.isArray(body?.events)) throw new TypeError('invalid_one_ticket_body');
  return body.events.slice(0,20).flatMap(e => {
    const slug=clean(e?.slug), title=clean(e?.title).slice(0,140), stamp=e?.start;
    if (!slugPattern.test(slug) || slug.length>100 || !title || e.online !== false ||
        typeof stamp !== 'string' || !stampPattern.test(stamp) || !Number.isFinite(Date.parse(stamp)) ||
        ['cancelled','canceled','postponed'].includes(clean(e.status).toLowerCase())) return [];
    // q=comedy is the explicit search, and the venue must be one of the three
    // reviewed comedy locations. Require a comedy mention in title/summary too.
    if (!/\b(?:comed(?:y|ian|ians)|stand[ -]?up|comics?)\b/i.test(`${title} ${clean(e.summary)}`)) return [];
    const venue=oneTicketVenue(e.venue,e.location);
    if (!venue) return [];
    const bookUrl=`https://oneticket.com.au/e/${slug}`;
    if (e.bookUrl !== bookUrl) return [];
    const price= e.currency === 'AUD' && typeof e.priceFrom === 'number' && Number.isFinite(e.priceFrom) && e.priceFrom > 0 ? e.priceFrom : null;
    return [{slug, name:title,start_timestamp:stamp,venue,bookUrl,priceFrom:price,
      isFree:e.free===true && price===null && (e.priceFrom===null || e.priceFrom===0)}];
  });
}
/** At most two pages per warm-instance refresh, city/date scoped and coalesced.
 * Failure is labelled; no old data is passed off as fresh. */
export function createOneTicketFeed({fetchImpl=fetch,now=Date.now,ttl=15*60*1000,failureTtl=60*1000}={}) {
  const entries=new Map(), active=new Map();
  return async function get(query) {
    const range=lmlDateRange(query), cacheKey=`${range.date_from}/${range.date_to}`;
    const hit=entries.get(cacheKey);
    if(hit && now()<hit.until)return hit.value;
    if(active.has(cacheKey))return active.get(cacheKey);
    const work=(async()=>{
      let value;
      try {
        const rows=[],seen=new Set();
        let cursor=null;
        for(let page=0;page<2;page++){
          const res=await fetchImpl(oneTicketUrl(range,cursor),{headers:{Accept:'application/json'},signal:AbortSignal.timeout(3500)});
          if(!res.ok)throw new Error('one_ticket_upstream');
          const body=await res.json();
          for(const row of trimOneTicketBody(body)){
            const id=`${row.slug}/${row.start_timestamp}`;
            if(!seen.has(id)){seen.add(id);rows.push(row);}
          }
          cursor=typeof body.nextCursor==='string' && body.nextCursor.length<=500 ? body.nextCursor : null;
          if(!cursor)break;
        }
        value={status:'ready',events:rows,fetchedAt:new Date(now()).toISOString(),limited:Boolean(cursor)};
      } catch {
        value={status:'unavailable',events:[],fetchedAt:null};
      }
      if(entries.size>=8)entries.delete(entries.keys().next().value);
      entries.set(cacheKey,{value,until:now()+(value.status==='ready'?ttl:failureTtl)});
      return value;
    })();
    active.set(cacheKey,work);
    try{return await work;}finally{active.delete(cacheKey);}
  };
}
