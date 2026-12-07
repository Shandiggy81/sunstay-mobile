import React from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import { DAY_CHART_BASELINE, DAY_CHART_WIDTH } from '../utils/dayChart.js';
import './OutsideToday.css';

/*
 * The pieces the day graphs share, so the sun hill (OutsideToday.jsx) and the
 * wind graph (WindDayChart.jsx) look and behave alike: the clay icons above,
 * the navy pill, the sky with its nights and dashed marker, the clay icon on
 * the crest, the time labels, the slider and the legend. `kind` names their
 * data attributes: data-hill-pill, data-wind-pill and so on.
 */

/** Where an x on the chart's axis sits across the chart, as a CSS left. */
export const chartLeft = x => `${x / DAY_CHART_WIDTH * 100}%`;

/** Clay weather icons on every third hour, above the chart. */
export function DayChartIcons({ icons, kind }) {
    return (
        <div className="ss-outside__icons">
            {icons.map(({ hour, x, icon }) => (
                <span key={hour} {...{ [`data-${kind}-icon`]: icon }} style={{ left: chartLeft(x) }}>
                    <ClayIcon name={icon} size={24} />
                </span>
            ))}
        </div>
    );
}

/** The navy pill over the marker. */
export function DayChartPill({ marker, kind }) {
    return (
        <div className="ss-outside__pill-row">
            <span className="ss-outside__pill" {...{ [`data-${kind}-pill`]: true }} style={{ '--ss-outside-pill-at': `${marker.labelX / DAY_CHART_WIDTH * 100}cqw` }}>
                {marker.label}
            </span>
        </div>
    );
}

/**
 * The chart's band: a soft sky, dark nights, what the graph draws
 * (`children`) and the dashed marker on the chosen hour. `defs` holds the
 * graph's own gradients and clips; other props go on the svg.
 */
export function DayChartSky({ id, nights, marker, defs = null, children = null, ...svgProps }) {
    return (
        <svg viewBox={`0 0 ${DAY_CHART_WIDTH} ${DAY_CHART_BASELINE}`} width="100%" {...svgProps}>
            <defs>
                <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--color-sky-100)" />
                    <stop offset="0.65" stopColor="var(--color-surface)" />
                    <stop offset="1" stopColor="var(--color-amber-50)" />
                </linearGradient>
                <clipPath id={`${id}-band`}>
                    <rect width={DAY_CHART_WIDTH} height={DAY_CHART_BASELINE} rx="16" />
                </clipPath>
                {defs}
            </defs>
            <rect width={DAY_CHART_WIDTH} height={DAY_CHART_BASELINE} rx="16" fill={`url(#${id}-sky)`} />
            <g clipPath={`url(#${id}-band)`}>
                {nights.map(({ x0, x1 }) => (
                    <rect key={x0} x={x0} width={x1 - x0} height={DAY_CHART_BASELINE} fill="#334155" opacity="0.9" />
                ))}
                {children}
                <line x1={marker.x} x2={marker.x} y1="4" y2={DAY_CHART_BASELINE} stroke="var(--color-ink)" strokeWidth="1.5" strokeDasharray="4 4" />
                <circle cx={marker.x} cy={DAY_CHART_BASELINE - 4} r="3" fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth="1.5" />
            </g>
        </svg>
    );
}

/** The big clay icon on the curve's crest: the sun at its sunniest, the windsock at its windiest. */
export function DayChartPeak({ peak }) {
    return (
        <span className="ss-outside__peak" style={{ left: chartLeft(peak.x), top: `${peak.y / DAY_CHART_BASELINE * 100}%` }}>
            <ClayIcon name={peak.icon} size={36} />
        </span>
    );
}

/** Time labels on every third hour. */
export function DayChartAxis({ ticks }) {
    return (
        <div className="ss-outside__axis">
            {ticks.map(({ hour, x, label }) => <span key={hour} style={{ left: chartLeft(x) }}>{label}</span>)}
        </div>
    );
}

/** Picks an hour on the app's one time of day; the current hour is no pick at all. */
export const pickHour = (model, onSelectMinutes, hour) => onSelectMinutes(hour === model.nowHour ? null : hour * 60);

/**
 * The slider under a day graph. It moves the app's one time of day (the one
 * the map and list read), so every day graph on the card follows it.
 */
export function DayChartSlider({ model, label, valueText, onSelectMinutes }) {
    return (
        <input
            type="range"
            className="ss-outside__slider"
            min={model.range.start}
            max={model.range.end}
            step={1}
            value={model.selectedHour}
            onChange={event => pickHour(model, onSelectMinutes, Number(event.target.value))}
            aria-label={label}
            aria-valuetext={valueText}
        />
    );
}

/** The legend under a day graph, and the way back to now. */
export function DayChartFoot({ legend, kind, isNow, onSelectMinutes }) {
    return (
        <div className="ss-outside__foot">
            <ul className="ss-outside__legend">
                {legend.map(({ key, label }) => (
                    <li key={key}><i {...{ [`data-${kind}-legend`]: key }} />{label}</li>
                ))}
            </ul>
            <button type="button" className="ss-outside__now" onClick={() => onSelectMinutes(null)} disabled={isNow}>Back to now</button>
        </div>
    );
}
