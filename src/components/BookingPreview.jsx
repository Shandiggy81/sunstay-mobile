import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import OutdoorSun, { FacingDial, SeasonBars, SunRatingPill } from './OutdoorSun.jsx';
import SunWindowsGraph from './SunWindowsGraph.jsx';
import { formatGuestDate, venueLocalDate } from '../utils/balconySunEngine.js';
import { formatDuration } from '../utils/sunForecastState.js';
import { dateForecastSpans } from '../utils/dayGraph.js';
import { SUN_RATING_MEANING, facingWord, forecastEffect, seasonSun, sunMinutes } from '../utils/outdoorSun.js';
import { WeatherProvider, useWeather } from '../context/WeatherContext.jsx';
import { BOOKING_DEMO_KINDS, BOOKING_DEMO_LISTINGS, BOOKING_DEMO_POINT } from '../data/bookingDemoListings.js';
import {
  BOOKING_DEMO_TIME_ZONE as TZ, DEFAULT_TRADING_HOURS, TRADING_HOURS, bookingDemoHref, bookingDemoKind, clearDaySunLine,
  demoOutdoorEvidence, demoSunDay, sunDuringHours, sunDuringHoursSentence, sunDuringHoursTotals, tradingHours,
  tradingHoursLabel, tradingWindow, trafficExposure, windExposure,
} from '../utils/bookingDemo.js';
import { MELBOURNE_CLIMATE_URL, stayDateWeather, stayForecastText, typicalMonthLabel } from '../utils/stayDateWeather.js';
import { weatherClayIcon } from '../utils/weatherClayIcon.js';
import './BookingPreview.css';

