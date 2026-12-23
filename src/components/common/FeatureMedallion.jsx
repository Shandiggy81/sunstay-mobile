import React from 'react';
import ClayIcon from './ClayIcon.jsx';
import './featureGlow.css';
import './FeatureMedallion.css';

/**
 * A feature's clay art on a round medallion. `on` gives it the map pin's own
 * glow, so something switched on looks the same on the map, in the list and on
 * the card; without it the medallion is plain, for what a venue only lists.
 * Decorative: the words beside it carry the meaning.
 */
export default function FeatureMedallion({ feature, icon, size = 56, on = false }) {
    return (
        <span className="ss-feature" data-feature={feature} data-on={on ? '' : undefined} style={{ '--ss-feature-size': `${size}px` }} aria-hidden="true">
            <ClayIcon name={icon} size={Math.round(size * (feature === 'sun' ? 0.9 : 0.8))} />
        </span>
    );
}
