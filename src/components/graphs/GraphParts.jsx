import './graphs.css';

/** What a graph's colours mean. Only the ones it uses are listed. */
export function GraphLegend({ items, ...rest }) {
    if (!items?.length) return null;
    return (
        <ul className="ss-graph-legend" aria-label="What the colours mean" {...rest}>
            {items.map(item => <li key={item.key}><i aria-hidden="true" data-swatch={item.key} />{item.label}</li>)}
        </ul>
    );
}

/** Which way the wind is going, as a small compass. The words beside it say the same thing. */
export function WindDial({ towards, className = '' }) {
    return (
        <span className={`ss-graph-dial ${className}`} aria-hidden="true">
            <i>N</i>
            <svg viewBox="0 0 24 24" width="26" height="26" style={{ transform: `rotate(${towards}deg)` }}><path d="M12 2 19 20 12 16 5 20Z" /></svg>
        </span>
    );
}

