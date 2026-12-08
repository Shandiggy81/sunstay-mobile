import React, { useId } from 'react';
import { formatHour } from '../utils/sunForecastState.js';
import ClayScene from './ClayScene.jsx';
import { DayChartSlider } from './DayChart.jsx';
import './OutsideToday.css';

const TRACK_COLOURS = {
    night: '#475569',
    day: '#fbf6ec',
    sun: '#f59e0b',
    part: '#fde68a',
};

function SceneTime({ model, track, onSelectMinutes }) {
    const { start, end } = model.range;
    const tones = new Map(track.map(({ hour, tone }) => [hour, tone]));
    const stops = [];
    const ticks = [];
    const span = end - start;
    for (let hour = start; hour <= end; hour += 1) {
        const index = hour - start;
        const left = span ? Math.max(0, (index - 0.5) / span * 100) : 0;
        const right = span ? Math.min(100, (index + 0.5) / span * 100) : 100;
        stops.push(`${TRACK_COLOURS[tones.get(hour)] ?? TRACK_COLOURS.day} ${left}% ${right}%`);
        if (hour % 3 === 0) ticks.push({ hour, at: span ? index / span : 0.5 });
    }

    return (
        <div className="ss-outside__scene-time" style={{ '--ss-outside-scene-track': `linear-gradient(to right, ${stops.join(', ')})` }}>
            <DayChartSlider model={model} label="Time of day" valueText={model.spoken} onSelectMinutes={onSelectMinutes} />
            <div data-scene-ticks className="ss-outside__scene-ticks" aria-hidden="true">
                {ticks.map(({ hour, at }) => (
                    <span key={hour} style={{ left: `calc(15px + (100% - 30px) * ${at})` }}>{formatHour(hour)}</span>
                ))}
            </div>
        </div>
    );
}

/** The card's headline for the current or selected hour. */
export function OutsideVerdict({ model }) {
    if (!model?.verdict) return null;
    return (
        <h3 className="ss-outside-verdict" data-outside-verdict={model.verdict.state}>
            <span>{model.whenLabel}</span>
            {model.verdict.headline}
        </h3>
    );
}

/** The partner preview can sit beside the guest card, so its copy can omit the redundant landmark. */
export default function OutsideToday({ model, scene, sentence, onSelectMinutes, region = true, children = null }) {
    const headingId = useId();
    if (!model || !scene) return null;
    const Wrapper = region ? 'section' : 'div';

    return (
        <Wrapper className="ss-outside" aria-labelledby={region ? headingId : undefined} data-outside-today>
            <h3 id={headingId} className="sr-only">Today outside</h3>
            <ClayScene scene={scene} />
            <div className="ss-outside__scene-description">
                <span className="ss-outside__scene-pill" data-scene-pill>{model.isNow ? 'Now' : model.timeLabel}</span>
                {scene.title && <p className="ss-outside__scene-title" data-scene-title>{scene.title.text}</p>}
                <p className="ss-outside__scene-sentence" data-scene-sentence>{sentence}</p>
            </div>
            <SceneTime model={model} track={scene.track} onSelectMinutes={onSelectMinutes} />
            <div className="ss-outside__foot">
                <ul className="ss-outside__legend ss-outside__scene-key" data-scene-key>
                    {scene.key.rows.map(row => (
                        <li key={row.key} data-key-row={row.key}>
                            {row.key !== 'daylight' && <i aria-hidden="true" />}{row.text}
                        </li>
                    ))}
                </ul>
                <button type="button" className="ss-outside__now" onClick={() => onSelectMinutes(null)} disabled={model.isNow}>Back to now</button>
            </div>
            {scene.key.note && <p className="ss-outside__note">{scene.key.note}</p>}
            {children}
        </Wrapper>
    );
}
