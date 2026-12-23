import { useId, useState } from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import {
    AREA_KINDS, DEFAULT_UPDATE_MINUTES, UPDATE_KINDS, UPDATE_MINUTES, areaUpdateLine, areaUpdateTimes, clockTime, updateLengthLabel,
} from '../utils/areaUpdates.js';

/**
 * Right now: one tap per area says what's on there ("Heaters on" under the
 * covered terrace) for the length chosen, and the update ends by itself. Below
 * the switches, the exact lines a guest would read. Local preview by default;
 * only PublishedRightNow supplies the opt-in pilot's server actions.
 */
export default function PartnerRightNow({ areas, kindsFor, updates, onStart, onStop, hint = null, onAddArea = null, timeZone, published = false, busy = false }) {
    const lengthId = useId();
    const [minutes, setMinutes] = useState(DEFAULT_UPDATE_MINUTES);
    const running = (area, kind) => updates.find(update => update.areaId === area.id && update.kind === kind) ?? null;
    return <section className="ss-partner-card ss-partner-now" aria-labelledby="partner-now-heading">
        <div className="ss-partner-section-heading"><ClayIcon name="clock" size={40} /><div>
            <h3 id="partner-now-heading">Right now</h3>
            <p>One tap says what’s on in each area. Each update ends by itself.</p>
        </div></div>
        <div className="ss-partner-now-length">
            <label htmlFor={lengthId}>New updates last</label>
            <select id={lengthId} value={minutes} onChange={event => setMinutes(Number(event.target.value))}>
                {UPDATE_MINUTES.map(length => <option key={length} value={length}>{updateLengthLabel(length)}</option>)}
            </select>
        </div>
        {areas.map(area => {
            const kinds = kindsFor(area);
            return kinds.length ? <fieldset key={area.id} className="ss-partner-toggle-group">
                <legend>{area.name} · {AREA_KINDS[area.kind].label}</legend>
                {kinds.map(kind => {
                    const update = running(area, kind);
                    return <button key={kind} type="button" className="ss-partner-toggle" role="switch" aria-checked={Boolean(update)} disabled={busy}
                        data-area-update={`${area.id}:${kind}`} onClick={() => (update ? onStop(area, kind) : onStart(area, kind, minutes))}>
                        <ClayIcon name={UPDATE_KINDS[kind].icon} size={40} />
                        <span className="ss-partner-toggle-label">{UPDATE_KINDS[kind].label}{' '}
                            <small>{update ? `Until ${clockTime(update.expiresAt, timeZone)}` :
                                kind === 'sunshine' ? 'Off (30 minutes per update)' : 'Off'}</small></span>
                        <span className="ss-partner-switch" aria-hidden="true"><span /></span>
                    </button>;
                })}
            </fieldset> : null;
        })}
        {hint ? <div className="ss-partner-notice ss-partner-now-hint"><ClayIcon name="beer-garden" size={40} /><div>
            <p>{hint}</p>
            {onAddArea ? <button type="button" className="ss-partner-button ss-partner-button--soft" onClick={onAddArea}>Add an area</button> : null}
        </div></div> : null}
        <div className="ss-partner-now-guest" role="status">
            <h4>{published ? 'Published venue reports' : 'What guests would see'}</h4>
            {updates.length ? <ul>{updates.map(update => <li key={`${update.areaId}:${update.kind}`}>
                <ClayIcon name={UPDATE_KINDS[update.kind].icon} size={28} />
                <span><strong>{areaUpdateLine(update)}</strong><small>{areaUpdateTimes(update, timeZone)}</small></span>
            </li>)}</ul> : <p>Nothing right now. Your card shows your listing as usual.</p>}
            <p className="ss-partner-now-note">{published ? 'Each tap publishes to guests. Sun on seating expires in 30 minutes.' : 'Preview only: these show on this phone’s card and map pin. Guests will see them once partner sign-in and publishing are built.'}</p>
        </div>
    </section>;
}
