import { forwardRef, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import SunSideLane, { SunLaneTicks } from './SunSideLane.jsx';
import { useMicroclimateState } from '../context/MicroclimateContext';
import { lookupMicroclimateEntry } from '../utils/microclimate.js';
import { fetchOpenMeteoWeatherWithMeta } from '../utils/weatherService.js';
import { partnerBestTime, seatingStrip, serviceVisitHours, venueFacts } from '../utils/partnerBoard.js';
import { partnerSunLine } from '../utils/partnerSun.js';
import { partnerBoardHeadline, partnerDataStatus, partnerSourceLine, partnerTodayView } from '../utils/partnerToday.js';
import { PARTNER_DAYS } from '../utils/partnerTools.js';
import { partnerSpecialSave } from '../utils/partnerToolsForm.js';
import { venueVisitHours } from '../utils/venueVisitHours.js';
import './PartnerBoard.css';

const EMPTY_SPECIAL = { days: [], start: '', end: '', deal: '' };

/**
 * The venue point's forecast, fetched the way the guest card's weather is; missing means no advice.
 * `loading` is true until it arrives or fails, so the board never calls a forecast on its way unavailable.
 */
function useVenueForecast(venue) {
    const lat = venue?.lat == null || venue.lat === '' ? NaN : Number(venue.lat);
    const lng = venue?.lng == null || venue.lng === '' ? NaN : Number(venue.lng);
    const place = Number.isFinite(lat) && Number.isFinite(lng) ? `${lat},${lng}` : null;
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!place) return undefined;
        const controller = new AbortController();
        fetchOpenMeteoWeatherWithMeta(lat, lng, controller.signal).then(({ data, fetchedAt }) => {
            if (!controller.signal.aborted) setResult({ place, data, fetchedAt });
        }).catch(() => {
            // Missing forecast means no advice, not a default claim.
            if (!controller.signal.aborted) setResult({ place, data: null, fetchedAt: null });
        });
        return () => controller.abort();
    }, [place, lat, lng]);
    const own = place && result?.place === place ? result : null;
    return { data: own?.data ?? null, fetchedAt: own?.fetchedAt ?? null, loading: Boolean(place) && !own };
}

/** The top of Today: the date, the day's answer and one line under it. */
function BoardAnswer({ date, title, detail }) {
    return <div className="ss-partner-answer">
        {date ? <p className="ss-partner-today-date">{date}</p> : null}
        <h3 id="partner-today-heading">{title}</h3>
        {detail ? <p>{detail}</p> : null}
    </div>;
}

/** Up to three quick facts, each an icon, what it is and its value. */
function BoardFacts({ facts }) {
    if (!facts.length) return null;
    return <dl className="ss-partner-facts">
        {facts.map(fact => <div key={fact.key} data-partner-fact={fact.key}>
            <dt><ClayIcon name={fact.icon} size={32} />{fact.label}</dt>{' '}
            <dd>{fact.value}</dd>
        </div>)}
    </dl>;
}

/**
 * A pub's or café's Today: the service's weather as the answer, three facts,
 * the best time to seat people outside and what's on. `day` is the guest card's
 * day for now (partnerDayModel), so the board and the card agree.
 */
