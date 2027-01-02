import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import ClayIcon from './common/ClayIcon.jsx';
import { WindDial } from './graphs/GraphParts.jsx';
import './WeatherMapKey.css';

const Stamp = ({ view, children }) => <span className="ss-weather-key-stamp" data-kind={view.layer === 'rain' ? 'observed' : 'forecast'}>{children}</span>;

/** One small pill that opens upwards into the full colour key, so the map stays in view. */
function KeyCard({ view, startOpen }) {
    const [open, setOpen] = useState(startOpen);
    const legendId = useId();
    const { scale } = view;
    const head = <>
        <ClayIcon name={view.icon} size={30} className="ss-weather-key-art" />
        {/* The {' '} keeps words apart for the Label in Name check; block layout doesn't draw them. */}
        <span className="ss-weather-key-words">
            <strong className="ss-weather-key-title">{view.title}</strong>
            {view.layer === 'rain' && view.stamp
                ? <>{' '}<Stamp view={view}>{view.stamp}</Stamp></>
                : view.detail && <>{' '}<span className="ss-weather-key-detail">{view.detail}</span></>}
        </span>
    </>;
    // Loading and problem messages have no colours to explain, so there's nothing to open.
    if (!scale) return <div className="ss-weather-key" data-layer={view.layer}><div className="ss-weather-key-head">{head}</div></div>;
    const Chevron = open ? ChevronDown : ChevronUp;
    return (
        <div className="ss-weather-key" data-layer={view.layer} data-open={open}>
            <button type="button" className="ss-weather-key-head" aria-expanded={open} aria-controls={legendId} onClick={() => setOpen(value => !value)}>
                {head}{' '}<span className="sr-only">colour key</span>
                <Chevron size={18} aria-hidden="true" className="ss-weather-key-chevron" />
                <span className="ss-weather-key-strip" aria-hidden="true">{scale.bands.map(band => <i key={band.key} style={{ background: band.paint }} />)}</span>
            </button>
            <div id={legendId} role="region" aria-label={view.layer === 'rain' ? 'Rain radar colour key' : 'Wind map colour key'} className="ss-weather-key-legend" hidden={!open}>
                {view.layer === 'rain' ? <p>{view.detail}</p> : (
                    <div className="ss-weather-key-wind">
                        <p><Stamp view={view}>{view.stamp}</Stamp>{view.from && <>{' '}<span className="ss-weather-key-from">{view.from}</span></>}</p>
                        {view.arrow != null && <WindDial towards={view.arrow} className="ss-weather-key-dial" />}
                    </div>
                )}
                <div className="ss-weather-key-scale" role="img" aria-label={scale.label} style={{ '--bands': scale.bands.length }}>
                    {view.marker != null && <b className="ss-weather-key-marker" style={{ left: `${view.marker * 100}%` }} />}
                    {scale.bands.map((band, i) => (
                        <span key={band.key}>
                            <i style={{ background: band.paint }} />
                            {band.label}
                            {scale.ends && <small>{scale.ends[i]}{i === scale.bands.length - 1 ? '+' : ''}</small>}
                        </span>
                    ))}
                </div>
                {view.note && <p>{view.note}</p>}
                {view.forecast && <p><span className="ss-weather-key-stamp" data-kind="forecast">Forecast</span>{' '}{view.forecast}</p>}
                <a className="ss-weather-key-credit" href="https://www.xweather.com/" target="_blank" rel="noopener">Powered by Vaisala Xweather</a>
            </div>
        </div>
    );
}

/** The key beside Ask Sunny while Rain or Wind is on. Its words come from src/utils/weatherLayerKey.js. */
export default function WeatherMapKey({ view, startOpen = false }) {
    return (
        <>
            <p role="status" className="sr-only">{view && [view.title, view.stamp, view.detail].filter(Boolean).join('. ')}</p>
            {/* A new layer starts closed again, whatever the last one was. */}
            {view && <div className="ss-weather-key-slot"><KeyCard key={view.layer} view={view} startOpen={startOpen} /></div>}
        </>
    );
}
