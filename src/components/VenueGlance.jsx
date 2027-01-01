import React, { useId } from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import FeatureMedallion from './common/FeatureMedallion.jsx';
import { AREA_UPDATE_SOURCE, UPDATE_KINDS, areaUpdateLine, areaUpdateTimes } from '../utils/areaUpdates.js';
import { formatHappyHourRange } from '../utils/happyHour.js';
import { PARTNER_PREVIEW_NOTE } from '../utils/partnerTools.js';
import { updateFeature } from '../utils/venueGlance.js';
import './VenueGlance.css';

/** Tonight's evening forecast, on the real clock: it doesn't follow the time slider. */
export function TonightFeelSection({ view }) {
    const headingId = useId();
    if (!view) return null;
    return (
        <section aria-labelledby={headingId} data-tonight-feel className="ss-glance-tonight">
            <ClayIcon name={view.icon} size={48} />
            <div>
                <h3 id={headingId}><span className="sr-only">Tonight: </span>{view.verdict}</h3>
                <p>{view.detail}</p>
                <span className="sr-only">Open-Meteo hourly forecast · Melbourne evening</span>
            </div>
        </section>
    );
}

/**
 * What's left of today on a venue's card: the best time outside, tonight and
 * the hours. They run from now, so they stay put while the slider above moves.
 * The best time comes from venueGlance.js.
 */
export function VenueGlance({ best, tonight, hours = null }) {
    if (!best && !tonight && !hours) return null;
    return (
        <div className="ss-glance" data-venue-glance>
            {best ? (
                <dl className="ss-glance-best" data-glance="best" data-tone={best.tone}>
                    <dt><ClayIcon name="garden-table" size={48} />{best.label}</dt>
                    <dd><strong>{best.value}</strong>{best.note ? <>{' '}<span>{best.note}</span></> : null}</dd>
                </dl>
            ) : null}
            <TonightFeelSection view={tonight} />
            {hours ? <p className="ss-glance-hours"><ClayIcon name="clock" size={28} /><span>{hours}</span></p> : null}
        </div>
    );
}

/**
 * Right-now updates for this venue's areas, each with when it was set and when
 * it ends, on the glow its map pin has. They say whose word they are: venue
 * staff in the publishing pilot, otherwise only this device's partner preview.
 */
export function LiveAreaUpdates({ updates = [], timeZone, source }) {
    if (!updates.length) return null;
    return (
        <div role="status" className="ss-venue-live-note">
            <ul>{updates.map(update => (
                <li key={`${update.areaId}:${update.kind}`} className="ss-live-feature" data-feature={updateFeature(update.kind)}>
                    <FeatureMedallion on feature={updateFeature(update.kind)} icon={UPDATE_KINDS[update.kind].icon} size={64} />
                    <span>{areaUpdateLine(update)}<small>{areaUpdateTimes(update, timeZone)}</small></span>
                </li>
            ))}</ul>
            <p className="ss-venue-live-note-source">{source === 'venue_staff' ? 'Reported by venue staff, not a forecast' : AREA_UPDATE_SOURCE}</p>
        </div>
    );
}

/** Warmth, shade and shelter the venue lists. Listed, not switched on, and it says so. */
export function ListedComforts({ comforts = [] }) {
    const headingId = useId();
    if (!comforts.length) return null;
    return (
        <section aria-labelledby={headingId} className="ss-comforts" data-listed-comforts>
            <h3 id={headingId}>Warmth and shelter here</h3>
            <ul>{comforts.map(item => (
                <li key={item.key}><FeatureMedallion feature={item.feature} icon={item.icon} size={60} /><span>{item.label}</span></li>
            ))}</ul>
        </section>
    );
}

export function HappyHourSection({ happyHour, fromPartnerPreview = false }) {
    const headingId = useId();
    if (!happyHour) return null;
    return (
        <section aria-labelledby={headingId} data-venue-section="specials" className="ss-special">
            <ClayIcon name={happyHour.start ? 'cocktail' : 'dining'} size={56} />
            <div>
                <h3 id={headingId}>{happyHour.start ? 'Happy hour' : 'Specials'}</h3>
                {happyHour.start && happyHour.end ? <p className="ss-special__when">
                    {Array.isArray(happyHour.days) && happyHour.days.length ? `${happyHour.days.join(', ')} · ` : ''}
                    {formatHappyHourRange(happyHour.start, happyHour.end)}
                </p> : null}
                {happyHour.deal ? <p>{happyHour.deal}</p> : null}
                {fromPartnerPreview ? <p className="ss-venue-fact-source">{PARTNER_PREVIEW_NOTE}</p> : null}
            </div>
        </section>
    );
}
