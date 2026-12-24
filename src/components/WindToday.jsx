import React, { useId, useMemo, useState } from 'react';
import { ArrowUp, ChevronDown } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import { DayChartSlider } from './DayChart.jsx';
import { GraphLegend, WindDial, WindScale } from './graphs/GraphParts.jsx';
import { goodTimes, windTodayChart, windTodayLine } from '../utils/windToday.js';
import { windBand } from '../utils/venueConditionChips.js';
import { WIND_BANDS } from '../utils/weatherScales.js';
import './WindToday.css';

const percent = fraction => `${fraction * 100}%`;
const turn = degrees => `rotate(${degrees}deg)`;
const windColour = kmh => WIND_BANDS[windBand(kmh)]?.day;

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

/** One bar an hour in the wind map's colours, gusts ghosted above, and a dashed line for the wind in the open. */
function WindHourChart({ chart }) {
    return (
        <div className="ss-wind-today__chart" data-wind-chart aria-hidden="true">
            <div className="ss-wind-today__columns" style={{ '--ss-wind-today-cols': chart.columns.length }}>
                {chart.columns.map(col => (
                    <div className="ss-wind-today__column" key={col.hour} data-wind-col={col.hour}
                        data-chosen={col.chosen || undefined} data-estimated={col.estimated || undefined}
                        data-past={col.past || undefined} data-night={col.night || undefined}>
                        {col.towards != null && (
                            <span className="ss-wind-today__arrow" data-wind-arrow>
                                <ArrowUp size={16} strokeWidth={2.75} style={{ transform: turn(col.towards) }} />
                            </span>
                        )}
                        <div className="ss-wind-today__plot">
                            {col.gustKmh != null && (
                                <i className="ss-wind-today__gust" data-wind-gust style={{ height: percent(col.gustLevel) }} />
                            )}
                            {col.kmh != null && (
                                <i className="ss-wind-today__bar" data-wind-bar={col.band} style={{ height: percent(col.level), background: WIND_BANDS[col.band].day }} />
                            )}
                            {col.openKmh != null && (
                                <i className="ss-wind-today__open" data-wind-open style={{ bottom: percent(col.openLevel) }} />
                            )}
                        </div>
                    </div>
                ))}
            </div>
            <div className="ss-wind-today__ticks" data-wind-ticks>
                {chart.ticks.map(tick => (
                    <span key={tick.hour} style={{ left: percent(tick.at), '--ss-wind-today-at': tick.at }}>{tick.label}</span>
                ))}
            </div>
        </div>
    );
}

function GoodTimes({ times, nowHour, onSelectMinutes }) {
    const timesId = useId();
    return (
        <div className="ss-wind-today__block" data-wind-times>
            <h4 id={timesId}>Good times to sit outside</h4>
            {times.best ? (
                <div className="ss-wind-today__best" data-wind-best>
                    <ClayIcon name="sun" size={52} />
                    <div>
                        <p>Best today</p>
                        <strong>{times.best.range}</strong>
                        <p>{times.best.why}</p>
                    </div>
                </div>
            ) : <p data-wind-times-empty>{times.empty}</p>}
            <ul className="ss-wind-today__pills" aria-labelledby={timesId}>
                {times.pills.map(pill => (
                    <li key={pill.hour}>
                        <button type="button" aria-pressed={pill.pressed} data-best={pill.best || undefined}
                            onClick={() => onSelectMinutes(pill.hour === nowHour ? null : pill.hour * 60)}>
                            <strong>{pill.label}</strong>{' '}
                            {pill.kmh != null && <span>{pill.kmh} km/h</span>}
                        </button>
                    </li>
                ))}
            </ul>
            {times.best && <p className="ss-wind-today__note">Gold marks the best stretch. Tap an hour to see its wind.</p>}
        </div>
    );
}

const shelterIcon = shelter => (shelter.step <= 1 ? 'wind-sheltered' : 'windsock');

/** The wind in the open beside the wind here, as two bars on one scale, so the shelter can be seen, and whose estimate it is. */
function ShelterFacts({ shelter }) {
    const { openKmh, hereKmh } = shelter;
    const known = Number.isFinite(openKmh) && Number.isFinite(hereKmh);
    const longest = known ? Math.max(20, openKmh, hereKmh) : null;
    const facts = [
        `${shelter.sourceLabel}. Not measured on site.`,
        shelter.note ? `${shelter.note}${shelter.note.endsWith('.') ? '' : '.'}` : null,
    ].filter(Boolean);
    return (
        <>
            {known && (
                <dl className="ss-wind-today__compare">
                    {[['In the open now', openKmh], ['Here now', hereKmh]].map(([label, kmh]) => (
                        <div key={label}>
                            <dt>{label}</dt>
                            <dd>
                                <i aria-hidden="true"><b style={{ width: percent(Math.max(0.03, kmh / longest)), background: windColour(kmh) }} /></i>
                                <span>{kmh} km/h</span>
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
            {shelter.tunnel && <p className="ss-wind-today__tunnel">{shelter.tunnel}</p>}
            <p className="ss-wind-today__note"><span className="ss-wind-today__stamp">Estimate</span>{' '}{facts.join(' ')}</p>
        </>
    );
}

function WindShelter({ shelter }) {
    return (
        <div className="ss-wind-today__block ss-wind-today__shelter" data-wind-shelter
            data-illustrative={shelter.illustrative || undefined}>
            <div className="ss-wind-today__shelter-head">
                <ClayIcon name={shelterIcon(shelter)} size={52} />
                <div>
                    <h4>{shelter.headline}</h4>
                    <p>{shelter.share}.</p>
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
        <div className="ss-wind-today__shelter ss-wind-today__shelter--row" data-wind-shelter
            data-illustrative={shelter.illustrative || undefined}>
            <h4>
                <button type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(value => !value)}>
                    <ClayIcon name={shelterIcon(shelter)} size={40} />
                    <span><strong>How sheltered is this spot?</strong>{' '}{shelter.headline}</span>
                    <ChevronDown size={20} aria-hidden="true" className={open ? 'is-open' : undefined} />
                </button>
            </h4>
            {open && (
                <div id={panelId} className="ss-wind-today__shelter-more">
                    <p>{shelter.share}.</p>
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
                    <WindReadout readout={chart.readout} />
                    <WindHourChart chart={chart} />
                    <DayChartSlider model={model} label="Wind hour" valueText={chart.readout.sentence}
                        onSelectMinutes={onSelectMinutes} />
                    <WindScale kmh={chart.readout.kmh} />
                    <GraphLegend items={chart.legend} data-wind-legend />
                    {chart.estimates.pattern && <p className="ss-wind-today__note">Faded hours follow the usual daily pattern because the forecast does not reach them.</p>}
                    {chart.estimates.shelter && <p className="ss-wind-today__note">Paler hours use estimated shelter for a different wind direction.</p>}
                </>
            )}
            {times && <GoodTimes times={times} nowHour={model.nowHour} onSelectMinutes={onSelectMinutes} />}
            {shelter && (brief ? <ShelterRow shelter={shelter} /> : <WindShelter shelter={shelter} />)}
        </Wrapper>
    );
}
