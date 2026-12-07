import React, { useId, useMemo } from 'react';
import { outsideHill } from '../utils/outsideHill.js';
import { WIND_FACTOR_STEPS } from '../utils/windComfortView.js';
import {
    DayChartAxis, DayChartFoot, DayChartIcons, DayChartPeak, DayChartPill, DayChartSky, DayChartSlider, pickHour,
} from './DayChart.jsx';
import './OutsideToday.css';

const BAR_MAX_PX = 44;
// 45 km/h at the table fills the lane; anything stronger is drawn at full height.
const barHeight = kmh => (kmh == null ? 0 : Math.max(4, Math.min(BAR_MAX_PX, Math.round((kmh / 45) * BAR_MAX_PX))));

function OutsideHillChart({ hill, lanes, hasWind }) {
    const id = `outside-hill-${useId().replace(/:/g, '')}`;
    const { marker, peak } = hill;

    return (
        <div className="ss-outside__chart" aria-hidden="true">
            <DayChartIcons icons={hill.icons} kind="hill" />
            <DayChartPill marker={marker} kind="hill" />
            <div className="ss-outside__hill">
                <DayChartSky id={id} nights={hill.nights} marker={marker} data-outside-hill defs={<>
                    <linearGradient id={`${id}-hill`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="var(--color-amber-200)" />
                        <stop offset="1" stopColor="var(--color-accent)" />
                    </linearGradient>
                    {hill.blocked.length > 0 && <>
                        <clipPath id={`${id}-blocked`}>
                            {hill.blocked.map(({ x0, x1 }) => (
                                <rect key={x0} x={x0} width={x1 - x0} height={hill.baseline} />
                            ))}
                        </clipPath>
                        <pattern id={`${id}-hatch`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
                            <rect width="2" height="6" fill="#94a3b8" />
                        </pattern>
                    </>}
                </>}>
                    {hill.path && <>
                        <path data-hill d={hill.path} fill={`url(#${id}-hill)`} />
                        {hill.blocked.length > 0 && (
                            <g data-hill-blocked clipPath={`url(#${id}-blocked)`}>
                                <path d={hill.path} fill="#fde68a" />
                                <path d={hill.path} fill={`url(#${id}-hatch)`} opacity="0.35" />
                            </g>
                        )}
                    </>}
                </DayChartSky>
                {peak && <DayChartPeak peak={peak} />}
            </div>
            {hasWind && (
                <div className="ss-outside__wind" style={{ '--ss-outside-cols': lanes.length }}>
                    {lanes.map(lane => (
                        <i key={lane.hour} data-band={lane.windBand ?? undefined} data-estimated={lane.estimated ? '' : undefined}
                            style={{ height: barHeight(lane.windKmh) }} />
                    ))}
                </div>
            )}
            <DayChartAxis ticks={hill.ticks} />
        </div>
    );
}

/** The card's headline: sun and wind in one line, for now or the hour the guest picked. */
export function OutsideVerdict({ model }) {
    if (!model?.verdict) return null;
    return (
        <h3 className="ss-outside-verdict" data-outside-verdict={model.verdict.state}>
            <span>{model.whenLabel}</span>
            {model.verdict.headline}
        </h3>
    );
}

/**
 * Today's sun and wind at this venue on one time axis, with a slider that
 * moves the whole app's time of day (the same one the map and list read).
 * `children` is the weather row for the chosen hour, so it sits by the chart.
 *
 * @param {{ model: ReturnType<typeof import('../utils/outsideToday.js').outsideToday>, onSelectMinutes: (minutes: number|null) => void,
 *   sky?: ReturnType<typeof import('../utils/skyNow.js').skyNow>|null, shelter?: object|null, children?: React.ReactNode }} props
 */
export default function OutsideToday({ model, onSelectMinutes, sky = null, shelter = null, children = null }) {
    const headingId = useId();
    const timesId = useId();
    const hill = useMemo(() => outsideHill(model, { sky }), [model, sky]);
    if (!model) return null;
    const { lanes, selectedHour } = model;
    const hasEstimates = lanes.some(lane => lane.estimated);
    const hasWind = lanes.some(lane => lane.windKmh != null);
    const pick = hour => pickHour(model, onSelectMinutes, hour);

    return (
        <section className="ss-outside" aria-labelledby={headingId} data-outside-today>
            <div className="ss-outside__head">
                <h3 id={headingId}>Today outside</h3>
                <span>{model.isNow ? `${model.timeLabel}, now` : model.timeLabel}</span>
            </div>

            {/* The picture is decoration for a screen reader: the slider's value text and the row below say the same in words. */}
            {hill && <OutsideHillChart hill={hill} lanes={lanes} hasWind={hasWind} />}

            <DayChartSlider model={model} label="Time of day" valueText={model.spoken} onSelectMinutes={onSelectMinutes} />

            <DayChartFoot legend={hill?.legend ?? []} kind="hill" isNow={model.isNow} onSelectMinutes={onSelectMinutes} />

            {hasWind ? (
                <p className="ss-outside__note">
                    Wind bars: taller and darker is windier.
                    {hasEstimates ? ' Paler bars are estimates, because this venue’s shelter is measured for the wind direction now.' : ''}
                    {model.shadeSource ? '' : ' The buildings around this venue are not mapped yet, so the hill shows the sky only.'}
                </p>
            ) : null}

            {children}

            {shelter ? (
                <div className="ss-outside__block" data-outside-shelter>
                    <h3>How windy this spot gets</h3>
                    <p className="ss-outside__strong">{shelter.headline}</p>
                    <div className="ss-outside__steps" role="img"
                        aria-label={`Wind exposure: ${WIND_FACTOR_STEPS[shelter.step]}, on a scale from sheltered to funnels wind.`}>
                        {WIND_FACTOR_STEPS.map((step, index) => <span key={step} className={index === shelter.step ? 'is-on' : ''} />)}
                    </div>
                    <div className="ss-outside__ends" aria-hidden="true"><span>{WIND_FACTOR_STEPS[0]}</span><span>{WIND_FACTOR_STEPS[WIND_FACTOR_STEPS.length - 1]}</span></div>
                    <p className="ss-outside__text">{shelter.share}{shelter.example ? `: ${shelter.example}.` : '.'}</p>
                    {shelter.tunnel ? <p className="ss-outside__strong">{shelter.tunnel}</p> : null}
                    {shelter.note ? <p className="ss-outside__text">{shelter.note}.</p> : null}
                    <p className="ss-outside__note">{shelter.sourceLabel}</p>
                </div>
            ) : null}

            {model.slots.length > 0 ? (
                <div className="ss-outside__block" data-outside-times>
                    <h3 id={timesId}>Good times to sit outside</h3>
                    <ul className="ss-outside__times" aria-labelledby={timesId}>
                        {model.slots.map(slot => (
                            <li key={slot.hour}>
                                <button type="button" onClick={() => pick(slot.hour)} aria-pressed={slot.hour === selectedHour}
                                    className={slot.good ? 'is-good' : ''}>
                                    <strong>{slot.label}</strong>
                                    <span>{slot.words}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <p className="ss-outside__note">Gold outline: in the sun and not windy. Tap a time to see it above.</p>
                </div>
            ) : null}
        </section>
    );
}
