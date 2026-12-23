import React, { useId, useMemo } from 'react';
import { ArrowUp } from 'lucide-react';
import { useWeather } from '../context/WeatherContext';
import { finiteOrNull } from '../utils/finiteOrNull';
import { estimateNoise } from '../utils/noiseExposure';
import { compassPoint } from '../utils/comfortDisplay.js';
import { describeWindExposure } from '../utils/windExposure.js';
import { windWord } from '../utils/venueConditionChips.js';
import { WIND_FACTOR_STEPS, comfortScale, feelsLikeGap, windFactorView } from '../utils/windComfortView.js';
import OutdoorComfortTiles from './OutdoorComfortTiles.jsx';
import ClayIcon from './common/ClayIcon';
import {
    getWindProfile,
    getWindWarning,
    getVenueWindExposure,
    resolveVenueWindFactor,
    measuredWindOptions,
    calculateApparentTemp,
    getComfortZone,
    generateHourlyForecast,
    readWindSpeed,
} from '../data/windIntelligence';
import './ConditionCards.css';
import './WindComfortPanel.css';

const kmh = ms => (Number.isFinite(ms) ? Math.round(ms * 3.6) : null);

// Shown when there is no usable temperature. The heading stays so the
// section does not appear to lose its content.
const WindComfortUnavailable = () => (
    <section className="ss-wind" aria-label="Wind and comfort">
        <div className="ss-wind__head">
            <ClayIcon name="windsock" size={40} />
            <div>
                <h3 className="ss-wind__title">Wind &amp; comfort</h3>
                <p className="ss-wind__verdict">Forecast data is unavailable for this venue right now.</p>
            </div>
        </div>
    </section>
);

/** A wind direction arrow that points the way the wind is blowing. */
const WindArrow = ({ direction }) => (
    <ArrowUp size={13} aria-hidden="true" className="mr-1 inline-block align-[-2px]" style={{ transform: `rotate(${direction + 180}deg)` }} />
);

/**
 * Wind and feels-like comfort at one venue. `microclimate` is the venue's
 * microclimate row: while it is fresh, its modeled shelter factor replaces
 * the venue-type estimate. The list row and
 * the card header use the same row (measuredWindOptions), so all three agree.
 *
 * `day` and `dayRows` let the noise estimate follow the card's selected hour.
 * The current-wind summary is only needed on cards without WindToday.
 */
