import React, { useMemo } from 'react';
import ClayIcon from './common/ClayIcon';
import SunDayTimeline from './SunDayTimeline.jsx';
import SunWindowsGraph from './SunWindowsGraph.jsx';
import { cardSunWindows, clearSkyTotal } from '../utils/sunWindowsCard.js';
import { formatCompactGuestWindows } from '../utils/comfortDisplay.js';
import { skyNow } from '../utils/skyNow.js';
import { forecastSpans } from '../utils/dayGraph.js';
import { sunMomentAnswer } from '../utils/sunMoments.js';

const ANSWER_ICONS = Object.freeze({ sun: 'sun', shade: 'shaded', cloud: 'cloud', rain: 'rain' });

const SKY = Object.freeze({
  sun: { icon: 'sun', text: 'Some sun forecast', className: 'bg-amber-50 text-amber-900' },
  cloud: { icon: 'cloud', text: 'Cloud forecast', className: 'bg-slate-100 text-slate-700' },
  rain: { icon: 'rain', text: 'Rain forecast', className: 'bg-sky-50 text-sky-900' },
});

/** The venue card's version: the day's total, then one short answer for each moment. */
function MomentRows({ summary, timeZone, total, totalLine, forecastText, graph }) {
  return (
    <div className="ss-venue-moments">
      <div className="ss-venue-moments-summary" data-sunless={total > 0 ? undefined : ''}>
        <ClayIcon name={total > 0 ? 'sun' : 'shaded'} size={56} />
        <div>
          <p>{total > 0 ? formatDuration(total) : 'In the shade'}</p>
          <p>{totalLine}</p>
          {forecastText ? <p data-sun-forecast>{forecastText}</p> : null}
        </div>
      </div>
      {graph}
      <ul className="ss-venue-moment-list" aria-label="Sun moments">
        {summary.moments.map((moment) => {
          const answer = sunMomentAnswer(moment, timeZone);
          return (
            <li key={moment.key} data-sun-moment={moment.key}>
              <ClayIcon name={moment.icon} size={44} />
              <div>
                <p className="ss-venue-moment-title">{moment.title}</p>
                {answer.span ? <p className="ss-venue-moment-span">{answer.span}</p> : null}
              </div>
              <span className="ss-venue-moment-answer" data-tone={answer.tone}>
                <ClayIcon name={ANSWER_ICONS[answer.tone]} size={24} />
                {answer.text}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes ?? 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * A summary of today's total sun, an optional day graph, and the sun times
 * and forecast for each moment. Venue cards use rows, and room cards use tiles.
 *
 * @param {object} props
 * @param {object} props.daily calculateBalconySunDay() result
 * @param {ReturnType<import('../utils/sunMoments.js').sunMomentsFromDay>} props.summary
 * @param {string} props.timeZone
 * @param {Date} props.now
 * @param {string} props.label "sun on the balcony", "sun in the outdoor area", …
 * @param {boolean} [props.graph] show the day graph alongside the total
 * @param {object|null} [props.forecast] today's deriveSunForecast() result. The
 *   total is clear-sky sun, so when the forecast gives less (or there is none
 *   to check) it reads "on a clear day" with the forecast's amount beneath.
 * @param {React.ReactNode} [props.children] what the venue card puts between the
 *   total and the moments, in place of `graph`: its own day's graph (DaySun.jsx)
 */
export default function SunMomentsPanel({ daily, summary, timeZone, now, label = 'direct sun', dayLabel = 'today', compact = false, forecast = null, graph = true, children = null }) {
  const total = summary?.totalMinutes ?? 0;
  // The same sun-on-a-hill graph as the cafe and partner views. The flat bar
  // is only a fallback when the day can't be read.
  const sun = useMemo(() => (graph ? cardSunWindows(daily) : null), [daily, graph]);
  const today = dayLabel === 'today';
  const clear = useMemo(
    () => (today && total > 0 ? clearSkyTotal({ totalMinutes: total, windows: daily?.windows, forecast, timeZone }) : null),
    [today, total, daily, forecast, timeZone],
  );
  const sky = graph && today ? skyNow(forecast) : null;
  // Only today's forecast can hide today's sun.
  const weather = useMemo(() => (today ? forecastSpans(forecast, { dayKey: sun?.date, timeZone }) : null), [today, forecast, sun, timeZone]);
  const totalLine = total > 0 ? `of ${label} ${clear?.clearSky ? 'on a clear day' : dayLabel}` : `No ${label} ${dayLabel}`;
  const dayGraph = graph ? (sun
    ? <div className="mb-3 mt-3"><SunWindowsGraph {...sun} weather={weather} now={now} sky={sky} showSummary={false} className={compact ? "ss-card-sun-graph ss-card-sun-graph--moments" : ""} /></div>
    : <SunDayTimeline daily={daily} timeZone={timeZone} now={now} label={label} />) : null;
  if (compact) return <MomentRows summary={summary} timeZone={timeZone} total={total} totalLine={totalLine} forecastText={clear?.forecastText} graph={dayGraph ?? children} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-3xl border border-amber-200/70 bg-gradient-to-br from-amber-50 via-white to-white px-4 pb-1 pt-4">
        {/* The graph has its own smiling sun; the corner icon only marks a shaded day. */}
        {!(sun && total > 0) && <ClayIcon name={total > 0 ? 'sun' : 'shaded'} size={84} className="pointer-events-none absolute -right-3 -top-3" />}
        <p className={`${sun && total > 0 ? '' : 'pr-20 '}text-title font-extrabold leading-none tracking-normal text-slate-900 tabular-nums`}>
          {total > 0 ? formatDuration(total) : 'In the shade'}
        </p>
        <p className="mt-1.5 pr-20 text-secondary font-semibold text-slate-600">
          {totalLine}
        </p>
        {/* Right padding only beside the corner icon, which shows without the graph. */}
        {clear?.forecastText ? <p data-sun-forecast className={`mt-1.5 ${!sun ? 'pr-20 ' : ''}text-secondary font-semibold text-slate-600`}>{clear.forecastText}</p> : null}
        {dayGraph}
      </div>

      <ul className="grid grid-cols-2 gap-2" aria-label="Sun moments">
        {summary.moments.map((m) => {
          const sky = m.available ? SKY[m.sky] : null;
          const when = m.available
            ? formatCompactGuestWindows(m.windows, timeZone)
            : m.available === null ? 'Not today' : 'In the shade';
          return (
            <li
              key={m.key}
              className={`flex flex-col gap-1.5 rounded-2xl border p-3 ${m.available
                ? 'border-amber-200/80 bg-white shadow-e2'
                : 'border-slate-200/80 bg-slate-50'}`}
            >
              <ClayIcon name={m.icon} size={44} className={m.available ? '' : 'opacity-45 grayscale'} />
              <span className="text-body font-extrabold leading-tight text-slate-900">{m.title}</span>
              <span className={`text-caption font-semibold leading-snug ${m.available ? 'text-amber-900' : 'text-slate-500'}`}>
                {when}
              </span>
              {sky ? (
                <span className={`inline-flex items-center gap-1 self-start rounded-pill py-0.5 pl-0.5 pr-2 text-caption font-bold ${sky.className}`}>
                  <ClayIcon name={sky.icon} size={16} />
                  {sky.text}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