export function PartnerToday({ venue, now, day = null, space = null, whatsOn = null }) {
    const forecast = useVenueForecast(venue);
    // Stale rows included: the status line says how old the venue reading is.
    const { heldById } = useMicroclimateState();
    const timeZone = venue.timeZone ?? venue.timezone;
    const view = partnerTodayView({ venue, forecast: forecast.data, now });
    const { service, tip } = view;
    const headline = partnerBoardHeadline(view, { loading: forecast.loading, feelsLike: day?.feelsLike });
    const visitHours = (service?.source === 'set' ? null : venueVisitHours(venue, now)) ?? serviceVisitHours(service, now, timeZone);
    const strip = seatingStrip({ space, best: partnerBestTime({ day, visitHours }), service, tip, now });
    const facts = venueFacts({ sunLine: partnerSunLine({ space, summary: day?.summary ?? null }), day, service });
    const status = partnerDataStatus({ forecastFetchedAt: forecast.fetchedAt, reading: lookupMicroclimateEntry(heldById, venue.id), now, timeZone });
    const source = partnerSourceLine({ service, forecast: view.forecastMissing ? null : status.forecast });
    return <section className="ss-partner-board" aria-labelledby="partner-today-heading">
        <BoardAnswer date={view.dateLabel} title={headline.title} detail={headline.detail} />
        <BoardFacts facts={facts} />
        {strip ? <dl className="ss-partner-seating" data-tone={strip.tone} data-partner-seating>
            <dt><ClayIcon name="garden-table" size={48} />{strip.label}</dt>{' '}
            <dd><strong>{strip.value}</strong>{strip.note ? <>{' '}<span>{strip.note}</span></> : null}</dd>
        </dl> : null}
        {/* Gusts and good weather are said in the strip; rain and high UV keep their own line. */}
        {tip && !strip?.gusts && !(strip?.tone === 'sun' && tip.key === 'comfortable') ? <p className="ss-partner-service-tip"><ClayIcon name={tip.icon} size={28} /><span><strong>{tip.timeLabel}</strong> {tip.text}</span></p> : null}
        {/* Pubs and bars: what's on sits with the next service, one tap from adding it. */}
        {whatsOn ? <div className="ss-partner-service-on">
            <ClayIcon name="live-music" size={32} />
            <p><strong>What’s on</strong> {whatsOn.next ? `${whatsOn.next.title} · ${whatsOn.next.when}` : 'Nothing added yet'}</p>
            <button type="button" className="ss-action ss-action--secondary" onClick={whatsOn.onAdd}>{whatsOn.next ? 'Add another' : 'Add an event'}</button>
        </div> : null}
        {source ? <p className="ss-partner-board-note" data-partner-source>{source}</p> : null}
        {/* A reading guests can't see is worth a line; a fresh one isn't. */}
        {status.reading && status.reading.status !== 'fresh' ? <p className="ss-partner-service-reading" data-status={status.reading.status}>{status.reading.text}</p> : null}
    </section>;
}

/** A hotel's or a home's Today: who has the sun now, three facts and each side's sun through the day (partnerStayBoard). */
export function PartnerStayToday({ board, date, loading = false, home = false }) {
    const title = board.title ?? (loading ? 'Checking the forecast' : home ? 'Your home today' : 'Your hotel today');
    // The lanes are short on a phone: the first hour, the middle one and the last.
    const hours = board.sides[0]?.lane.ticks ?? [];
    const ticks = [...new Set([hours[0], hours[Math.floor((hours.length - 1) / 2)], hours.at(-1)])].filter(Boolean);
    return <section className="ss-partner-board" aria-labelledby="partner-today-heading">
        <BoardAnswer date={date} title={title} detail={board.detail} />
        <BoardFacts facts={board.facts} />
        {board.sides.length ? <div className="ss-partner-sides">
            <h4>{board.sides.length > 1 ? 'Sun on each side today' : home ? 'Your home’s sun today' : 'Your sun today'}</h4>
            <ul>{board.sides.map(side => <li key={side.id} data-partner-side={side.name}>
                <strong>{side.name}</strong>{' '}
                <SunSideLane lane={side.lane} />
                <span className="ss-partner-side-status">{side.status}</span>
                <span className="sr-only">. {side.windowsText}</span>
            </li>)}</ul>
            {ticks.length ? <SunLaneTicks ticks={ticks} /> : null}
            <p className="ss-partner-board-note">Modelled for a clear day from the building and its neighbours</p>
        </div> : null}
    </section>;
}

/** What to do before service, with how much of it is done. Every row opens the part of the preview that does the job. */
export function PartnerTodoList({ tasks, onTask, heading = 'Before service' }) {
    const done = tasks.filter(task => task.done).length;
    return <section className="ss-partner-todo-section" aria-labelledby="partner-todo-heading">
        <div className="ss-partner-todo-head">
            <h3 className="ss-partner-todo-heading" id="partner-todo-heading">{heading}</h3>
            <p data-partner-progress>{done} of {tasks.length} done</p>
        </div>
        <div className="ss-partner-progress" aria-hidden="true"><span style={{ width: `${tasks.length ? (done / tasks.length) * 100 : 0}%` }} /></div>
        <ul className="ss-partner-todo">{tasks.map(task => <li key={task.key}>
            <button type="button" onClick={event => onTask(task.target, event.currentTarget)} data-done={task.done || undefined}>
                <ClayIcon name={task.icon} size={32} />
                <span><strong>{task.title}</strong><small>{task.detail}</small></span>
                <i className="ss-partner-tick">{task.done ? <Check size={14} strokeWidth={3} aria-label="Done" /> : null}</i>
            </button>
        </li>)}</ul>
    </section>;
}

