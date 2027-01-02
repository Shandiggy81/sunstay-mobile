import React, { useId, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import ClayIcon from './common/ClayIcon';
import WeatherCredit from './common/WeatherCredit';
import { EVENT_CATEGORIES, warmPairings } from '../utils/afterDarkEvents.js';
import {
    AFTER_DARK_SCOPES, afterDarkDistanceLabel, afterDarkNightDate, afterDarkOriginLine, afterDarkPlaceLine, afterDarkPriceLabel,
    afterDarkScope, afterDarkTitle, displayAfterDarkTitle, eveningForecast, formatAfterDarkTime, showtimeNote, ticketSiteName, tonightsEvents,
} from '../utils/afterDarkHome.js';
import { useMinuteNow } from '../hooks/useCafeRowSun.js';
import './AfterDarkPanel.css';

function EventRow({ event, weather, venues, evening }) {
    const category = EVENT_CATEGORIES[event.category];
    const note = showtimeNote(event, weather, evening);
    const pairing = warmPairings(event, venues, { weather })[0];
    const price = afterDarkPriceLabel(event);
    const title = displayAfterDarkTitle(afterDarkTitle(event));
    const time = formatAfterDarkTime(event.start);
    const place = afterDarkPlaceLine(event);
    const distance = afterDarkDistanceLabel(event);
    const site = event.ticketUrl ? ticketSiteName(event.ticketUrl) : null;
    const localDetails = event.source === 'live-music-locator' && event.sourceUrl;
    return (
        <article className="ss-after-dark-event" aria-label={title}>
            <time className="ss-after-dark-time" dateTime={event.start} title="Melbourne time">{time}</time>
            <div className="ss-after-dark-event-content">
                <p className="ss-after-dark-category"><ClayIcon name={category.icon} size={20} />
                    <span>{category.label}{place && <> · {place}</>}</span>
                </p>
                <h3>{title}</h3>
                {note && <div className="ss-after-dark-forecast">
                    {note.line && <p>{note.line}</p>}
                    {note.advice && <p className="ss-after-dark-advice">{note.advice}</p>}
                </div>}
                {pairing && <p className="ss-after-dark-pairing">
                    <ClayIcon name="indoor-warmth" size={20} />
                    <span>{pairing.line}</span>
                </p>}
                {event.access && <p className="ss-after-dark-access">
                    <ClayIcon name="wheelchair" size={20} />
                    <span><strong>Access:</strong>{' '}{event.access}</span>
                </p>}
                {(distance || event.adultsOnly || price || event.ticketUrl || localDetails) && <div className="ss-after-dark-event-footer">
                    <div className="ss-after-dark-event-facts">
                        {distance && <span className="ss-after-dark-when">{distance}</span>}
                        {event.adultsOnly && <span className="ss-after-dark-age">18+</span>}
                        {price && <span className="ss-after-dark-price">{price}</span>}
                    </div>
                    {(event.ticketUrl || localDetails) && <a href={event.ticketUrl || localDetails} target="_blank" rel="noopener noreferrer"
                        aria-label={event.ticketUrl ? `Tickets for ${title}${site ? `, on ${site}` : ''}` : `Event details for ${title}, on Live Music Locator`} className="ss-after-dark-tickets">
                        {event.ticketUrl ? 'Tickets' : 'Details'}{' '}<ExternalLink size={16} aria-hidden="true" />
                    </a>}
                </div>}
            </div>
        </article>
    );
}

/**
 * Existing event engine and weather, presented as a list without event map
 * pins, so it works when the map doesn't. Nearby is the default; Wider
 * Melbourne is the opt-in under the list.
 */
export default function AfterDarkPanel({
    origin, venues, weather, state, scope = 'nearby', onScope, onRetry, onCosy, onLocate, locating = false, locateHint = null,
}) {
    const [category, setCategory] = useState(null);
    const [freeOnly, setFreeOnly] = useState(false);
    const reachLabel = useId();
    const reach = afterDarkScope(scope);
    const { radiusKm } = AFTER_DARK_SCOPES[reach];
    const now = useMinuteNow();
    const events = useMemo(() => tonightsEvents(state.events, {
        now: new Date(now), origin, maxKm: radiusKm, categories: category ? [category] : null, freeOnly,
    }), [state.events, origin, radiusKm, category, freeOnly, now]);
    const evening = useMemo(() => eveningForecast(events, weather), [events, weather]);
    // "10:30pm" is wider than the 56px time column: widen every row together so they stay aligned.
    const longTimes = events.some(event => formatAfterDarkTime(event.start).includes(':'));
    const updated = formatAfterDarkTime(state.fetchedAt);
    const night = afterDarkNightDate(new Date(now));
    const loading = state.status === 'loading' || state.status === 'idle';

    return (
        <section className="ss-after-dark-panel" aria-label="Tonight's events"
            onPointerDownCapture={event => event.stopPropagation()}>
            <div className="ss-after-dark-context">
                <div className="ss-after-dark-origin-row">
                    <p className="ss-after-dark-origin" role="status">{locating ? 'Finding you…' : locateHint ?? afterDarkOriginLine(origin, reach)}</p>
                    {onLocate && origin.kind !== 'location' && <button type="button" className="ss-after-dark-locate"
                        onClick={onLocate} disabled={locating}>
                        <ClayIcon name="map-pin" size={22} />Near me
                    </button>}
                </div>
                {evening && <p className="ss-after-dark-evening">{evening.line}</p>}
            </div>
            <div className="ss-after-dark-filters">
                <div className="ss-after-dark-categories" role="group" aria-label="Event category">
                    <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)}>
                        <ClayIcon name="night" size={24} />All
                    </button>
                    {Object.entries(EVENT_CATEGORIES).map(([key, item]) => <button key={key} type="button"
                        aria-pressed={category === key} onClick={() => setCategory(key)}>
                        <ClayIcon name={item.icon} size={24} />{item.label}
                    </button>)}
                    <button type="button" className="ss-after-dark-free" aria-pressed={freeOnly}
                        onClick={() => setFreeOnly(value => !value)}>Free</button>
                </div>
            </div>
            <div className="ss-after-dark-results" aria-busy={loading}>
                {loading ? <div role="status" className="ss-after-dark-loading">
                    <span className="sr-only">Loading tonight's events</span>
                    {[0, 1, 2].map(key => <div className="ss-after-dark-skeleton" key={key} aria-hidden="true">
                        <span className="ss-after-dark-skeleton-time" />
                        <div className="ss-after-dark-event-content"><span /><span /><span /></div>
                    </div>)}
                </div> : state.status === 'error' ? <div className="ss-after-dark-state" role="alert">
                    <ClayIcon name="night" size={48} />
                    <p>Can't load tonight's events right now.</p>
                    <button type="button" onClick={onRetry}>Retry</button>
                </div> : events.length === 0 ? <div className="ss-after-dark-state" role="status">
                    <ClayIcon name="night" size={48} />
                    <p>{reach === 'nearby' ? 'No shows listed near here tonight.' : `No shows listed within ${radiusKm} km tonight.`}</p>
                    <button type="button" onClick={onCosy}><ClayIcon name="indoor-warmth" size={26} />Cosy spots</button>
                </div> : <div className={`ss-after-dark-event-list${longTimes ? ' ss-after-dark-event-list--long-times' : ''}`}>
                    {events.map(event => <EventRow key={event.id} event={event} weather={weather} venues={venues} evening={evening} />)}
                </div>}
                {onScope && <div className="ss-after-dark-reach" role="group" aria-labelledby={reachLabel}>
                    <span id={reachLabel} className="ss-after-dark-reach-label">How far</span>
                    {Object.entries(AFTER_DARK_SCOPES).map(([key, item]) => <button key={key} type="button"
                        aria-pressed={reach === key} onClick={() => onScope(key)}>{item.label}</button>)}
                </div>}
                <p className="ss-after-dark-source">
                    {state.ticketmasterStatus === 'unavailable' ? 'Ticketmaster unavailable' : 'Events from Ticketmaster'}{state.lmlStatus === 'ready' && <> · Data courtesy of <a href="https://lml.live" target="_blank" rel="noopener noreferrer">Live Music Locator</a></>}{state.lmlStatus === 'unavailable' && <> · Live Music Locator unavailable</>}{state.oneStatus === 'ready' && <> · <a href="https://oneticket.com.au/" target="_blank" rel="noopener noreferrer">One Ticket</a> (reviewed comedy venues; locations: <a href="https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/" target="_blank" rel="noopener noreferrer">City of Melbourne</a>, CC BY){state.oneLimited && <> · Partial list</>}</>}{state.oneStatus === 'unavailable' && <> · One Ticket unavailable</>}{night && <> for {night}</>}{updated && <> · updated <time dateTime={state.fetchedAt} title="Melbourne time">{updated}</time></>}.
                    {' '}Many pub gigs and comedy nights sell tickets elsewhere, so they may not be listed. <WeatherCredit />
                </p>
            </div>
        </section>
    );
}
