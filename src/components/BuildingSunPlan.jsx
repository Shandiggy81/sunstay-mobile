import { useId, useState } from 'react';
import { buildingSunAt, buildingSunTime, compassPointAt } from '../utils/buildingSunPlan.js';
import { formatHour } from '../utils/sunForecastState.js';
import { sidesWindLine } from '../utils/buildingSideWind.js';
import { forecastKindAt } from '../utils/venueFilters.js';
import { skyPillWord } from '../utils/skyNow.js';
import { angularDifference } from '../utils/balconySunEngine.js';
import ClayIcon from './common/ClayIcon.jsx';
import { FacingDial } from './OutdoorSun.jsx';
import SunWindowsGraph from './SunWindowsGraph.jsx';
import { cardSunWindows } from '../utils/sunWindowsCard.js';
import { SUN_RATING_MEANING, sunRating } from '../utils/outdoorSun.js';
import './OutsideToday.css';
import './BuildingSunPlan.css';

const WIDTH = 358;
const HEIGHT = 300;
const CENTER = { x: WIDTH / 2, y: 148 };
const RADIUS = 105;
const wallPoints = ['-62,-47 62,-47', '62,-47 62,47', '62,47 -62,47', '-62,47 -62,-47'];
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const point = (bearing, radius) => {
    const { x, y } = compassPointAt(bearing, radius);
    return { x: CENTER.x + x, y: CENTER.y + y };
};
const anchored = ({ x, y }) => ({ left: `${x / WIDTH * 100}%`, top: `${y / HEIGHT * 100}%` });

function BuildingPicture({ view, pale }) {
    const id = useId();
    const walls = wallPoints.map((points, index) => {
        const bearing = view.rotation + 90 * index;
        const candidates = view.sides.filter(side => Number.isFinite(side.bearing)
            && angularDifference(side.bearing, bearing) <= 15);
        return { points, bearing, side: candidates.find(side => side.lit) ?? candidates[0] };
    });
    const arcStart = view.arc && point(view.arc.start, RADIUS);
    const arcEnd = view.arc && point(view.arc.end, RADIUS);
    const shadowLength = view.sun ? 16 + 45 * (1 - Math.min(75, view.sun.altitude) / 75) : 0;

    return (
        <div className="ss-building-sun__picture" role="img" aria-label={view.label} data-building-sun
            data-sky={view.sun ? pale ? 'pale' : 'day' : 'night'}>
            <div aria-hidden="true" className="ss-building-sun__art">
                <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
                    <defs>
                        <linearGradient id={`${id}-roof`} x1="0" y1="0" x2="1" y2="1">
                            <stop stopColor="#fffcf4" /><stop offset="1" stopColor="#dec7ac" />
                        </linearGradient>
                        <filter id={`${id}-shadow`} x="-50%" y="-50%" width="200%" height="200%">
                            <feGaussianBlur stdDeviation="7" />
                        </filter>
                    </defs>
                    <circle cx={CENTER.x} cy={CENTER.y} r={RADIUS} className="ss-building-sun__ring" />
                    {view.arc && <path className="ss-building-sun__arc"
                        d={`M ${arcStart.x} ${arcStart.y} A ${RADIUS} ${RADIUS} 0 ${Number(view.arc.long)} ${Number(view.arc.forward)} ${arcEnd.x} ${arcEnd.y}`} />}
                    <g transform={`translate(${CENTER.x} ${CENTER.y})`}>
                        {view.sun && <ellipse cx="0" cy={shadowLength} rx="55" ry="42" fill="#574b4a" opacity=".25"
                            transform={`rotate(${view.sun.bearing})`} filter={`url(#${id}-shadow)`} />}
                        <g transform={`rotate(${view.rotation})`}>
                            <rect x="-62" y="-43" width="124" height="98" rx="15" fill="#c7a88b" />
                            <rect x="-62" y="-47" width="124" height="94" rx="15" fill={`url(#${id}-roof)`} />
                            <rect x="-49" y="-34" width="98" height="68" rx="10" fill="none" stroke="#ac8f75" strokeOpacity=".3" />
                            <rect x="-23" y="-14" width="46" height="28" rx="7" fill="#dbc4aa" />
                            <rect x="-23" y="-16" width="46" height="25" rx="7" fill="#ede0cf" />
                            {walls.map(({ points, bearing, side }) => <polyline key={bearing} points={points}
                                strokeWidth="5" strokeLinecap="round" className="ss-building-sun__wall"
                                data-lit={side?.lit || undefined} />)}
                        </g>
                    </g>
                </svg>
                <span className="ss-building-sun__north">N</span>
                <span className="ss-building-sun__schematic">Schematic outline</span>
                {walls.map(({ bearing, side }, index) => side && (
                    <span className="ss-building-sun__side-pill" key={bearing}
                        data-lit={side.lit || undefined} style={anchored(point(bearing, index % 2 ? 73 : 58))}>
                        {compass[Math.round(side.bearing / 45) % 8]}
                    </span>
                ))}
                {view.sun && <span className="ss-building-sun__sun" style={anchored(point(view.sun.bearing, RADIUS))}>
                    <ClayIcon name="sun" size={44} />
                </span>}
            </div>
        </div>
    );
}

