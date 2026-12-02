import React, { useMemo } from 'react';
import { sidesWindLine, sunCompassView } from '../utils/sunCompass.js';
import { stayRoomDisplay } from '../utils/stayRoomTypes.js';
import SunSideLane, { SunLaneTicks } from './SunSideLane.jsx';
import './SunCompass.css';

/** Day lanes for the building's sides, with clear-sky times when the live sky blocks direct sun. */
export default function SunCompass({ rooms, venue, date = null, now, wind = null, sky = null }) {
    const view = useMemo(() => sunCompassView({
        rooms, venue, date, now, sky,
        titleFor: (room) => {
            try { return stayRoomDisplay(venue, room, { now })?.title ?? null; } catch { return null; }
        },
    }), [rooms, venue, date, now, sky?.blocksSun, sky?.rain, sky?.kind]);
    if (!view) return null;
    const windLine = view.live ? sidesWindLine(view.sides, wind) : null;

    return (
        <div className="ss-compass" data-sun-compass>
            {view.nowLabel ? (
                <div className="ss-compass__pill-row">
                    <span className="ss-compass__pill" data-side-now-pill style={{ '--ss-compass-pill-at': `${view.lane.now.left}cqw` }}>
                        {view.nowLabel}
                    </span>
                </div>
            ) : <p className="ss-compass__label">Sun by side on this date</p>}
            {view.night && <p className="ss-compass__label">The sun is down</p>}
            <SunLaneTicks ticks={view.lane.ticks} />
            <ul className="ss-compass__list">
                {view.ranked.map(side => (
                    <li key={side.id} data-side-row>
                        <div className="ss-compass__row-heading">
                            <div>
                                <strong>{side.title}</strong>
                                <span>{side.status}</span>
                            </div>
                            <strong>{side.total}</strong>
                        </div>
                        <SunSideLane lane={side.lane} showNow />
                    </li>
                ))}
            </ul>
            <p className="ss-compass__note">
                Clear-sky estimate from the sun’s path and nearby buildings.
                {windLine && ` ${windLine}`}
            </p>
        </div>
    );
}
