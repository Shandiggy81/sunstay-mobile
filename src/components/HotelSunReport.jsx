import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Printer, Share2, ChevronDown } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import WeatherCredit from './common/WeatherCredit';
import BuildingSunPlan from './BuildingSunPlan.jsx';
import { FacingDial, SunRatingPill } from './OutdoorSun.jsx';
import { DEFAULT_TIME_ZONE, formatGuestDate, venueLocalDate } from '../utils/balconySunEngine.js';
import { buildStaySunReport } from '../utils/stayRoomTypes.js';
import { reportBuildingSunDay } from '../utils/buildingSunPlan.js';
import { hotelSunReportUrl, reportDateKey } from '../utils/hotelSunReportRoute.js';
import { bestSideRows, sideRows, sidesSubtitle, defaultOpenSideId, sunniestMonthsText, seasonTable, sharedEvidence, reportTrustText, reportWords } from '../utils/sunReportLayout.js';
import { formatHours, yearSunChart } from '../utils/yearSunChart.js';
import { useWeather } from '../context/WeatherContext.jsx';
import { hasCentralMelbourneOutlook, MELBOURNE_CLIMATE_URL, stayDateWeather, stayForecastText, typicalMonthLabel } from '../utils/stayDateWeather.js';
import { SUN_RATING_MEANING } from '../utils/outdoorSun.js';
import { weatherClayIcon } from '../utils/weatherClayIcon.js';
import './graphs/graphs.css';
import '../styles/hotel-sun-report.css';

const fullMonth = new Intl.DateTimeFormat('en-AU', { month: 'long', timeZone: 'UTC' });
const seasonStatus = { sun: 'Sun', some: 'Some sun', shade: 'Shade', unknown: 'Unavailable' };

function melbourneNow(timeZone = DEFAULT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-AU', { timeZone, year: 'numeric', month: 'numeric' }).formatToParts(new Date());
  const get = type => Number(parts.find(part => part.type === type)?.value);
  return { year: get('year'), month: get('month') };
}

