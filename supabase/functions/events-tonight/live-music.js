// Live Music Locator's documented open endpoint. No visitor location or tokens
// are sent upstream: one Melbourne date-window snapshot per warm instance.
const BASE = 'https://api.lml.live/gigs/query';
const TZ = 'Australia/Melbourne';
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const dayKey = value => {
  const parts = Object.fromEntries(dateFormat.formatToParts(new Date(value)).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const keyPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const explicitStamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const distanceKm = (a, b, c, d) => {
  const r = Math.PI / 180;
  const h = Math.sin((c-a)*r/2)**2 + Math.cos(a*r)*Math.cos(c*r)*Math.sin((d-b)*r/2)**2;
  return 12742*Math.asin(Math.min(1, Math.sqrt(h)));
};
export function lmlDateRange(query) {
  return { date_from: dayKey(query.startDateTime), date_to: dayKey(query.endDateTime), location: 'melbourne' };
}
export function lmlUrl(range) { return `${BASE}?${new URLSearchParams(range)}`; }

/** Only factual, explicitly timed, confirmed event data; no descriptions, images or contacts. */
export function trimLmlBody(body) {
  if (!Array.isArray(body)) throw new TypeError('invalid_lml_body');
  return body.slice(0, 1500).flatMap(g => {
    const v = g?.venue;
    const id = text(g?.id, 64), name = text(g?.name, 140), venueName = text(v?.name, 100);
    const stamp = g?.start_timestamp;
    const lat = v?.latitude, lng = v?.longitude;
    if (!keyPattern.test(id) || !name || !venueName || g.status !== 'confirmed'
      || typeof stamp !== 'string' || !explicitStamp.test(stamp) || !Number.isFinite(Date.parse(stamp))
      || dayKey(stamp) !== g.date || !Number.isFinite(lat) || !Number.isFinite(lng)
      || lat < -39.3 || lat > -33.9 || lng < 140.9 || lng > 150.1) return [];
    const tags = Array.isArray(g.information_tags) ? g.information_tags.slice(0, 30).map(t => text(t, 80)) : [];
    const prices = Array.isArray(g.prices) ? g.prices.slice(0, 30).map(p => text(p?.amount, 30)) : [];
    return [{ id, name, start_timestamp: stamp, status: 'confirmed', information_tags: tags,
      prices: prices.map(amount => ({ amount })), ticketing_url: text(g.ticketing_url, 500),
      venue: { name: venueName, latitude: lat, longitude: lng } }];
  });
}
/** Cache the city snapshot, not per-subscriber coordinates. Coalesce concurrent misses,
 * remember failures briefly; never serve expired cancellations as fresh. */
export function createLmlFeed({ fetchImpl = fetch, now = Date.now, ttl = 15*60*1000, failureTtl = 60*1000 } = {}) {
  const entries = new Map(), active = new Map();
  return async function get(query) {
    const range = lmlDateRange(query), key = `${range.date_from}/${range.date_to}`;
    const hit = entries.get(key);
    if (hit && now() < hit.until) return hit.value;
    if (active.has(key)) return active.get(key);
    const work = (async () => {
      let value;
      try {
        const res = await fetchImpl(lmlUrl(range), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
        if (!res.ok) throw new Error('lml_upstream');
        value = { status: 'ready', events: trimLmlBody(await res.json()), fetchedAt: new Date(now()).toISOString() };
      } catch {
        value = { status: 'unavailable', events: [], fetchedAt: null };
      }
      if (entries.size >= 8) entries.delete(entries.keys().next().value);
      entries.set(key, { value, until: now() + (value.status === 'ready' ? ttl : failureTtl) });
      return value;
    })();
    active.set(key, work);
    try { return await work; } finally { active.delete(key); }
  };
}
/** Keep tonight's eligible rows near the rounded server origin. Allow a 1 km
 * rounding cushion; the client applies the exact radius independently. */
export function lmlForQuery(feed, query) {
  if (feed.status !== 'ready') return feed;
  const [lat, lng] = query.latlong.split(',').map(Number);
  const from = Date.parse(query.startDateTime), to = Date.parse(query.endDateTime);
  return { ...feed, events: feed.events.filter(g => {
    const start = Date.parse(g.start_timestamp);
    return start >= from && start < to && distanceKm(lat, lng, g.venue.latitude, g.venue.longitude) <= Number(query.radius)+1;
  }).sort((a,b) => Date.parse(a.start_timestamp)-Date.parse(b.start_timestamp)).slice(0, 200) };
}
