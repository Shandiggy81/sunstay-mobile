import React, { useId } from 'react';
import { DAY_CHART_PEAK } from '../utils/dayChart.js';
import { DayChartAxis, DayChartIcons, DayChartPeak, DayChartPill, DayChartSky, chartLeft } from './DayChart.jsx';

// Slate is wind, as on the hill's wind bars; gold stays for the sun. By day the
// colour deepens with the speed; over the dark nights the curve turns light.
const TONES = Object.freeze({
    day: { gust: '#cbd5e1', gustOpacity: 0.6, line: '#64748b' },
    night: { wind: '#cbd5e1', gust: '#64748b', gustOpacity: 0.8, line: '#e2e8f0' },
});

/**
 * The Wind & comfort panel's day graph, in the frame the sun hill uses
 * (DayChart.jsx): the wind at the venue as a slate curve, the gusts as a pale
 * band under a dashed line, the clay windsock on the windiest hour, and where
 * the wind comes from under the time labels. A picture only: the panel's
 * slider and the line under it say the same in words.
 *
 * @param {{ chart: NonNullable<ReturnType<typeof import('../utils/windDay.js').windDayChart>> }} props
 */
export default function WindDayChart({ chart }) {
    const id = `wind-day-${useId().replace(/:/g, '')}`;
    const { marker, baseline } = chart;
    const spans = list => list.map(({ x0, x1 }) => <rect key={x0} x={x0} width={x1 - x0} height={baseline} />);

    // `mark` tags the first copy for tests; the faded copy repeats it paler.
    const shapes = mark => (
        <>
            <g clipPath={`url(#${id}-day)`}>
                {chart.gustArea && <path d={chart.gustArea} fill={TONES.day.gust} fillOpacity={TONES.day.gustOpacity} />}
                <path data-wind={mark ? '' : undefined} d={chart.area} fill={`url(#${id}-wind)`} />
                {chart.gustLine && (
                    <path data-wind-gusts={mark ? '' : undefined} d={chart.gustLine} fill="none" stroke={TONES.day.line}
                        strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
                )}
            </g>
            {chart.nights.length > 0 && (
                <g clipPath={`url(#${id}-night)`}>
                    {chart.gustArea && <path d={chart.gustArea} fill={TONES.night.gust} fillOpacity={TONES.night.gustOpacity} />}
                    <path d={chart.area} fill={TONES.night.wind} />
                    {chart.gustLine && (
                        <path d={chart.gustLine} fill="none" stroke={TONES.night.line} strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
                    )}
                </g>
            )}
        </>
    );

    return (
        <div className="ss-outside__chart" aria-hidden="true">
            <DayChartIcons icons={chart.icons} kind="wind" />
            <DayChartPill marker={marker} kind="wind" />
            <div className="ss-outside__hill">
                <DayChartSky id={id} nights={chart.nights} marker={marker} data-wind-day defs={<>
                    {/* The colour follows the speed, not the curve's own height: taller is darker. */}
                    <linearGradient id={`${id}-wind`} gradientUnits="userSpaceOnUse" x1="0" y1={baseline} x2="0" y2={baseline - DAY_CHART_PEAK}>
                        <stop offset="0" stopColor="#94a3b8" />
                        <stop offset="1" stopColor="#1e293b" />
                    </linearGradient>
                    <clipPath id={`${id}-day`}>{spans(chart.days)}</clipPath>
                    {chart.nights.length > 0 && <clipPath id={`${id}-night`}>{spans(chart.nights)}</clipPath>}
                    {chart.faded.length > 0 && <>
                        <clipPath id={`${id}-solid`}>{spans(chart.solid)}</clipPath>
                        <clipPath id={`${id}-faded`}>{spans(chart.faded)}</clipPath>
                    </>}
                </>}>
                    {chart.faded.length > 0 ? <>
                        <g clipPath={`url(#${id}-solid)`}>{shapes(true)}</g>
                        <g data-wind-faded clipPath={`url(#${id}-faded)`} opacity="0.45">{shapes(false)}</g>
                    </> : shapes(true)}
                </DayChartSky>
                <DayChartPeak peak={chart.peak} />
            </div>
            <DayChartAxis ticks={chart.ticks} />
            <div className="ss-outside__axis ss-outside__dirs" data-wind-dirs>
                {chart.directions.map(({ hour, x, from, towards }) => (
                    <span key={hour} style={{ left: chartLeft(x) }}>
                        {/* Points the way the wind blows; the letters say where it comes from. */}
                        <svg viewBox="0 0 10 10" width="10" height="10" style={{ transform: `rotate(${towards}deg)` }}>
                            <path d="M5 0.5 L9 9.5 L5 7.2 L1 9.5 Z" fill="currentColor" />
                        </svg>
                        {from}
                    </span>
                ))}
            </div>
        </div>
    );
}