/**
 * The special, saved on this device as it's typed (no Save button), into the
 * same partner tools the guest card's Specials line already reads. Days and
 * times turn it into a happy hour. It opens in a sheet, whose heading names it.
 */
export const PartnerSpecialEditor = forwardRef(function PartnerSpecialEditor({ tools, update, placeholder = 'e.g. Mulled wine $12 from 5pm', note = null, labelledBy }, inputRef) {
    const [form, setForm] = useState(() => ({ ...EMPTY_SPECIAL, ...tools?.happyHour,
        days: tools?.happyHour?.days ?? [], start: tools?.happyHour?.start ?? '', end: tools?.happyHour?.end ?? '', deal: tools?.happyHour?.deal ?? '' }));
    const [showTimes, setShowTimes] = useState(() => Boolean(tools?.happyHour?.start));
    const [status, setStatus] = useState({ saved: false, error: null });
    const dirty = useRef(false);
    const formRef = useRef(form);
    formRef.current = form;

    const flush = () => {
        if (!dirty.current) return;
        dirty.current = false;
        const result = partnerSpecialSave(formRef.current);
        if (result.error) { setStatus({ saved: false, error: result.error }); return; }
        update('happyHour', result.save);
        setStatus({ saved: Boolean(result.save), error: null });
    };
    useEffect(() => {
        if (!dirty.current) return undefined;
        const timer = setTimeout(flush, 400);
        return () => clearTimeout(timer);
    });
    // Leaving the panel mid-sentence still keeps the special.
    useEffect(() => () => flush(), []);
    const edit = patch => { dirty.current = true; setForm(previous => ({ ...previous, ...patch })); setStatus(previous => ({ ...previous, saved: false })); };

    return <section className="ss-partner-card ss-partner-tools-card ss-partner-special" aria-labelledby={labelledBy}>
        {note ? <p className="ss-partner-help ss-partner-special-note">{note}</p> : null}
        <label className="ss-partner-special-label" htmlFor="partner-special-deal">What’s on special?</label>
        <input ref={inputRef} id="partner-special-deal" type="text" maxLength={80} autoComplete="off" value={form.deal}
            placeholder={placeholder} aria-describedby="partner-special-help"
            onChange={event => edit({ deal: event.target.value })} onBlur={flush} />
        <p id="partner-special-help" className="ss-partner-help">{form.deal.trim().length}/80 · shows on your guest card under Specials · saved on this device as you type</p>
        <button type="button" className="ss-partner-button ss-partner-button--soft ss-partner-special-toggle" aria-expanded={showTimes}
            onClick={() => setShowTimes(value => !value)}>{showTimes ? 'Hide days and times' : 'Add days and times (happy hour)'}</button>
        {showTimes ? <div className="ss-partner-special-times">
            <fieldset className="ss-partner-days"><legend>Happy hour days</legend><div>
                {PARTNER_DAYS.map(day => <button type="button" key={day} aria-pressed={form.days.includes(day)}
                    onClick={() => edit({ days: form.days.includes(day) ? form.days.filter(value => value !== day) : [...form.days, day] })}>{day}</button>)}
            </div></fieldset>
            <div className="ss-partner-form-row">
                <label>Starts<input type="time" value={form.start} onChange={event => edit({ start: event.target.value })} onBlur={flush} /></label>
                <label>Ends<input type="time" value={form.end} onChange={event => edit({ end: event.target.value })} onBlur={flush} /></label>
            </div>
        </div> : null}
        {status.error ? <p role="alert" className="ss-partner-form-error">{status.error}</p> : null}
        <div className="ss-partner-special-foot">
            <p role="status" className="ss-partner-save-status">{status.saved ? 'Saved on this device · Preview only' : ''}</p>
            {form.deal || form.days.length || form.start || form.end ? <button type="button" className="ss-partner-button ss-partner-button--soft"
                onClick={() => { dirty.current = false; setForm(EMPTY_SPECIAL); setStatus({ saved: false, error: null }); update('happyHour', null); }}>Clear</button> : null}
        </div>
    </section>;
});
