import React from 'react';
import ClayScene from './ClayScene.jsx';
import { DayChartSlider } from './DayChart.jsx';
import SunWindowsGraph from './SunWindowsGraph.jsx';
import './OutsideToday.css';

/**
 * The day outside on the manager's Sun tab: the clay scene, one sentence, and
 * the shared sun graph with the app's one time slider under it. `sun` is
 * dayGraph.js dayModelSun(). The guest card says the same day in its own order
 * (VenueAnswer.jsx, DaySun.jsx). It can sit beside this one, so this is a plain
 * block, not a second landmark.
 */
export default function OutsideToday({ model, scene, sun = null, sentence, onSelectMinutes }) {
    if (!model || !scene) return null;
    const slider = <DayChartSlider model={model} label="Time of day" valueText={model.spoken} onSelectMinutes={onSelectMinutes} />;

    return (
        <div className="ss-outside" data-outside-today>
            <h3 className="sr-only">Today outside</h3>
            <ClayScene scene={scene} />
            <div className="ss-outside__scene-description">
                <span className="ss-outside__scene-pill" data-scene-pill>{model.isNow ? 'Now' : model.timeLabel}</span>
                {scene.title && <p className="ss-outside__scene-title" data-scene-title>{scene.title.text}</p>}
                <p className="ss-outside__scene-sentence" data-scene-sentence>{sentence}</p>
            </div>
            <div className="ss-outside__graph">
                {sun ? <SunWindowsGraph bare {...sun}>{slider}</SunWindowsGraph> : slider}
            </div>
            <div className="ss-outside__foot">
                <ul className="ss-outside__legend ss-outside__scene-key" data-scene-key>
                    {scene.key.rows.map(row => (
                        <li key={row.key} data-key-row={row.key}>{row.text}</li>
                    ))}
                </ul>
                <button type="button" className="ss-outside__now" onClick={() => onSelectMinutes(null)} disabled={model.isNow}>Back to now</button>
            </div>
            {scene.key.note && <p className="ss-outside__note">{scene.key.note}</p>}
        </div>
    );
}
