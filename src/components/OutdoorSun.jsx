import React, { useId } from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import ScaleCard from './ScaleCard.jsx';
import SunWindowsGraph from './SunWindowsGraph.jsx';
import { SUN_RATING_MEANING, facingWord, sunEdges, sunMinutes, sunRating } from '../utils/outdoorSun.js';
import { formatDuration } from '../utils/sunForecastState.js';
import './OutdoorSun.css';

const POINTS = [['N', 50, 15], ['E', 87, 54], ['S', 50, 93], ['W', 13, 54]];

/** Which way a space faces, as a compass with its open side in gold. The words beside it say the same thing. */
export function FacingDial({ facing, size = 84 }) {
  const open = !Number.isFinite(facing);
  return (
    <svg className="ss-facing-dial" data-facing-dial viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false">
      <circle className="ss-facing-dial__face" cx="50" cy="50" r="47" />
      {open ? <circle className="ss-facing-dial__open" cx="50" cy="50" r="47" />
        : <path className="ss-facing-dial__open" d="M50 50 L16.8 16.8 A47 47 0 0 1 83.2 16.8 Z" transform={`rotate(${facing} 50 50)`} />}
      {size >= 76 && POINTS.map(([name, x, y]) => <text key={name} x={x} y={y} textAnchor="middle" fontSize={12 * 100 / size}>{name}</text>)}
      <circle className="ss-facing-dial__spot" cx="50" cy="50" r="7" />
    </svg>
  );
}

/** The sun rating in a word, for rows with no room for its scale. Show the hours beside it. */
export function SunRatingPill({ minutes }) {
  const rating = sunRating(minutes);
  return rating && <span className="ss-sun-rating" data-sun-rating={rating.key}>{rating.word}</span>;
}

/** Direct sun in each season, on a clear day in the middle of it, with the chosen date's season marked. */
export function SeasonBars({ seasons, title = 'Through the year', note = 'Clear day in the middle of each season.' }) {
  const id = useId();
  if (!seasons?.length) return null;
  return (
    <div className="ss-seasons" data-season-bars>
      <h4 id={id}>{title}</h4>
      <ul aria-labelledby={id}>
        {seasons.map(season => <li key={season.key} data-chosen={season.chosen || undefined}>
          <strong>{season.minutes ? formatDuration(season.minutes) : 'No sun'}</strong>{' '}
          <span className="ss-seasons__plot" aria-hidden="true"><i style={{ height: `${Math.max(3, season.share * 100)}%` }} /></span>{' '}
          <span>{season.label}</span>{season.chosen && <>{' '}<small>Your date</small></>}
        </li>)}
      </ul>
      <p>{note}</p>
    </div>
  );
}

function Edge({ icon, label, edge }) {
  if (!edge) return null;
  return <li data-gets={edge.gets || undefined}>
    <ClayIcon name={icon} size={40} />
    <span><span>{label}</span>{' '}<strong>{edge.time}</strong>{' '}<span>{edge.note}</span></span>
  </li>;
}

/** Facing, sunrise and sunset for one outdoor space. */
export function SunAspect({ facing, sun, children = null, dial = 84 }) {
  const edges = sunEdges(sun);
  return (
    <div className="ss-aspect">
      <div className="ss-aspect__facing">
        <FacingDial facing={facing} size={dial} />
        <div>{children}<p className="ss-aspect__label">{Number.isFinite(facing) ? 'Faces' : 'Open to the'}</p>{' '}
          <p className="ss-aspect__word">{Number.isFinite(facing) ? facingWord(facing) : 'Sky'}</p></div>
      </div>
      {edges && <ul className="ss-aspect__edges">
        <Edge icon="morning-sun" label="Sunrise" edge={edges.sunrise} />
        <Edge icon="sunset" label="Sunset" edge={edges.sunset} />
      </ul>}
    </div>
  );
}

/**
 * One outdoor space's sun, the same way on every stay: which way it faces,
 * sunrise and sunset, the shared sun graph, the rating with its hours, and the
 * year. `weather` hatches the hours a loaded forecast hides.
 */
export default function OutdoorSun({ facing, sun, line, seasons = null, weather = null }) {
  const minutes = sunMinutes(sun), rating = sunRating(minutes);
  return (
    <div className="ss-outdoor-sun" data-outdoor-sun>
      <SunAspect facing={facing} sun={sun} />
      <div className="ss-outdoor-sun__graph">
        <p className="ss-outdoor-sun__line">{line}</p>
        {sun && <SunWindowsGraph {...sun} weather={weather} now={null} bare />}
      </div>
      {rating && <ScaleCard icon={rating.index ? 'sun' : 'shaded'} label="Sun rating" value={minutes ? formatDuration(minutes) : null} word={rating.word} tone="sun"
        steps={rating.steps} index={rating.index} position={rating.position} note={SUN_RATING_MEANING}
        spoken={`Sun rating from no sun to lots. This date: ${rating.word.toLowerCase()}.`} />}
      <SeasonBars seasons={seasons} />
    </div>
  );
}
