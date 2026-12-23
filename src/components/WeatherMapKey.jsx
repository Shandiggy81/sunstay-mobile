import ClayIcon from './common/ClayIcon.jsx';
import './WeatherMapKey.css';

/** Which way the wind is going, as a small compass. The words beside it say the same thing. */
function WindDial({ arrow }) {
    return (
        <span className="ss-weather-key-dial" aria-hidden="true">
            <i>N</i>
            <svg viewBox="0 0 24 24" width="26" height="26" style={{ transform: `rotate(${arrow}deg)` }}><path d="M12 2 19 20 12 16 5 20Z" /></svg>
        </span>
    );
}

/** The key beside Ask Sunny while Rain or Wind is on. Its words come from src/utils/weatherLayerKey.js. */
export default function WeatherMapKey({ view }) {
    return (
        <div role="status" className={`ss-weather-key-slot${view?.scale ? ' ss-weather-key-slot--full' : ''}`}>
            {view && (
                <div className="ss-weather-key" data-layer={view.layer}>
                    <div className="ss-weather-key-head">
                        <ClayIcon name={view.icon} size={40} className="ss-weather-key-art" />
                        <div className="ss-weather-key-words">
                            <strong className="ss-weather-key-title">{view.title}</strong>
                            {view.stamp && <>{' '}<span className="ss-weather-key-stamp" data-kind={view.layer === 'rain' ? 'observed' : 'forecast'}>{view.stamp}</span></>}
                            {view.detail && <>{' '}<span className="ss-weather-key-detail">{view.detail}</span></>}
                            {view.from && <>{' '}<span className="ss-weather-key-from">{view.from}</span></>}
                        </div>
                        {view.arrow != null && <WindDial arrow={view.arrow} />}
                    </div>
                    {view.scale && (
                        <div className="ss-weather-key-scale" role="img" aria-label={view.scale.label} style={{ '--bands': view.scale.bands.length }}>
                            {view.marker != null && <b className="ss-weather-key-marker" style={{ left: `${view.marker * 100}%` }} />}
                            {view.scale.bands.map((band, i) => (
                                <span key={band.key}>
                                    <i style={{ background: band.paint }} />
                                    {band.label}
                                    {view.scale.ends && <small>{view.scale.ends[i]}{i === view.scale.bands.length - 1 ? '+' : ''}</small>}
                                </span>
                            ))}
                        </div>
                    )}
                    {view.note && <p className="ss-weather-key-note">{view.note}</p>}
                    {view.forecast && <p className="ss-weather-key-note"><span className="ss-weather-key-stamp" data-kind="forecast">Forecast</span>{' '}{view.forecast}</p>}
                </div>
            )}
        </div>
    );
}
