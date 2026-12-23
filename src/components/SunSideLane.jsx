import React from 'react';
import './graphs/graphs.css';
import './SunSideLane.css';

const laneRange = ({ left, width }) => ({ left: `${left}%`, width: `${width}%` });

export function SunLaneTicks({ ticks }) {
    return (
        <div className="ss-sun-lane-ticks" data-side-ticks aria-hidden="true">
            {ticks.map(({ hour, left, label }) => <span key={hour} style={{ left: `${left}%` }}>{label}</span>)}
        </div>
    );
}

export default function SunSideLane({ lane, showNow = false }) {
    if (!lane) return null;
    return (
        <span className="ss-sun-side-lane" data-side-lane aria-hidden="true">
            <span className="ss-sun-side-lane__track">
                {lane.nights.map(night => (
                    <span key={night.left} className="ss-sun-side-lane__night" style={laneRange(night)} />
                ))}
                {lane.segments.map(segment => (
                    <span key={segment.left} className="ss-sun-side-lane__segment" data-tone={segment.tone} style={laneRange(segment)} />
                ))}
            </span>
            {showNow && lane.now && <span className="ss-sun-side-lane__now" data-side-now style={{ left: `${lane.now.left}%` }} />}
        </span>
    );
}
