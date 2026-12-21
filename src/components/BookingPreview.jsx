import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import SunWindowsGraph from './SunWindowsGraph.jsx';
import { calculateBalconySunDay, formatGuestDate, venueLocalDate } from '../utils/balconySunEngine.js';
import { cardSunWindows } from '../utils/sunWindowsCard.js';
import './BookingPreview.css';

const TZ = 'Australia/Melbourne';
const groups = [
  { key: 'hotel', label: 'Hotels', icon: 'hotel-views' },
  { key: 'stay', label: 'Short stays', icon: 'balcony-coffee' },
  { key: 'property', label: 'Properties', icon: 'courtyard-terrace' },
];
// Invented examples, not inventory, partners, real listings or measured conditions.
const examples = [
  { id: 'first-light', kind: 'hotel', title: 'First Light Hotel', area: 'Melbourne CBD', space: 'East-facing balcony room', icon: 'balcony-coffee', facing: 90, pitch: 'Morning coffee outside', comfort: 'Illustrative: a covered balcony with seating near the rail.', rate: 245 },
  { id: 'amber-roof', kind: 'hotel', title: 'Amber Roof Hotel', area: 'Southbank', space: 'West-facing balcony suite', icon: 'hotel-views', facing: 270, pitch: 'Late afternoon on the balcony', comfort: 'Illustrative: an open balcony with less shelter from the wind.', rate: 310 },
  { id: 'garden-loft', kind: 'stay', title: 'Garden Loft Stay', area: 'Carlton', space: 'North-facing courtyard stay', icon: 'courtyard-terrace', facing: 0, pitch: 'Lunch in the courtyard', comfort: 'Illustrative: a shaded dining area as well as an open patio.', rate: 185 },
  { id: 'bayside-studio', kind: 'stay', title: 'Bayside Studio Stay', area: 'St Kilda', space: 'West-facing terrace stay', icon: 'sheltered-balcony', facing: 270, pitch: 'Afternoon on the terrace', comfort: 'Illustrative: a roof gives shade, with sun toward the outer edge.', rate: 220 },
  { id: 'corner-lease', kind: 'property', title: 'The Corner Lease', area: 'Windsor', space: 'Commercial lease example', icon: 'windsock', facing: 270, pitch: 'Exposed street-side tables', comfort: 'Illustrative wind risk: a corner open to southerlies. Check wind at table height before committing.' },
  { id: 'courtyard-lease', kind: 'property', title: 'The Courtyard Lease', area: 'Prahran', space: 'Commercial lease example', icon: 'courtyard-terrace', facing: 0, pitch: 'Sheltered courtyard tables', comfort: 'Illustrative: side walls give shelter, with space for both sun and shade. Check at trading hours.' },
];
const formatDate = key => formatGuestDate(`${key}T12:00:00Z`, 'UTC');
const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const isDateKey = key => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const date = new Date(`${key}T12:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === key;
};
const addDays = (key, count) => new Date(Date.parse(`${key}T12:00:00Z`) + count * 86400000).toISOString().slice(0, 10);

function ExampleCard({ item, date, onPreview }) {
  const titleId = useId();
  const sun = useMemo(() => cardSunWindows(calculateBalconySunDay({
    lat: -37.8136, lng: 144.9631, date, timeZone: TZ, facing: item.facing,
    overhang: ['first-light', 'bayside-studio'].includes(item.id) ? { depth: 1.6, height: 2.4, balconyDepth: 2 } : undefined,
  })), [date, item]);
  return (
    <article className="ss-book-preview__card" aria-labelledby={titleId}>
      <div className="ss-book-preview__art" data-tone={item.facing === 270 ? 'evening' : 'morning'}>
        <ClayIcon name={item.icon} size={92} />
        <span>Demo listing</span>
      </div>
      <div className="ss-book-preview__card-body">
        <p className="ss-book-preview__muted">{item.area} · {item.space}</p>
        <h3 id={titleId}>{item.title}</h3>
        <strong className="ss-book-preview__pitch">{item.pitch}</strong>
        <p className="ss-book-preview__muted">Clear-day sun · {formatDate(date)}</p>
        <SunWindowsGraph {...sun} now={null} className="ss-book-preview__graph" />
        <p className="ss-book-preview__muted">{item.comfort}</p>
        <div className="ss-book-preview__card-action">
          {item.rate ? <>
            <span><strong>{money.format(item.rate)}</strong> / night <small>Example price</small></span>
            <button type="button" className="ss-book-preview__primary" aria-label={`Preview booking: ${item.title}`} onClick={() => onPreview(item)}>
              Preview booking <ArrowRight aria-hidden="true" size={16} />
            </button>
          </> : <span>Example only · no listing or inspection is available.</span>}
        </div>
      </div>
    </article>
  );
}

function DemoReservation({ item, date, checkOut, guests, nights, onClose }) {
  const [confirmed, setConfirmed] = useState(false);
  const heading = useRef(null);
  const panel = useRef(null);
  const titleId = useId();
  useEffect(() => {
    // Move to the new step after the mobile scroller settles its layout.
    const frame = requestAnimationFrame(() => {
      panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      heading.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [confirmed]);
  return <section ref={panel} className="ss-book-preview__booking" aria-labelledby={titleId}>
    <div className="ss-book-preview__booking-head"><ClayIcon name="sun-calendar" size={42} />
      <div><p className="ss-book-preview__kicker">Simulation only</p>
        <h2 id={titleId} ref={heading} tabIndex={-1}>{confirmed ? 'Demo booking confirmed' : 'Review your demo stay'}</h2></div>
    </div>
    <dl>
      <div><dt>Stay</dt><dd>{item.title} · {item.space}</dd></div>
      <div><dt>Dates</dt><dd>{formatDate(date)} to {formatDate(checkOut)} · {nights} {nights === 1 ? 'night' : 'nights'}</dd></div>
      <div><dt>Guests</dt><dd>{guests}</dd></div>
      <div><dt>Example total</dt><dd>{money.format(item.rate * nights)} AUD</dd></div>
    </dl>
    <p role={confirmed ? 'status' : undefined}>{confirmed
      ? 'This was a simulation. No reservation was made, no message was sent and nothing was charged.'
      : 'Available in this demo only. No payment or contact details needed.'}</p>
    <div className="ss-book-preview__booking-actions">
      {!confirmed && <button type="button" className="ss-book-preview__primary" onClick={() => setConfirmed(true)}>Confirm demo booking</button>}
      <button type="button" className="ss-book-preview__secondary" onClick={onClose}>{confirmed ? 'Back to examples' : 'Keep browsing'}</button>
      {confirmed && <a href="./" className="ss-book-preview__secondary">Explore Melbourne venues <ArrowRight size={16} aria-hidden="true" /></a>}
    </div>
  </section>;
}

export default function BookingPreview() {
  const [kind, setKind] = useState('hotel');
  const [today] = useState(() => venueLocalDate(new Date(), TZ));
  const [date, setDate] = useState(() => addDays(today, 7));
  const [nights, setNights] = useState(2);
  const [guests, setGuests] = useState(2);
  const [selection, setSelection] = useState(null);
  const listHeading = useRef(null);
  const change = handler => event => { handler(event.target.value); setSelection(null); };
  const backToExamples = () => { setSelection(null); listHeading.current?.focus(); };
  return <main className="ss-book-preview">
    <div className="ss-book-preview__wrap">
      <header className="ss-book-preview__top">
        <a href="./" className="ss-book-preview__secondary"><ArrowLeft size={16} aria-hidden="true" /> SunStay map</a>
        <span className="ss-book-preview__kicker">Melbourne · Demo</span>
      </header>
      <section className="ss-book-preview__intro" aria-labelledby="ss-example-title">
        <div><p className="ss-book-preview__kicker">SUNSTAY GLOBAL</p>
          <h1 id="ss-example-title">Find your place in the sun</h1>
          <p>Compare the outdoor space before you choose a stay or property. These are fictional examples, not live listings.</p></div>
        <ClayIcon name="sun" size={84} />
      </section>
      <div className="ss-book-preview__tabs" role="group" aria-label="Explore a category">
        {groups.map(group => <button type="button" key={group.key} aria-pressed={kind === group.key} onClick={() => { setKind(group.key); setSelection(null); }}>
          <ClayIcon name={group.icon} size={28} /> {group.label}
        </button>)}
      </div>
      <div className="ss-book-preview__filters">
        <label>{kind === 'property' ? 'Compare on' : 'Check-in'}<input type="date" min={today} max={addDays(today, 730)} value={date} onChange={change(value => {
          if (isDateKey(value) && value >= today && value <= addDays(today, 730)) setDate(value);
        })} /></label>
        {kind !== 'property' && <>
          <label>Nights<select value={nights} onChange={change(value => setNights(Number(value)))}>
            {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
          <label>Guests<select value={guests} onChange={change(value => setGuests(Number(value)))}>
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
        </>}
      </div>
      {selection && <DemoReservation key={selection.id} item={selection} date={date} checkOut={addDays(date, nights)}
        guests={guests} nights={nights} onClose={backToExamples} />}
      <div className="ss-book-preview__list-heading">
        <h2 ref={listHeading} tabIndex={-1}>{kind === 'property' ? 'Compare two commercial sites' : `Compare two ${kind === 'hotel' ? 'hotels' : 'short stays'}`}</h2>
        <p>The graphs show sun for the selected day on example outdoor spaces under clear skies. They aren’t a weather forecast.</p>
      </div>
      <div className="ss-book-preview__grid">
        {examples.filter(item => item.kind === kind).map(item => <ExampleCard key={item.id} item={item} date={date} onPreview={setSelection} />)}
      </div>
    </div>
  </main>;
}
