import React, { memo, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import ScaleCard from './ScaleCard.jsx';
import WindComfortPanel from './WindComfortPanel.jsx';
import WindToday from './WindToday.jsx';
import ForecastErrorBoundary from './common/ForecastErrorBoundary';
import { airView, uvView } from '../utils/venueGlance.js';
import './ConditionCards.css';

/** Today's UV right now, from the forecast the card already has. */
export function UvCard({ uvIndex }) {
    const view = uvView(uvIndex);
    if (!view) return null;
    return (
        <ScaleCard icon="high-uv" label="UV index now" value={view.value} word={view.label} tone="uv" steps={view.steps} index={view.index} position={view.position}
            note={view.advice} spoken={`UV scale from low to extreme. Now ${view.value}, ${view.label.toLowerCase()}.`} />
    );
}

function AirCard({ label, pm25 }) {
    const view = airView({ label, pm25 });
    if (!view) return (
        <div className="ss-condition" data-condition-card="air">
            <div className="ss-condition__head"><ClayIcon name="fog" size={52} /><div><p className="ss-condition__label">Air quality</p><p className="ss-condition__value"><span>Not available yet</span></p></div></div>
        </div>
    );
    return (
        <ScaleCard icon="fog" label="Air quality" word={view.label} tone="air" steps={view.steps} index={view.index} position={view.position}
            note={view.value == null ? null : `Fine smoke and dust (PM2.5): ${view.value} µg/m³, averaged over the next 8 hours.`}
            source="Open-Meteo air quality forecast for the area, not measured at the venue."
            spoken={`Air quality scale from pristine to poor. Now ${view.label.toLowerCase()}.`} />
    );
}

// The cached venues_in_bbox reading: sun_now / sun_hour_fraction (Melbourne-local
// hour), effective_wind (m/s at the venue) and comfort_hint. Rendered only when
// the venue has a profile row.
const MicroclimatePanel = memo(function MicroclimatePanel({ reading, atLabel }) {
    if (!reading?.available) return null;
    const pct = reading.sunFraction == null ? 0 : Math.round(reading.sunFraction * 100);
    const isEstimate = reading.confidence != null && reading.confidence < 0.5;
    return (
        <div className="ss-condition" data-condition-card="microclimate">
            <div className="ss-condition__head">
                <ClayIcon name={pct >= 50 ? 'sun-facing-facade' : 'shaded'} size={52} />
                <div>
                    <p className="ss-condition__label">Microclimate at {atLabel}{reading.isLiveSun ? <>{' '}<em>Live</em></> : null}</p>
                    <p className="ss-condition__value"><strong>{reading.sunPercent}</strong>{reading.sunLabel ? <>{' '}<span>{reading.sunLabel}</span></> : null}</p>
                </div>
            </div>
            <div className="ss-condition__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Sun availability at ${atLabel}`}>
                <i style={{ width: `${pct}%` }} />
            </div>
            {reading.windLabel || reading.comfortHint ? <p className="ss-condition__note">{[reading.windLabel, reading.comfortHint].filter(Boolean).join(' · ')}</p> : null}
            {isEstimate ? <p className="ss-condition__source">Modelled from street geometry, not measured on site.</p> : null}
        </div>
    );
});

const SHIELDS = [
    { key: 'windbreak', icon: 'wind-sheltered', label: 'Windbreak' },
    { key: 'rainCover', icon: 'umbrella', label: 'Rain cover' },
    { key: 'shade', icon: 'shaded', label: 'Shade' },
];

function ShelterCard({ shielding }) {
    const rows = SHIELDS.filter(({ key }) => shielding?.[key] != null);
    if (!rows.length) return null;
    return (
        <div className="ss-condition" data-condition-card="shelter">
            <p className="ss-condition__label">Shelter</p>
            <ul className="ss-condition__shields">
                {rows.map(({ key, icon, label }) => {
                    const share = Math.round(Math.min(1, Math.max(0, Number(shielding[key]))) * 100);
                    return <li key={key}><ClayIcon name={icon} size={44} /><span>{label}</span>{' '}<strong>{share}%</strong><div className="ss-condition__bar"><i style={{ width: `${share}%` }} /></div></li>;
                })}
            </ul>
        </div>
    );
}

/**
 * UV up front, then air quality, rain radar and wind comfort. Those three come
 * from rate-limited third-party APIs, so they load only when someone opens them.
 */
export default function ConditionCards({ open, onToggle, uvIndex, aqLabel, pm25 = null, rainArrivalMins, rainArrivalLabel, venue, microclimate, microclimateEntry = null, microclimateAtLabel, shielding, windSection = null, windSectionShown = false, windDay = null, windRows = null }) {
    // Per card: the partner preview's guest view can sit on the page beside this card.
    const panelId = useId();
    return (
        <div className="ss-conditions">
            <UvCard uvIndex={uvIndex} />
            <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? panelId : undefined} className="ss-venue-more-weather">
                <span className="ss-conditions__icons" aria-hidden="true"><ClayIcon name="fog" size={36} /><ClayIcon name="windsock" size={36} /></span>
                <span>UV, air quality and wind comfort</span>
                <ChevronDown size={20} aria-hidden="true" className={open ? 'is-open' : undefined} />
            </button>
            {open ? (
                <div id={panelId} className="ss-venue-weather-details">
                    <AirCard label={aqLabel} pm25={pm25} />
                    {rainArrivalMins !== null && rainArrivalMins <= 45 && rainArrivalLabel ? (
                        <div className="ss-condition" data-condition-card="rain" role="status">
                            <div className="ss-condition__head">
                                <ClayIcon name="rain" size={52} />
                                <div><p className="ss-condition__value"><span>{rainArrivalLabel}</span></p><p className="ss-condition__note">Rain nearby on radar. Covered seating is the safer bet.</p></div>
                            </div>
                        </div>
                    ) : null}
                    <MicroclimatePanel reading={microclimate} atLabel={microclimateAtLabel} />
                    <ShelterCard shielding={shielding} />
                    <ForecastErrorBoundary>
                        <WindComfortPanel venue={venue} microclimate={microclimateEntry} windSectionShown={windSectionShown} day={windDay} dayRows={windRows} />
                    </ForecastErrorBoundary>
                    {windSection ? <ForecastErrorBoundary><WindToday {...windSection} /></ForecastErrorBoundary> : null}
                </div>
            ) : null}
        </div>
    );
}
