/** The small key beside Ask Sunny while Rain or Wind is on. Its words come from src/utils/weatherLayerKey.js. */
export default function WeatherMapKey({ view }) {
    return (
        <div role="status" className="ss-weather-key-slot">
            {view && (
                <div className="ss-weather-key">
                    {view.scale && <div className="ss-weather-key-scale" role="img" aria-label="Colours run from light to heavy rain"><span>Light</span><i /><span>Heavy</span></div>}
                    {view.title && (
                        <strong className="ss-weather-key-title">
                            {view.arrow != null && <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={{ transform: `rotate(${view.arrow}deg)` }}><path d="M12 21V4M5 11l7-7 7 7" /></svg>}
                            <span>{view.title}</span>
                        </strong>
                    )}
                    {view.detail && <span className="ss-weather-key-detail">{view.detail}</span>}
                </div>
            )}
        </div>
    );
}
