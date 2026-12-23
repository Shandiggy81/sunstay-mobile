import { WIND_BANDS, windScalePosition } from '../../utils/weatherScales.js';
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

/** The five wind words in the colours the wind map uses, with a marker at `kmh`. */
export function WindScale({ kmh = null }) {
    const at = windScalePosition(kmh);
    return (
        <div className="ss-graph-winds" role="img"
            aria-label={`Wind colours in km/h: ${WIND_BANDS.map((band, i) => `${band.label} from ${band.from}${i === WIND_BANDS.length - 1 ? ' and over' : ''}`).join(', ')}.`}>
            {at != null && <b style={{ left: `${at * 100}%` }} />}
            {WIND_BANDS.map((band, i) => (
                <span key={band.key}><i style={{ background: band.day }} />{band.label}<small>{band.from}{i === WIND_BANDS.length - 1 ? '+' : ''}</small></span>
            ))}
        </div>
    );
}