/** Smooth amber area of monthly sun hours, like the app's daily sun graph (utils/yearSunChart). */
function YearSunChart({ monthly, year, sharedMax, showCurrentMonth }) {
  const gradientId = useId();
  const now = melbourneNow();
  const chart = yearSunChart(monthly, { currentMonth: showCurrentMonth && now.year === Number(year) ? now.month : null, maxHours: sharedMax });
  if (!chart) return null;
  const nowPoint = chart.callouts.find(c => c.kind === 'now');
  const nowPosition = nowPoint ? { '--ss-year-now-x': `${nowPoint.xPercent}cqw`, '--ss-year-now-y': `${nowPoint.yPercent}%` } : undefined;
  return (
    <div className="ss-year-chart">
      <div className="ss-year-chart__plot" style={nowPosition}>
        <svg viewBox={`0 0 ${chart.width} ${chart.height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--ss-graph-sun-top)" />
              <stop offset="1" stopColor="var(--ss-graph-sun-low)" />
            </linearGradient>
          </defs>
          {chart.ticks.map(tick => <line key={tick.hours} x1="0" x2={chart.width} y1={tick.y} y2={tick.y} className="ss-year-chart__grid" vectorEffect="non-scaling-stroke" />)}
          <path d={chart.area} fill={`url(#${gradientId})`} />
          {nowPoint && <line x1={nowPoint.x} x2={nowPoint.x} y1={nowPoint.y} y2={chart.baseline} className="ss-year-chart__now-line" vectorEffect="non-scaling-stroke" />}
          <line x1="0" x2={chart.width} y1={chart.baseline} y2={chart.baseline} className="ss-year-chart__baseline" vectorEffect="non-scaling-stroke" />
        </svg>
        {chart.ticks.map(tick => <span key={tick.hours} className="ss-year-chart__tick" style={{ top: `${tick.yPercent}%` }} aria-hidden="true">{tick.label}</span>)}
        {nowPoint && <>
          <span className="ss-year-chart__dot" aria-hidden="true" />
          <span className="ss-year-chart__now-label" aria-hidden="true">{nowPoint.text}</span>
        </>}
      </div>
      <ol className="ss-year-chart__months" aria-label="Monthly direct sun in hours">
        {chart.points.map(p => (
          <li key={p.month} className={`ss-year-chart__month${p.month === nowPoint?.month ? ' ss-year-chart__month--now' : ''}`}
            aria-label={`${fullMonth.format(new Date(Date.UTC(2000, p.month - 1, 1)))}: ${formatHours(p.hours).replace('h', '')} hours of direct sun`}>
            <span aria-hidden="true">{p.initial}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The sunniest month across every room, so all of a report's year charts share one axis. */
const reportMaxHours = rooms => Math.max(0, ...rooms.flatMap(room => (room.monthly ?? []).map(m => m.hours)).filter(Number.isFinite));

function RoomReport({ room, side, selected, year, sharedMax, initiallyOpen, showEvidence, showCurrentMonth }) {
  const titleId = useId();
  const panelId = `${titleId}-panel`;
  const [open, setOpen] = useState(initiallyOpen);
  const table = seasonTable(room.seasons);
  return (
    <article className="ss-sun-report__side" aria-labelledby={titleId}>
      <button id={titleId} type="button" className="ss-sun-report__side-toggle" data-lit={selected?.lit || undefined}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
        {Number.isFinite(room.bearing) ? <FacingDial facing={room.bearing} size={48} /> : <span />}
        <span className="ss-sun-report__side-label">
          <span id={`${titleId}-name`}>{side.name}</span>
          {side.times && <>{' '}<span className="ss-sun-report__side-times">{side.times}</span></>}
          {showEvidence && room.display && <>{' '}<span className="ss-sun-report__side-evidence">{room.display.chip ?? room.display.evidenceLabel}</span></>}
          {selected?.status && <>{' '}<span className="ss-building-sun__status">{selected.status}</span></>}
        </span>{' '}
        <span className="ss-sun-report__side-duration">{side.durationText}{' '}<SunRatingPill minutes={room.totalMinutes} /></span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={panelId} className="ss-sun-report__side-panel" hidden={!open}>
        {room.error ? <p className="ss-sun-report__notice">Sun estimates are unavailable for this {room.display?.kind === 'facade_side' ? 'side of the building' : 'room'}. Its location or bearing needs to be checked.</p> : <>
          <figure className="ss-sun-report__chart">
            <figcaption>
              <h3>Through the year</h3>
              <p>Hours of direct sun on the 15th of each month, {year}</p>
            </figcaption>
            <YearSunChart monthly={room.monthly} year={year} sharedMax={sharedMax} showCurrentMonth={showCurrentMonth} />
          </figure>
          <p className="ss-sun-report__sunniest">{sunniestMonthsText(room.sunniestMonths) ?? 'No modelled direct sun'}</p>
          {/* Named with the side too ("North side Summer and winter"): open sides must not share a region name. */}
          <section className="ss-sun-report__season-section" aria-labelledby={`${titleId}-name ${titleId}-seasons`}>
            <h3 id={`${titleId}-seasons`}>Summer and winter</h3>
            <table className="ss-sun-report__season-table">
              <thead><tr>
                <th scope="col">Time of day</th>
                {table.columns.map(column => <th key={column.key} scope="col">{column.label}</th>)}
              </tr></thead>
              <tbody>{table.rows.map(row => <tr key={row.key}>
                <th scope="row"><span className="ss-sun-report__moment-title"><ClayIcon name={row.icon} size={24} />{row.title}</span></th>
                {row.cells.map((cell, index) => <td key={table.columns[index].key}>
                  <span className={`ss-sun-report__season-status ss-sun-report__season-status--${cell}`}>
                    {seasonStatus[cell]}
                  </span>
                </td>)}
              </tr>)}</tbody>
            </table>
          </section>
        </>}
      </div>
    </article>
  );
}

function ReportOutlook({ venue, date, today, onChange, labelId }) {
  const { weather, loading, unavailable } = useWeather();
  const forecast = stayDateWeather({ venue, date, today, weather, loading, unavailable });
  const words = stayForecastText(forecast);
  return (
    <section className="ss-sun-report__outlook" aria-label="Plan your stay">
      <div className="ss-sun-report__outlook-head ss-sun-report__screen-only">
        <label htmlFor={`${labelId}-date`}><ClayIcon name="sun-calendar" size={28} /><span>Explore a date</span></label>
        <div className="ss-sun-report__outlook-controls">
          <input id={`${labelId}-date`} type="date" value={date ?? ''} onChange={event => {
            const next = reportDateKey(event.target.value);
            if (next) onChange(venue, next);
          }} />
          <button type="button" className="ss-action ss-action--secondary" disabled={date === today}
            onClick={() => onChange(venue, null)}>Today</button>
        </div>
      </div>
      <div className="ss-sun-report__outlook-row" role="status">
        <ClayIcon name={forecast.status === 'forecast' ? weatherClayIcon(forecast.condition) : 'sun-cloud'} size={32} />
        <div>
          <h2>Local forecast</h2>
          <p>{words.text}</p>
          {words.detail && <p className="ss-sun-report__section-subtitle">{words.detail}</p>}
          {forecast.status === 'forecast' && <WeatherCredit />}
        </div>
      </div>
      {hasCentralMelbourneOutlook(venue) && <div className="ss-sun-report__outlook-row">
        <ClayIcon name="sun-calendar" size={32} />
        <div>
          <h2>{typicalMonthLabel(date ?? today)}</h2>
          <a href={MELBOURNE_CLIMATE_URL} target="_blank" rel="noopener noreferrer">Melbourne monthly climate averages (Bureau of Meteorology)</a>
          <p className="ss-sun-report__section-subtitle">Long-term averages, not a forecast.</p>
        </div>
      </div>}
    </section>
  );
}

/** A shareable, printable view; the portal keeps app chrome outside the print document. */
export default function HotelSunReport({ venue, date = null, onClose, onDateChange, loading = false, onRetry }) {
  const dialog = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();
  const [now, setNow] = useState(() => new Date());
  const nowRef = useRef(now);
  nowRef.current = now;
  const [prepared, setPrepared] = useState(null);
  const [shareStatus, setShareStatus] = useState('');
  const [copyLink, setCopyLink] = useState('');
  let today = null;
  try { today = venueLocalDate(now, venue?.timeZone ?? venue?.timezone ?? DEFAULT_TIME_ZONE); }
  catch { /* The report helper supplies a visible error for invalid venue data. */ }
  const reportDate = date ?? today;
  const isToday = reportDate === today;

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);

  useEffect(() => {
    setShareStatus('');
    setCopyLink('');
    if (!venue || loading || onRetry) return undefined;
    let cancelled = false;
    let idle, timer;
    const calculate = () => {
      if (cancelled) return;
      try {
        const report = buildStaySunReport(venue, { now: nowRef.current, date: reportDate ?? undefined });
        if (!cancelled) setPrepared({ venue, date: reportDate, report });
      } catch {
        if (!cancelled) setPrepared({ venue, date: reportDate, error: true });
      }
    };
    // Let the page paint before calculating the representative days for every side.
    const frame = window.requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(calculate, { timeout: 800 });
      else timer = window.setTimeout(calculate, 0);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [venue, reportDate, loading, onRetry]);

  useEffect(() => {
    const previous = document.activeElement;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    if (root) root.inert = true;
    dialog.current?.querySelector('button')?.focus({ preventScroll: true });
    const handleKeyDown = event => {
      // A global connection dialog can temporarily take focus above this page.
      if (event.defaultPrevented || !dialog.current?.contains(event.target)) return;
      if (event.key === 'Escape') { event.preventDefault(); close.current?.(); return; }
      if (event.key !== 'Tab') return;
      const controls = [...(dialog.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]') ?? [])]
        .filter(element => element.getClientRects().length > 0);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      if (root) root.inert = wasInert;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  // The live record lands after the one built into the app. Keep this hotel and date's finished report up
  // until the new one is ready: taking it down left the guest looking at "Finding your hotel" again.
  const settled = venue && prepared?.venue.id === venue.id && prepared.date === reportDate ? prepared : null;
  const report = onRetry ? null : settled?.report ?? null;
  const failed = settled?.venue === venue && settled?.error;
  const busy = !report && (loading || Boolean(venue && !failed && !onRetry));
  const venueName = venue?.venueName || venue?.name || 'Hotel';
  const venueAddress = venue?.address || venue?.full_street_address;
  const firstOpenSide = defaultOpenSideId(report?.rooms);
  const sides = report ? sideRows(report.rooms, { timeZone: report.timeZone }) : [];
  const sharedMax = report ? reportMaxHours(report.rooms) : 0;
  const evidence = sharedEvidence(report?.rooms);
  const trustText = reportTrustText(report);
  const words = reportWords(report?.display?.mode);
  const dateLabel = reportDate ? formatGuestDate(`${reportDate}T12:00:00Z`, 'UTC') : null;

  const share = async () => {
    const url = hotelSunReportUrl(window.location.href, venue.id, date);
    setShareStatus('');
    setCopyLink('');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `${venueName} · Sun report`, url });
        setShareStatus('Report shared.');
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus('Report link copied.');
    } catch {
      setCopyLink(url);
      setShareStatus('Select and copy the report link below.');
    }
  };

  return createPortal(
    <div ref={dialog} className="ss-sun-report" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <div className="ss-sun-report__toolbar ss-sun-report__screen-only">
        <div className="ss-sun-report__toolbar-inner">
          <button className="ss-action ss-action--secondary" type="button" onClick={onClose}><ArrowLeft size={18} aria-hidden="true" />Back</button>
          <div className="ss-sun-report__actions">
            <button className="ss-action ss-action--secondary ss-action--icon" type="button" onClick={() => window.print()} disabled={!report} aria-label="Print"><Printer size={18} aria-hidden="true" /></button>
            {venue?.id != null && <button className="ss-action ss-action--primary" type="button" onClick={share}><Share2 size={18} aria-hidden="true" />Share</button>}
          </div>
        </div>
      </div>

      <main className="ss-sun-report__document">
        <header className="ss-sun-report__header">
          <p className="ss-sun-report__eyebrow">Sun report{dateLabel ? ` · ${dateLabel}` : ''}</p>
          <div className="ss-sun-report__header-main">
            <div className="ss-sun-report__icon-tile"><ClayIcon name="hotel-views" size={40} /></div>
            <div>
              <h1 id={titleId}>{venue ? venueName : loading ? 'Finding your hotel' : 'Hotel not found'}</h1>
              {venueAddress && <p className="ss-sun-report__address">{venueAddress}</p>}
            </div>
          </div>
          {trustText && <p className="ss-sun-report__trust-line">{trustText}</p>}
        </header>

        <div className="ss-sun-report__share-feedback ss-sun-report__screen-only">
          <p role="status" aria-live="polite">{shareStatus}</p>
          {copyLink && <label>Report link<input readOnly value={copyLink} onFocus={event => event.target.select()} /></label>}
        </div>

        {venue && today && typeof onDateChange === 'function' && <ReportOutlook venue={venue} date={reportDate}
          today={today} onChange={onDateChange} labelId={`${titleId}-outlook`} />}

        {busy ? <div className="ss-sun-report__notice" role="status"><ClayIcon name="sun" size={40} /><p>{loading ? 'Finding your hotel…' : 'Calculating your sun report…'}</p></div>
          : onRetry ? <p className="ss-sun-report__notice" role="alert">Hotel details unavailable. <button type="button" className="min-h-11 underline" onClick={onRetry}>Try again</button></p>
          : !venue ? <p className="ss-sun-report__notice">This hotel could not be found. Go back to explore stays and open a new sun report.</p>
          : failed ? <p className="ss-sun-report__notice" role="alert">We could not calculate this sun report. Go back and try opening it again.</p>
          : report && <>
            {report.rooms.some(room => room.totalMinutes != null) && report.summary.length > 0 && <section className="ss-sun-report__summary" aria-labelledby={`${titleId}-summary`}>
              <h2 id={`${titleId}-summary`}>{words.best}</h2>
              <p className="ss-sun-report__section-subtitle">Where direct sun reaches at each time of day.</p>
              <ul>{bestSideRows(report).map(moment => <li key={moment.key}>
                <ClayIcon name={moment.icon} size={32} />
                <span className="ss-sun-report__summary-moment"><strong>{moment.title}</strong><span>{moment.window}</span></span>
                {moment.side === null ? <span className="ss-sun-report__summary-side ss-sun-report__summary-side--empty">No direct sun</span>
                  : <span className={`ss-sun-report__summary-side${moment.fit === 'some' ? ' ss-sun-report__summary-side--some' : ''}`}>
                    <strong>{moment.side}</strong>{moment.sun && <span>{moment.sun}</span>}
                  </span>}
              </li>)}</ul>
            </section>}
            {report.rooms.length ? <section className="ss-sun-report__sides" aria-labelledby={`${titleId}-sides`}>
              <h2 id={`${titleId}-sides`}>{words.list}</h2>
              <p className="ss-sun-report__section-subtitle">{sidesSubtitle(report, isToday ? null : dateLabel)}</p>
              <BuildingSunPlan key={report.date} day={reportBuildingSunDay(venue, report, sides)} now={now}>
                {view => sides.map((side, index) => <RoomReport key={side.id} side={side} selected={view?.sides[index]}
                  room={report.rooms[index]} year={report.year} sharedMax={sharedMax} initiallyOpen={side.id === firstOpenSide}
                  showEvidence={evidence === null} showCurrentMonth={isToday} />)}
              </BuildingSunPlan>
              <p className="ss-building-sun__note">{SUN_RATING_MEANING}</p>
            </section> : <p className="ss-sun-report__notice">Sun by side of the building is not available for this hotel yet.</p>}
            <footer className="ss-sun-report__footer">Estimates from the sun&apos;s path and nearby buildings, not a weather forecast. Cloud, curtains and unrecorded obstructions can change the sun you get. &ldquo;Only&rdquo; and &ldquo;Some sun&rdquo; mean direct sun for less than half of that time of day. The year uses the 15th of each month in {report.year}; summer and winter use 15 January and 15 July in the hotel&apos;s local time.</footer>
          </>}
      </main>
    </div>, document.body,
  );
}
