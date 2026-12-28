import React, { useId, useMemo } from 'react';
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

/** How open the spot is to the wind, in words. */
function WindShelter({ shelter }) {
    const facts = [
        `${shelter.sourceLabel}. Not measured on site.`,
        shelter.note ? `${shelter.note}${shelter.note.endsWith('.') ? '' : '.'}` : null,
    ].filter(Boolean);
    return (
        <div className="ss-wind-today__block" data-wind-shelter data-illustrative={shelter.illustrative || undefined}>
            <div className="ss-wind-today__shelter">
                <ClayIcon name={shelter.step <= 1 ? 'wind-sheltered' : 'windsock'} size={64} />
                <div>
                    <h4>{shelter.headline}</h4>
                    <p data-wind-shelter-line>{shelterLine(shelter).replaceAll(' km/h', '\u00a0km/h')}</p>
                </div>
            </div>
            {shelter.tunnel && <p className="ss-wind-today__tunnel">{shelter.tunnel}</p>}
            <p className="ss-wind-today__note"><span className="ss-wind-today__stamp">Estimate</span>{' '}{facts.join(' ')}</p>
        </div>
    );
}

/**
 * Wind here today: the day's wind, good times to sit outside and how sheltered
 * the spot is, on the card's time axis. `region` false drops the named
 * landmark, for the partner preview's Sun tab, where the guest card beside it
 * has its own "Wind here today".
 */
export default function WindToday({ model, rows, now, shelter, warning, region = true, onSelectMinutes, visitHours = null }) {
    const headingId = useId();
    const chart = useMemo(() => windTodayChart(model, { rows, now }), [model, rows, now]);
    const line = useMemo(() => windTodayLine(model, chart, warning), [model, chart, warning]);
    const times = useMemo(() => goodTimes(model, chart, visitHours), [model, chart, visitHours]);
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
            {shelter && <WindShelter shelter={shelter} />}
        </Wrapper>
    );
}
