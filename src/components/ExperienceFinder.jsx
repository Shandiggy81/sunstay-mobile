import React from 'react';
import ClayIcon from './common/ClayIcon.jsx';
import { DISCOVERY_EXPERIENCES } from '../utils/discoveryExperience.js';

export default function ExperienceFinder({ selected, onSelect, onClear, canClear }) {
    return <section className="ss-experience-finder ss-home-moments" aria-label="Find your kind of day">
        <div className="ss-experience-options" role="group" aria-label="Find an experience">
            {DISCOVERY_EXPERIENCES.map(item => <button key={item.id} type="button" className="ss-chip ss-chip--selectable" aria-pressed={selected === item.id}
                onClick={() => onSelect(item.id)}>
                <ClayIcon name={item.icon} size={26} />
                <span>{item.label}<span className="sr-only"> {item.detail}</span></span>
            </button>)}
        </div>
        {canClear && <button type="button" className="ss-chip ss-chip--selectable" onClick={onClear}>Clear experience</button>}
    </section>;
}