/** Every side the same way: where it faces, how much sun, and when, on the shared sun graph. */
function SideCards({ sides, day }) {
    return (
        <>
            <ul className="ss-building-sun__sides">
                {sides.map(side => {
                    const rating = sunRating(side.totalMinutes);
                    const sun = side.totalMinutes == null ? null
                        : cardSunWindows({ windows: side.windows, date: day.date, timeZone: day.timeZone, sunrise: day.sunrise, sunset: day.sunset });
                    return <li key={side.id} data-building-side data-lit={side.lit || undefined}>
                        <div className="ss-building-sun__side-head">
                            {Number.isFinite(side.bearing) && <FacingDial facing={side.bearing} size={52} />}
                            <div>
                                <strong>{side.name}</strong>{' '}
                                {rating && <span className="ss-building-sun__rating" data-sun-rating={rating.key}>{rating.word}</span>}
                                {side.most && <>{' '}<span className="ss-building-sun__most">Most sun</span></>}
                            </div>
                            {side.window && rating.index > 0 && <span className="ss-building-sun__duration">{side.duration}</span>}
                        </div>
                        {sun && <SunWindowsGraph variant="mini" {...sun} axisStart={sun.sunrise ?? undefined} axisEnd={sun.sunset ?? undefined} now={null} />}
                        <p className="ss-building-sun__side-foot">{side.window && rating.index > 0 && <><span>{side.window}</span>{' '}</>}
                            <span className="ss-building-sun__status">{side.status}</span></p>
                    </li>;
                })}
            </ul>
            <p className="ss-building-sun__note">{SUN_RATING_MEANING}</p>
        </>
    );
}

/** The report owns its controls. A stay card showing today shares the app's time. */
export default function BuildingSunPlan({ day, now, forecast = null, sky = null, range = null,
    selectedMinutes = null, onSelectMinutes = null, wind = null, children = null }) {
    const [localHour, setLocalHour] = useState(null);
    const time = buildingSunTime(day, now, range);
    const shared = Boolean(time?.live && onSelectMinutes);
    const picked = shared ? (Number.isFinite(selectedMinutes) ? Math.floor(selectedMinutes / 60) : null) : localHour;
    const hour = time ? Math.max(time.start, Math.min(time.end, picked ?? time.nowHour)) : null;
    const observed = Boolean(time?.live && hour === time.nowHour && picked == null);
    const kind = observed ? sky?.kind : forecastKindAt(forecast, hour * 60);
    const pale = Boolean(time?.live && onSelectMinutes && kind !== 'sun' && kind !== 'part');
    const view = day?.sides.length && buildingSunAt(day, time, now, hour,
        { observed, clearSky: !shared || pale });
    const skyWord = observed && shared ? skyPillWord(sky) : null;
    const windLine = time?.live && view ? sidesWindLine(view.sides.map(side => ({
        title: side.name, bearing: side.bearing,
    })), wind) : null;

    return (
        <div className="ss-building-sun">
            {view ? <>
                <BuildingPicture view={view} pale={pale} />
                <div className="ss-building-sun__reading">
                    <span className="ss-building-sun__time-pill">{view.when}{skyWord ? ` · ${skyWord}` : ''}</span>
                    <strong>{view.title}</strong>
                    {view.sentence && <p>{view.sentence}</p>}
                </div>
                <div className="ss-building-sun__time">
                    <input type="range" className="ss-outside__slider" aria-label="Time of day" aria-valuetext={view.label}
                        min={time.start} max={time.end} step="1" value={hour}
                        onChange={event => {
                            const hour = Number(event.target.value);
                            if (shared) onSelectMinutes(hour * 60);
                            else setLocalHour(hour === time.nowHour && time.live ? null : hour);
                        }} />
                    <span aria-hidden="true">{formatHour(time.start)}</span><span aria-hidden="true">{formatHour(time.end)}</span>
                </div>
                {shared && picked != null && <button type="button" className="ss-outside__now" onClick={() => onSelectMinutes(null)}>Back to now</button>}
            </> : <p className="ss-building-sun__empty">Sun estimate unavailable</p>}
            {children ? children(view || null) : view ? <SideCards sides={view.sides} day={day} /> : null}
            {windLine && <p className="ss-building-sun__note ss-building-sun__wind"><ClayIcon name="windsock" size={24} />{windLine}</p>}
        </div>
    );
}