const WindComfortPanel = ({ venue, microclimate = null, windSectionShown = false, day = null, dayRows = null }) => {
    const { weather, unavailable } = useWeather();
    const titleId = useId();
    const showNoise = Boolean(venue?.windProfile || venue?.noiseProfile);

    const data = useMemo(() => {
        if (!weather || !venue || unavailable) return null;
        // The weather payload is assembled from several providers: treat every
        // reading as optional so nothing reaches the panel as "NaN°".
        const temp = finiteOrNull(weather.main?.temp);
        if (temp === null) return null;
        const windSpeed = readWindSpeed(weather.wind?.speed);
        const humidity = finiteOrNull(weather.main?.humidity);
        const direction = finiteOrNull(weather.windDirection ?? weather.wind?.deg);
        const gusts = readWindSpeed(weather.windGusts);
        const gustMs = gusts === null ? null : gusts / 3.6;
        const measured = measuredWindOptions(microclimate, direction);

        const typeProfile = getWindProfile(venue);
        const factor = resolveVenueWindFactor(venue, { direction, ...measured });
        const exposure = getVenueWindExposure(windSpeed, venue, direction, gustMs, measured);
        const warning = getWindWarning(windSpeed, venue, direction, gustMs, measured);
        const apparent = calculateApparentTemp(temp, windSpeed, humidity, typeProfile.shelterFactor, direction, gustMs, venue, measured);
        const noiseNow = showNoise ? generateHourlyForecast(temp, windSpeed, humidity, venue, direction, gustMs,
            { hourly: weather.hourly ?? {}, utcOffsetSeconds: weather.utcOffsetSeconds, ...measured })[0] : null;
        return {
            temp: Math.round(temp),
            humidity: humidity === null ? null : Math.round(humidity),
            feelsLike: apparent === null ? null : Math.round(apparent),
            comfort: getComfortZone(apparent),
            openAirKmh: kmh(windSpeed),
            hereKmh: kmh(exposure.effectiveWindMs),
            gustKmh: exposure.effectiveGustMs > 0 ? kmh(exposure.effectiveGustMs) : null,
            direction: exposure.direction,
            exposure, warning, noiseNow,
            factor: windFactorView({
                ...factor, note: factor.note ?? typeProfile.venueNote,
                illustrative: Boolean(venue.comfortProfilesIllustrative),
            }),
        };
    }, [weather, unavailable, venue, microclimate, showNoise]);

    if (!data) return <WindComfortUnavailable />;

    // The noise tile follows the hour picked on the card's graphs.
    const chosenRow = day && !day.isNow ? (dayRows ?? []).find(row => row.hour === day.selectedHour) ?? null : null;
    const activeRow = chosenRow ?? data.noiseNow;
    const scale = comfortScale(data.feelsLike);
    const from = compassPoint(data.direction);
    const gap = feelsLikeGap(data.temp, data.feelsLike);

    return (
        <section className="ss-wind" aria-labelledby={titleId}>
            <h3 id={titleId} className="ss-wind__title">Wind &amp; comfort</h3>

            <div className="ss-condition" data-condition-card="feels">
                <div className="ss-condition__head">
                    <ClayIcon name={data.feelsLike !== null && data.feelsLike < 12 ? 'cold-face' : 'thermometer'} size={52} />
                    <div>
                        <p className="ss-condition__label">Feels like now</p>
                        <p className="ss-condition__value"><strong>{data.feelsLike === null ? '–' : `${data.feelsLike}°C`}</strong>{' '}<span>{data.comfort.label}</span></p>
                        <p className="ss-condition__source">Air {data.temp}°C{data.humidity === null ? '' : ` · ${data.humidity}% humidity`}</p>
                    </div>
                </div>
                <div>
                    <div
                        className="ss-wind__scale"
                        role="img"
                        aria-label={data.feelsLike === null ? 'Comfort scale unavailable' : `Comfort scale from cold to hot. Feels like ${data.feelsLike}°C: ${data.comfort.label.toLowerCase()}.`}
                    >
                        {scale.segments.map(segment => (
                            <span key={segment.level} data-level={segment.level} style={{ left: `${segment.start}%`, width: `${segment.end - segment.start}%` }} />
                        ))}
                        {scale.position === null ? null : <i style={{ left: `${scale.position}%` }} />}
                    </div>
                    <div className="ss-wind__scale-ends" aria-hidden="true"><span>Cold</span><span>Comfortable</span><span>Hot</span></div>
                </div>
                <p className="ss-condition__note">{data.comfort.advice}{gap ? `. ${gap}.` : '.'}</p>
            </div>

            {!windSectionShown && (
                <div className="ss-condition" data-condition-card="wind">
                    <div className="ss-condition__head">
                        <ClayIcon name={data.warning.level === 'green' ? 'wind-sheltered' : 'windsock'} size={52} />
                        <div>
                            <p className="ss-condition__label">Wind here now</p>
                            <p className="ss-condition__value">{data.hereKmh === null ? <span>Wind forecast unavailable</span>
                                : <><strong>{data.hereKmh}</strong>{' '}<small>km/h</small>{' '}<span>{windWord(data.hereKmh)}</span></>}</p>
                            <p className="ss-condition__source">
                                {from ? <><WindArrow direction={data.direction} />From {from}</> : 'Direction unknown'}
                                {data.gustKmh !== null ? <> · gusts {data.gustKmh} km/h</> : null}
                            </p>
                        </div>
                    </div>
                    {data.hereKmh === null ? null : <p className="ss-condition__note">{data.warning.advice}</p>}
                </div>
            )}

            {data.factor && !windSectionShown ? (
                <div className="ss-wind__block">
                    <p className="ss-wind__label">How windy this spot gets</p>
                    <p className="ss-wind__factor">{data.factor.headline}</p>
                    <div
                        className="ss-wind__steps"
                        role="img"
                        aria-label={`Wind exposure: ${WIND_FACTOR_STEPS[data.factor.step]}, on a scale from sheltered to funnels wind.`}
                    >
                        {WIND_FACTOR_STEPS.map((step, index) => <span key={step} className={index === data.factor.step ? 'is-on' : undefined} />)}
                    </div>
                    <div className="ss-wind__scale-ends" aria-hidden="true"><span>Sheltered</span><span>Funnels wind</span></div>
                    <p className="ss-wind__text">
                        {data.factor.share}
                        {data.openAirKmh !== null && data.hereKmh !== null ? `: ${data.openAirKmh} km/h in the open is about ${data.hereKmh} km/h here.` : '.'}
                    </p>
                    {data.exposure.tunnel ? <p className="ss-wind__tunnel">{describeWindExposure(data.exposure, 'now')}</p> : null}
                    {data.factor.note ? <p className="ss-wind__text">{data.factor.note}.</p> : null}
                    <p className="ss-wind__source">{data.factor.sourceLabel}</p>
                </div>
            ) : null}

            {showNoise ? (
                <OutdoorComfortTiles wind={null} noise={estimateNoise(venue, activeRow?.time)} hourLabel={chosenRow ? day.timeLabel : activeRow?.label} venue={venue} />
            ) : null}
        </section>
    );
};

export default WindComfortPanel;
