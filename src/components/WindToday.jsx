import React, { useId, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import { DayChartSlider } from './DayChart.jsx';
import { WindDial } from './graphs/GraphParts.jsx';
import { goodTimes, windTodayChart, windTodayLine } from '../utils/windToday.js';
import { shelterLine } from '../utils/windComfortView.js';
import './WindToday.css';

function WindReadout({ readout }) {
    return (
        <div className="ss-wind-today__readout" data-wind-readout>
            <div className="ss-wind-today__words">
                <p className="ss-wind-today__when" data-wind-when>{readout.when}</p>
                <p className="ss-wind-today__speed" data-wind-speed>
                    {readout.kmh == null ? 'No wind forecast' : (
                        <><strong>{readout.kmh}</strong>{' '}<span>km/h</span></>
                    )}
                </p>
                {readout.fromText && <p className="ss-wind-today__direction">{readout.fromText}</p>}
                {readout.detail && <p className="ss-wind-today__detail">{readout.detail}</p>}
            </div>
            {readout.towards != null && <WindDial towards={readout.towards} />}
        </div>
    );
}

/** The rest of the day in up to three tiles. One left would only repeat the reading above. */
function WindDayParts({ parts }) {
    if (parts.length < 2) return null;
    return (
        <ul className="ss-wind-today__parts" aria-label="Wind through the day" data-wind-parts>
            {parts.map(part => (
                <li key={part.key}>
                    <span>{part.label}</span>{' '}
                    <strong>{part.word}</strong>{' '}
                    <span>up to {part.kmh} km/h</span>
                </li>
            ))}
        </ul>
    );
}

function GoodTimes({ times }) {
    return (
        <div className="ss-wind-today__block" data-wind-times>
            <h4>Good times to sit outside</h4>
            {times.best ? (
                <div className="ss-wind-today__best" data-wind-best>
                    <div className="ss-wind-today__best-head">
                        <ClayIcon name="sun" size={64} />
                        <div>
                            <p>Best time in the sun</p>
                            <strong>{times.best.range}</strong>
                        </div>
                    </div>
                    {times.best.facts.length > 0 && (
                        <dl>
                            {times.best.facts.map(fact => (
                                <div key={fact.key} data-wind-fact={fact.key}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                            ))}
                        </dl>
                    )}
                </div>
            ) : (
                <div className="ss-wind-today__none">
                    <ClayIcon name={times.why === 'heat' ? 'thermometer' : times.why === 'gusts' ? 'windsock' : 'clock'} size={44} />
                    <p data-wind-times-empty>{times.empty}</p>
                </div>
            )}
            {times.also.length > 0 && <p className="ss-wind-today__also" data-wind-also>Also good: <strong>{times.also.join(', ')}</strong></p>}
        </div>
    );
}

const shelterIcon = shelter => (shelter.step <= 1 ? 'wind-sheltered' : 'windsock');
const shelterWords = shelter => shelterLine(shelter).replaceAll(' km/h', '\u00a0km/h');

/** Any wind tunnel, and whose estimate the shelter is. */
function ShelterFacts({ shelter }) {
    const facts = [
        `${shelter.sourceLabel}. Not measured on site.`,
        shelter.note ? `${shelter.note}${shelter.note.endsWith('.') ? '' : '.'}` : null,
    ].filter(Boolean);
    return (
        <>
            {shelter.tunnel && <p className="ss-wind-today__tunnel">{shelter.tunnel}</p>}
            <p className="ss-wind-today__note"><span className="ss-wind-today__stamp">Estimate</span>{' '}{facts.join(' ')}</p>
        </>
    );
}

/** How open the spot is to the wind, in words. */
function WindShelter({ shelter }) {
    return (
        <div className="ss-wind-today__block" data-wind-shelter data-illustrative={shelter.illustrative || undefined}>
            <div className="ss-wind-today__shelter">
                <ClayIcon name={shelterIcon(shelter)} size={64} />
                <div>
                    <h4>{shelter.headline}</h4>
                    <p data-wind-shelter-line>{shelterWords(shelter)}</p>
                </div>
            </div>
            <ShelterFacts shelter={shelter} />
        </div>
    );
}

/** The shelter as one row: the answer shows, and a tap opens how it was worked out. */
function ShelterRow({ shelter }) {
    const [open, setOpen] = useState(false);
    const panelId = useId();
    return (
        <div className="ss-wind-today__shelter-row" data-wind-shelter data-illustrative={shelter.illustrative || undefined}>
            <h4>
                <button type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(value => !value)}>
                    <ClayIcon name={shelterIcon(shelter)} size={40} />
                    <span><strong>How sheltered is this spot?</strong>{' '}{shelter.headline}</span>
                    <ChevronDown size={20} aria-hidden="true" className={open ? 'is-open' : undefined} />
                </button>
            </h4>
            {open && (
                <div id={panelId} className="ss-wind-today__shelter-more">
                    <p data-wind-shelter-line>{shelterWords(shelter)}</p>
                    <ShelterFacts shelter={shelter} />
                </div>
            )}
        </div>
    );
}

/**
 * Wind here today: the day's wind, good times to sit outside and how sheltered
 * the spot is, on the card's time axis. `region` false drops the named
 * landmark, for the partner preview's Sun tab, where the guest card beside it
 * has its own "Wind here today". `brief` is for the guest card, which gives the
 * best time at its top: no good times here, and the shelter is one row that opens.
 */
export default function WindToday({ model, rows, now, shelter, warning, region = true, brief = false, onSelectMinutes, visitHours = null }) {
    const headingId = useId();
    const chart = useMemo(() => windTodayChart(model, { rows, now }), [model, rows, now]);
    const line = useMemo(() => windTodayLine(model, chart, warning), [model, chart, warning]);
    const times = useMemo(() => (brief ? null : goodTimes(model, chart, visitHours)), [brief, model, chart, visitHours]);
    if (!model) return null;
    const Wrapper = region ? 'section' : 'div';

    return (
        <Wrapper className="ss-wind-today" data-wind-today aria-labelledby={region ? headingId : undefined}>
            <div className="ss-wind-today__head">
                <ClayIcon name="windsock" size={52} />
                <div>
                    <h3 id={headingId}>Wind here today</h3>
                    <p data-wind-today-line>{line}</p>
                </div>
            </div>
            {chart && (
                <>
                    <div className="ss-wind-today__panel">
                        <WindReadout readout={chart.readout} />
                        <DayChartSlider model={model} label="Wind hour" valueText={chart.readout.sentence}
                            onSelectMinutes={onSelectMinutes} />
                        <div className="ss-wind-today__ticks" data-wind-ticks aria-hidden="true">
                            {chart.ticks.map(tick => <span key={tick.hour} style={{ '--ss-wind-today-at': tick.at }}>{tick.label}</span>)}
                        </div>
                    </div>
                    <WindDayParts parts={chart.parts} />
                    {chart.estimates.pattern && <p className="ss-wind-today__note">Some hours follow the usual daily pattern because the forecast does not reach them.</p>}
                    {chart.estimates.shelter && <p className="ss-wind-today__note">Some hours use estimated shelter for a different wind direction.</p>}
                </>
            )}
            {times && <GoodTimes times={times} />}
            {shelter && (brief ? <ShelterRow shelter={shelter} /> : <WindShelter shelter={shelter} />)}
        </Wrapper>
    );
}
