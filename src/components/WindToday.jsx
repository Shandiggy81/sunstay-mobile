import React, { useId, useMemo } from 'react';
import { ArrowUp } from 'lucide-react';
import { DayChartSlider } from './DayChart.jsx';
import { goodTimes, windTodayChart, windTodayLine } from '../utils/windToday.js';
import './WindToday.css';

const percent = fraction => `${fraction * 100}%`;
const turn = degrees => `rotate(${degrees}deg)`;

function WindReadout({ readout }) {
    return (
        <div className="ss-wind-today__readout" data-wind-readout>
            <p className="ss-wind-today__when" data-wind-when>{readout.when}</p>
            <div className="ss-wind-today__reading">
                <p className="ss-wind-today__speed" data-wind-speed>
                    {readout.kmh == null ? 'No wind forecast' : (
                        <><strong>{readout.kmh}</strong>{' '}<span>km/h</span></>
                    )}
                </p>
                {readout.towards != null && (
                    <p className="ss-wind-today__direction">
                        <span className="ss-wind-today__direction-icon" aria-hidden="true">
                            <ArrowUp size={18} style={{ transform: turn(readout.towards) }} />
                        </span>
                        {readout.fromText}
                    </p>
                )}
            </div>
            {readout.detail && <p className="ss-wind-today__detail">{readout.detail}</p>}
        </div>
    );
}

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
                                <ArrowUp size={12} style={{ transform: turn(col.towards) }} />
                            </span>
                        )}
                        <div className="ss-wind-today__plot">
                            {col.gustKmh != null && (
                                <i className="ss-wind-today__gust" data-wind-gust style={{ height: percent(col.gustLevel) }} />
                            )}
                            {col.kmh != null && (
                                <i className="ss-wind-today__bar" data-wind-bar style={{ height: percent(col.level) }} />
                            )}
                        </div>
                        {col.sun && (
                            <div className="ss-wind-today__sun" data-wind-sun>
                                <i className="ss-wind-today__sun-clear" style={{ width: percent(col.sun.clear) }} />
                                <i className="ss-wind-today__sun-forecast" style={{ width: percent(col.sun.forecast) }} />
                            </div>
                        )}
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
                    <p>Best today</p>
                    <strong>{times.best.range}</strong>
                    <p>{times.best.why}</p>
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

function WindShelter({ shelter }) {
    return (
        <div className="ss-wind-today__block ss-wind-today__shelter" data-wind-shelter
            data-illustrative={shelter.illustrative || undefined}>
            <h4>How windy this spot gets</h4>
            {Number.isFinite(shelter.openKmh) && Number.isFinite(shelter.hereKmh) && (
                <dl className="ss-wind-today__shelter-tiles">
                    <div><dt>In the open now</dt><dd>{shelter.openKmh} km/h</dd></div>
                    <div><dt>Here now</dt><dd>{shelter.hereKmh} km/h</dd></div>
                </dl>
            )}
            <p>{shelter.share}.</p>
            <div className="ss-wind-today__scale" role="img"
                aria-label={`Wind exposure: ${shelter.headline}, on a scale from sheltered to funnels wind.`}
                style={{ '--ss-wind-today-position': `${shelter.position}cqw` }}>
                <strong className="ss-wind-today__scale-label">{shelter.headline}</strong>
                <div className="ss-wind-today__track"><i className="ss-wind-today__dot" /></div>
                <div className="ss-wind-today__scale-ends"><span>Sheltered</span><span>Funnels wind</span></div>
            </div>
            {shelter.note && <p className="ss-wind-today__note">{shelter.note}{shelter.note.endsWith('.') ? '' : '.'}</p>}
            {shelter.tunnel && <p className="ss-wind-today__note">{shelter.tunnel}</p>}
            <p className="ss-wind-today__note">{shelter.sourceLabel}</p>
        </div>
    );
}

/**
 * Wind here today: the day's wind, good times to sit outside and how sheltered
 * the spot is, on the card's time axis. `region` false drops the named
 * landmark, for the partner preview's Sun tab, where the guest card beside it
 * has its own "Wind here today".
 */
export default function WindToday({ model, rows, now, shelter, warning, showSun = false, region = true, onSelectMinutes, visitHours = null }) {
    const headingId = useId();
    const chart = useMemo(() => windTodayChart(model, { rows, now, showSun }), [model, rows, now, showSun]);
    const line = useMemo(() => windTodayLine(model, chart, warning), [model, chart, warning]);
    const times = useMemo(() => goodTimes(model, chart, visitHours), [model, chart, visitHours]);
    if (!model) return null;
    const Wrapper = region ? 'section' : 'div';

    return (
        <Wrapper className="ss-wind-today" data-wind-today aria-labelledby={region ? headingId : undefined}>
            <h3 id={headingId}>Wind here today</h3>
            <p data-wind-today-line>{line}</p>
            {chart && (
                <>
                    <WindReadout readout={chart.readout} />
                    <WindHourChart chart={chart} />
                    <DayChartSlider model={model} label="Wind hour" valueText={chart.readout.sentence}
                        onSelectMinutes={onSelectMinutes} />
                    <ul className="ss-wind-today__legend" data-wind-legend>
                        {chart.legend.map(item => (
                            <li key={item.key}><i data-wind-swatch={item.key} />{item.label}</li>
                        ))}
                    </ul>
                    {chart.estimates.pattern && <p className="ss-wind-today__note">Faded hours follow the usual daily pattern because the forecast does not reach them.</p>}
                    {chart.estimates.shelter && <p className="ss-wind-today__note">Paler hours use estimated shelter for a different wind direction.</p>}
                </>
            )}
            {times && <GoodTimes times={times} nowHour={model.nowHour} onSelectMinutes={onSelectMinutes} />}
            {shelter && <WindShelter shelter={shelter} />}
        </Wrapper>
    );
}