// The listings are invented examples (src/data/bookingDemoListings.js): nothing here
// reads live inventory, books, sends a request or charges anything. Its one network
// read is the shared central Melbourne forecast (WeatherProvider, the same cached
// request as the home screen): once per page load, never per date or card.
const formatDate = key => formatGuestDate(`${key}T12:00:00Z`, 'UTC');
const shortDate = key => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${key}T12:00:00Z`));
const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const isDateKey = key => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const date = new Date(`${key}T12:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === key;
};
const addDays = (key, count) => new Date(Date.parse(`${key}T12:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
const STAY_MODEL_NOTE = 'Sun is modelled for central Melbourne on a clear day.';
const SITE_MODEL_NOTE = 'Sun and shade are modelled for central Melbourne on a clear day. Wind and traffic exposure are estimated from the layout, not measured, so they don’t change with the hours. Noise and trade aren’t assessed.';
const DEMO_PLACE = { ...BOOKING_DEMO_POINT, timeZone: TZ };

/** The chosen date's forecast from the shared WeatherContext: no request of its own. */
function useDateForecast(date, today) {
  const { weather, loading, unavailable } = useWeather();
  const result = stayDateWeather({ venue: DEMO_PLACE, date, today, weather, loading, unavailable });
  return { result, words: stayForecastText(result), hourly: result.status === 'forecast' ? weather : null };
}

/** One stay's sun on one date: the shared panel, hatched where a loaded forecast hides the sun. */
function StaySun({ item, date, today, sun, forecast = null }) {
  const live = useDateForecast(date, today);
  const { hourly } = forecast ?? live;
  const seasons = useMemo(() => seasonSun(date, day => sunMinutes(demoSunDay(item, day))), [item, date]);
  const spans = useMemo(() => hourly && sun ? dateForecastSpans({ weather: hourly, date, sunrise: sun.sunrise, sunset: sun.sunset, timeZone: TZ }) : null, [hourly, date, sun]);
  return <OutdoorSun facing={item.facing} sun={sun} line={clearDaySunLine(sun)} seasons={seasons} weather={spans} />;
}

// The date's three kinds of evidence, each in its own labelled place: the clear-day
// building model, the forecast when one is loaded, and long-term averages.
function DateWeather({ date, today, model }) {
  const headingId = useId();
  const { result, words } = useDateForecast(date, today);
  const effect = forecastEffect(result);
  return <section className="ss-book-preview__weather" aria-labelledby={headingId}>
    <h2 id={headingId}>Sun and weather for {formatDate(date)}</h2>
    <dl>
      <div><dt><ClayIcon name="sun" size={40} /> Clear-day sun</dt><dd>{model}</dd></div>
      <div><dt><ClayIcon name={result.status === 'forecast' ? weatherClayIcon(result.condition) : 'sun-cloud'} size={40} /> Forecast</dt>
        <dd><span role="status">{words.text}{words.detail && <>{' '}<small>{words.detail}</small></>}{effect && <>{' '}<strong className="ss-book-preview__effect">{effect}</strong></>}</span></dd></div>
      <div><dt><ClayIcon name="sun-calendar" size={40} /> {typicalMonthLabel(date)}</dt>
        <dd><a href={MELBOURNE_CLIMATE_URL} target="_blank" rel="noopener noreferrer">Melbourne monthly climate averages (Bureau of Meteorology)</a>
          {' '}<small>Long-term averages, not a forecast.</small></dd></div>
    </dl>
  </section>;
}

/** Who stands behind a stay's outdoor area (demoOutdoorEvidence). */
function OutdoorEvidence({ evidence }) {
  if (!evidence) return null;
  return <p className="ss-book-preview__evidence" data-level={evidence.level}>
    <strong>{evidence.label}</strong>{evidence.date && <>{' '}<span className="ss-book-preview__date">· {evidence.date}</span></>}
    {evidence.note && <>{' '}<span className="ss-book-preview__evidence-note">{evidence.note}</span></>}
  </p>;
}

function IllustrativeInputs({ items, note }) {
  return <div className="ss-book-preview__inputs">
    <p><strong>Illustrative inputs</strong> {note}</p>
    <ul>{items.map(input => <li key={input}>{input}</li>)}</ul>
  </div>;
}

function StayCard({ item, date, today, sun, onPreview }) {
  const titleId = useId();
  const evidence = useMemo(() => demoOutdoorEvidence(item), [item]);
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
        <OutdoorEvidence evidence={evidence} />
        {item.view && <p className="ss-book-preview__view"><ClayIcon name="morning-sun" size={24} />
          <span><strong>{item.view}</strong> from the room. A view isn’t sun on the seats: the graph below shows when sun reaches them.</span></p>}
        <p className="ss-book-preview__muted">Direct sun on the seats · clear day · {formatDate(date)}</p>
        <StaySun item={item} date={date} today={today} sun={sun} />
        <p className="ss-book-preview__muted">{item.comfort}</p>
        <IllustrativeInputs items={item.inputs} note={STAY_MODEL_NOTE} />
        <div className="ss-book-preview__card-action">
          <span><strong>{money.format(item.rate)}</strong> / night <small>Example price</small></span>
          <button type="button" className="ss-book-preview__primary" aria-label={`Preview booking: ${item.title}`} onClick={() => onPreview(item)}>
            Preview booking <ArrowRight aria-hidden="true" size={16} />
          </button>
        </div>
      </div>
    </article>
  );
}

// Step 2 at a glance: the two outdoor areas side by side, so a phone needn't scroll between cards.
function StayCompare({ items, sunById, date }) {
  return <ul className="ss-book-preview__compare" aria-label={`Outdoor areas compared, ${formatDate(date)}`}>
    {items.map(item => <li key={item.id}>
      <ClayIcon name={item.icon} size={52} />
      <div>
        <strong>{item.title}</strong>
        <span>{item.outdoor}</span>
        <span className="ss-book-preview__compare-sun">{clearDaySunLine(sunById[item.id])}</span>
        <SunRatingPill minutes={sunMinutes(sunById[item.id])} />
        <span>{demoOutdoorEvidence(item)?.label}</span>
      </div>
    </li>)}
  </ul>;
}

function SiteCard({ item, date, hours }) {
  const titleId = useId();
  const trading = useMemo(() => tradingWindow(date, hours), [date, hours]);
  const seats = useMemo(() => item.seats.map(seat => {
    const sun = demoSunDay(seat, date);
    return {
      seat, sun, during: sunDuringHours(sun, trading), wind: windExposure(seat.wind), traffic: trafficExposure(seat.traffic),
      minutes: sunMinutes(sun),
      seasons: seasonSun(date, day => sunDuringHours(demoSunDay(seat, day), tradingWindow(day, hours))?.sunMinutes),
    };
  }), [item, date, hours, trading]);
  return (
    <article className="ss-book-preview__card" aria-labelledby={titleId}>
      <div className="ss-book-preview__art" data-tone={item.id === 'corner-lease' ? 'evening' : 'morning'}>
        <ClayIcon name={item.icon} size={92} />
        <span>Demo listing</span>
      </div>
      <div className="ss-book-preview__card-body">
        <p className="ss-book-preview__muted">{item.area} · {item.space}</p>
        <h3 id={titleId}>{item.title}</h3>
        <strong className="ss-book-preview__pitch">{item.pitch}</strong>
        <p className="ss-book-preview__muted">Proposed seats · {tradingHoursLabel(hours)} · {formatDate(date)}</p>
        <ul className="ss-book-preview__seats">
          {seats.map(({ seat, sun, during, wind, traffic, minutes, seasons }) => <li key={seat.id}>
            <div className="ss-book-preview__seat-head">
              <FacingDial facing={seat.facing} size={64} />
              <div><p><strong>{seat.name}</strong> <span>{seat.count} seats</span></p>
                <p>{Number.isFinite(seat.facing) ? `Faces ${facingWord(seat.facing).toLowerCase()}` : 'Open to the sky'}</p>
                {Number.isFinite(minutes) && <p><SunRatingPill minutes={minutes} />
                  {minutes > 0 && <>{' '}<span>{formatDuration(minutes)} all day</span></>}</p>}</div>
            </div>
            <div className="ss-book-preview__seat-graph">
              {sun && <SunWindowsGraph variant="mini" {...sun} axisStart={trading.start} axisEnd={trading.end} now={null} />}
            </div>
            <p className="ss-book-preview__seat-sun">{sunDuringHoursSentence(during)}</p>
            <p className="ss-book-preview__muted">{sunDuringHoursTotals(during)}</p>
            <ul className="ss-book-preview__exposure">
              <li><ClayIcon name={wind.icon} size={44} /><span>Wind: {wind.word} <small>(estimate)</small>{' '}<small>{seat.windNote}</small></span></li>
              {traffic && <li><ClayIcon name={traffic.icon} size={44} /><span>Traffic: {traffic.word} <small>(estimate)</small></span></li>}
            </ul>
            <SeasonBars seasons={seasons} title={`${hours.label} sun through the year`} note="In these hours, on a clear day in the middle of each season." />
          </li>)}
        </ul>
        <p className="ss-book-preview__muted">{SUN_RATING_MEANING}</p>
        <IllustrativeInputs items={item.inputs} note={SITE_MODEL_NOTE} />
        <div className="ss-book-preview__card-action"><span>Example only · no listing, enquiry or inspection is available.</span></div>
      </div>
    </article>
  );
}

function DemoReservation({ item, date, outlookDate: selectedDate, sun: selectedSun, today, checkOut, guests, nights, onClose }) {
  const [confirmed, setConfirmed] = useState(null);
  const heading = useRef(null);
  const panel = useRef(null);
  const titleId = useId();
  const sun = confirmed ? confirmed.sun : selectedSun;
  const outlookDate = confirmed?.outlookDate ?? selectedDate;
  const evidence = useMemo(() => demoOutdoorEvidence(item), [item]);
  const live = useDateForecast(outlookDate, today);
  // Confirming keeps the day that was reviewed, forecast included.
  const forecast = confirmed?.forecast ?? live;
  const { result, words } = forecast;
  const effect = forecastEffect(result);
  useEffect(() => {
    // Move to the new step after the mobile scroller settles its layout.
    const frame = requestAnimationFrame(() => {
      panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      heading.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [confirmed]);
  return <section ref={panel} className="ss-book-preview__booking" aria-labelledby={titleId}>
    <div className="ss-book-preview__booking-head"><ClayIcon name={item.icon} size={76} />
      <div><p className="ss-book-preview__kicker">{confirmed ? 'Simulation only' : 'Step 3 · Review'}</p>
        <h2 id={titleId} ref={heading} tabIndex={-1}>{confirmed ? 'Demo booking confirmed' : 'Review your demo stay'}</h2></div>
    </div>
    <dl>
      <div data-wide><dt>Stay</dt><dd><strong>{item.title}</strong>{' '}<span>{item.space}</span></dd></div>
      <div data-wide><dt><ClayIcon name="sun-calendar" size={40} /> Dates</dt><dd>{formatDate(date)} to {formatDate(checkOut)} · <span className="ss-book-preview__date">{nights} {nights === 1 ? 'night' : 'nights'}</span></dd></div>
      <div><dt>Guests</dt><dd>{guests}</dd></div>
      <div><dt>Example total</dt><dd>{money.format(item.rate * nights)} AUD</dd></div>
      <div data-wide><dt>Outdoor area</dt><dd>{item.outdoor} <small>{evidence.label}{evidence.date && <>{' · '}<span className="ss-book-preview__date">{evidence.date}</span></>}</small></dd></div>
      <div data-wide><dt><ClayIcon name="sun" size={40} /> Clear-day sun, {formatDate(outlookDate)}</dt><dd>{clearDaySunLine(sun)} <small>A model, not a forecast</small></dd></div>
      <div data-wide><dt><ClayIcon name={result.status === 'forecast' ? weatherClayIcon(result.condition) : 'sun-cloud'} size={40} /> Forecast, {formatDate(outlookDate)}</dt><dd>{words.text}{words.detail && <>{' '}<small>{words.detail}</small></>}{effect && <>{' '}<strong className="ss-book-preview__effect">{effect}</strong></>}</dd></div>
    </dl>
    <h3>Your sun outside</h3>
    <StaySun item={item} date={outlookDate} today={today} sun={sun} forecast={forecast} />
    <p role={confirmed ? 'status' : undefined}>{confirmed
      ? 'No reservation was made and nothing was charged.'
      : 'Demo only: no payment or contact details, and nothing is sent anywhere.'}</p>
    <div className="ss-book-preview__booking-actions">
      {!confirmed && <button type="button" className="ss-book-preview__primary" onClick={() => setConfirmed({ sun, outlookDate, forecast })}>Confirm demo booking</button>}
      <button type="button" className="ss-book-preview__secondary" onClick={onClose}>{confirmed ? 'Back to examples' : 'Keep browsing'}</button>
      {confirmed && <a href="./" className="ss-book-preview__secondary">Explore Melbourne venues <ArrowRight size={16} aria-hidden="true" /></a>}
    </div>
  </section>;
}

function BookingDemo() {
  const [kind, setKind] = useState(() => bookingDemoKind(window.location.search));
  const [today] = useState(() => venueLocalDate(new Date(), TZ));
  const [date, setDate] = useState(() => addDays(today, 7));
  const [nights, setNights] = useState(2);
  // The first morning is the most useful day to show initially. Keep the
  // outlook independent of the itinerary: changing it never changes the stay.
  const [outlookDay, setOutlookDay] = useState(1);
  const [guests, setGuests] = useState(2);
  const [hoursKey, setHoursKey] = useState(DEFAULT_TRADING_HOURS);
  const [selection, setSelection] = useState(null);
  const [roomId, setRoomId] = useState('');
  const listHeading = useRef(null);
  const property = kind === 'property';
  const hours = tradingHours(hoursKey);
  const outlookDate = property ? date : addDays(date, outlookDay);
  const options = useMemo(() => BOOKING_DEMO_LISTINGS.filter(item => item.kind === kind), [kind]);
  const items = useMemo(() => roomId ? options.filter(item => item.id === roomId) : options, [options, roomId]);
  const sunById = useMemo(() => property ? {} : Object.fromEntries(items.map(item => [item.id, demoSunDay(item, outlookDate)])), [items, outlookDate, property]);
  const change = handler => event => { handler(event.target.value); setSelection(null); };
  const backToExamples = () => { setSelection(null); listHeading.current?.focus(); };
  const chooseKind = next => {
    setKind(next);
    setRoomId('');
    setSelection(null);
    // The address keeps the tab, so a reload or a shared link opens the same one.
    window.history.replaceState(window.history.state, '', bookingDemoHref(next));
  };
  return <main className="ss-book-preview">
    <div className="ss-book-preview__wrap">
      <header className="ss-book-preview__top">
        <a href="./" className="ss-book-preview__secondary"><ArrowLeft size={16} aria-hidden="true" /> Venue map</a>
        <span className="ss-book-preview__kicker">Melbourne · Demo</span>
      </header>
      <section className="ss-book-preview__intro" aria-labelledby="ss-example-title">
        <div><p className="ss-book-preview__kicker">SUNSTAY GLOBAL</p>
          <h1 id="ss-example-title">Find your place in the sun</h1>
          <p>Compare the outdoor space before you choose a stay or property. These are fictional examples, not live listings, and nothing here is booked or charged.</p></div>
        <ClayIcon name="sun" size={84} />
      </section>
      <div className="ss-book-preview__tabs" role="group" aria-label="Explore a category">
        {BOOKING_DEMO_KINDS.map(group => <button type="button" key={group.key} aria-pressed={kind === group.key} onClick={() => chooseKind(group.key)}>
          <ClayIcon name={group.icon} size={28} /> {group.label}
        </button>)}
      </div>
      <p className="ss-book-preview__kicker ss-book-preview__step">{property ? 'Step 1 · Date and trading hours' : 'Step 1 · Dates and guests'}</p>
      <div className="ss-book-preview__filters">
        <label>{property ? 'Compare on' : 'Check-in'}<input type="date" min={today} max={addDays(today, 730)} value={date} onChange={change(value => {
          if (isDateKey(value) && value >= today && value <= addDays(today, 730)) setDate(value);
        })} /></label>
        {property ? <label>Trading hours<select value={hoursKey} onChange={event => setHoursKey(event.target.value)}>
          {TRADING_HOURS.map(option => <option key={option.key} value={option.key}>{tradingHoursLabel(option)}</option>)}
        </select></label> : <>
          <label>Nights<select value={nights} onChange={change(value => { const count = Number(value); setNights(count); setOutlookDay(day => Math.min(day, count)); })}>
            {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
          <label>Guests<select value={guests} onChange={change(value => setGuests(Number(value)))}>
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
        </>}
      </div>
      {!property && <div className="ss-book-preview__outlook">
        <ClayIcon name="sun-calendar" size={36} />
        <div>
          <label>Room and orientation<select value={roomId} onChange={change(setRoomId)}>
            <option value="">Compare both</option>
            {options.map(item => <option key={item.id} value={item.id}>{item.space} · {item.outdoor}</option>)}
          </select></label>
          <label>Explore your stay<select value={outlookDay} onChange={event => setOutlookDay(Number(event.target.value))}>
            {Array.from({ length: nights + 1 }, (_, day) => {
              const label = day === 0 ? 'Arrival day' : day === 1
                ? 'First morning'
                : day === nights ? 'Departure day' : `Day ${day + 1}`;
              return <option key={day} value={day}>{label} · {shortDate(addDays(date, day))}</option>;
            })}
          </select></label>
          <p>{outlookDay === nights && 'Departure day. '}Whole-day outlook. Actual access depends on check-in and check-out times.</p>
        </div>
      </div>}
      <DateWeather date={outlookDate} today={today} model={property
        ? 'From the building model, at each site’s proposed seats below. Not a forecast.'
        : 'From the building model, for each outdoor area below. Not a forecast.'} />
      {selection && <DemoReservation key={selection.id} item={selection} sun={sunById[selection.id]} date={date} outlookDate={outlookDate} today={today} checkOut={addDays(date, nights)}
        guests={guests} nights={nights} onClose={backToExamples} />}
      <div className="ss-book-preview__list-heading">
        <p className="ss-book-preview__kicker">{property ? 'Step 2 · Compare the outdoor seating' : 'Step 2 · Compare outdoor areas'}</p>
        <h2 ref={listHeading} tabIndex={-1}>{property ? 'Compare two commercial sites' : roomId ? 'Your selected stay' : `Compare two ${kind === 'hotel' ? 'hotels' : 'short stays'}`}</h2>
        {property && <p>Sun, shade, wind and traffic at each site’s proposed seats, for the same trading hours. This compares outdoor conditions only. It isn’t a site, trade or noise assessment.</p>}
      </div>
      {!property && <StayCompare items={items} sunById={sunById} date={outlookDate} />}
      <div className="ss-book-preview__grid">
        {items.map(item => property
          ? <SiteCard key={item.id} item={item} date={date} hours={hours} />
          : <StayCard key={item.id} item={item} date={outlookDate} today={today} sun={sunById[item.id]} onPreview={setSelection} />)}
      </div>
    </div>
  </main>;
}

/** The demo reads the same cached Melbourne forecast as the home screen, once per page load. */
export default function BookingPreview() {
  return <WeatherProvider><BookingDemo /></WeatherProvider>;
}
