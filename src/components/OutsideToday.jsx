import React, { useId, useMemo } from 'react';
import { outsideHill } from '../utils/outsideHill.js';
import {
    DayChartAxis, DayChartFoot, DayChartIcons, DayChartPeak, DayChartPill, DayChartSky, DayChartSlider,
} from './DayChart.jsx';
import './OutsideToday.css';

function OutsideHillChart({ hill }) {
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
 * Today's sun at this venue, with a slider that moves the whole app's time
 * of day (the same one the map, list, and Wind here today use).
 * `children` is the weather row for the chosen hour, so it sits by the chart.
 * `region` false drops the named landmark, for the partner preview's Sun tab:
 * the guest card beside it has its own "Today outside", and two landmarks of
 * one name are hard to tell apart.
 *
 * @param {{ model: ReturnType<typeof import('../utils/outsideToday.js').outsideToday>, onSelectMinutes: (minutes: number|null) => void,
 *   sky?: ReturnType<typeof import('../utils/skyNow.js').skyNow>|null, region?: boolean, children?: React.ReactNode }} props
 */
export default function OutsideToday({ model, onSelectMinutes, sky = null, region = true, children = null }) {
    const headingId = useId();
    const hill = useMemo(() => outsideHill(model, { sky }), [model, sky]);
    if (!model) return null;
    const Wrapper = region ? 'section' : 'div';

    return (
        <Wrapper className="ss-outside" aria-labelledby={region ? headingId : undefined} data-outside-today>
            <div className="ss-outside__head">
                <h3 id={headingId}>Today outside</h3>
                <span>{model.isNow ? `${model.timeLabel}, now` : model.timeLabel}</span>
            </div>

            {/* The picture is decoration for a screen reader: the slider's value text and the row below say the same in words. */}
            {hill && <OutsideHillChart hill={hill} />}

            <DayChartSlider model={model} label="Time of day" valueText={model.spoken} onSelectMinutes={onSelectMinutes} />

            <DayChartFoot legend={hill?.legend ?? []} kind="hill" isNow={model.isNow} onSelectMinutes={onSelectMinutes} />

            {!model.shadeSource ? (
                <p className="ss-outside__note">
                    The buildings around this venue are not mapped yet, so the hill shows the sky only.
                </p>
            ) : null}

            {children}
        </Wrapper>
    );
}
