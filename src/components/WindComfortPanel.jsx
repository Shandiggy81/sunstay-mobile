import React, { useId, useMemo } from 'react';
import { ArrowUp } from 'lucide-react';
import { useWeather } from '../context/WeatherContext';
import { finiteOrNull } from '../utils/finiteOrNull';
import { estimateNoise } from '../utils/noiseExposure';
import { compassPoint } from '../utils/comfortDisplay.js';
import { describeWindExposure } from '../utils/windExposure.js';
import { windWord } from '../utils/venueConditionChips.js';
import { WIND_FACTOR_STEPS, comfortScale, feelsLikeGap, windFactorView } from '../utils/windComfortView.js';
import { windDayChart } from '../utils/windDay.js';
import OutdoorComfortTiles from './OutdoorComfortTiles.jsx';
import { DayChartFoot, DayChartSlider } from './DayChart.jsx';
import WindDayChart from './WindDayChart.jsx';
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
    getWindTrend,
    getOptimalBookingTime,
    readWindSpeed,
} from '../data/windIntelligence';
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
    <ArrowUp size={13} aria-hidden="true" className="shrink-0" style={{ transform: `rotate(${direction + 180}deg)` }} />
);

/**
 * Wind and feels-like comfort at one venue. `microclimate` is the venue's
 * microclimate row: while it is fresh, its modeled shelter factor replaces
 * the venue-type estimate. The list row and
 * the card header use the same row (measuredWindOptions), so all three agree.
 *
 * `day` is the card's day model (outsideToday.js) and `dayRows` its wind rows
 * for the day (venueDayWind): the wind graph draws on the sun hill's axis and
 * its slider moves the same time of day (`onSelectMinutes`), so the two agree.
 */
const WindComfortPanel = ({ venue, microclimate = null, showFactor = true, day = null, dayRows = null, onSelectMinutes = null }) => {
    const { weather, unavailable } = useWeather();
    const titleId = useId();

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
        const hourly = generateHourlyForecast(temp, windSpeed, humidity, venue, direction, gustMs,
            { hourly: weather.hourly ?? {}, utcOffsetSeconds: weather.utcOffsetSeconds, ...measured });
        const rows = Array.isArray(hourly) ? hourly : [];
        return {
            temp: Math.round(temp),
            humidity: humidity === null ? null : Math.round(humidity),
            feelsLike: apparent === null ? null : Math.round(apparent),
            comfort: getComfortZone(apparent),
            openAirKmh: kmh(windSpeed),
            hereKmh: kmh(exposure.effectiveWindMs),
            gustKmh: exposure.effectiveGustMs > 0 ? kmh(exposure.effectiveGustMs) : null,
            direction: exposure.direction,
            exposure, warning, rows,
            factor: windFactorView({
                ...factor, note: factor.note ?? typeProfile.venueNote,
                illustrative: Boolean(venue.comfortProfilesIllustrative),
            }),
            trend: getWindTrend(rows),
            best: getOptimalBookingTime(rows),
        };
    }, [weather, unavailable, venue, microclimate]);

    // The current hour on the graph is the reading above it, so the two never disagree.
    const chart = useMemo(() => (data ? windDayChart(day, {
        rows: dayRows ?? [],
        now: { kmh: data.hereKmh, gustKmh: data.gustKmh, direction: data.direction, feelsLike: data.feelsLike },
    }) : null), [data, day, dayRows]);

    if (!data) return <WindComfortUnavailable />;

    // The noise tile follows the hour picked on the card's graphs.
    const chosenRow = day && !day.isNow ? (dayRows ?? []).find(row => row.hour === day.selectedHour) ?? null : null;
    const activeRow = chosenRow ?? data.rows[0] ?? null;
    const scale = comfortScale(data.feelsLike);
    const from = compassPoint(data.direction);
    const gap = feelsLikeGap(data.temp, data.feelsLike);
    const showNoise = Boolean(venue?.windProfile || venue?.noiseProfile);

    return (
        <section className="ss-wind" aria-labelledby={titleId}>
            <div className="ss-wind__head">
                <ClayIcon name={data.warning.level === 'green' ? 'wind-sheltered' : 'windsock'} size={40} />
                <div className="min-w-0">
                    <h3 id={titleId} className="ss-wind__title">Wind &amp; comfort</h3>
                    {/* The same wind word as the list row, the card's headline and its score. */}
                    <p className="ss-wind__verdict">{data.hereKmh === null
                        ? <strong>Wind forecast unavailable here now.</strong>
                        : <><strong>{windWord(data.hereKmh)} here now.</strong> {data.warning.advice}</>}</p>
                </div>
            </div>

            <dl className="ss-wind__stats">
                <div>
                    <dt>Feels like</dt>
                    <dd className="ss-wind__value">{data.feelsLike === null ? '–' : `${data.feelsLike}°`}</dd>
                    <dd className="ss-wind__stat-note">Air {data.temp}°{data.humidity === null ? '' : ` · ${data.humidity}% humidity`}</dd>
                </div>
                <div>
                    <dt>Wind here</dt>
                    <dd className="ss-wind__value">{data.hereKmh === null ? <span>Unavailable</span> : <>{data.hereKmh}<span> km/h</span></>}</dd>
                    <dd className="ss-wind__stat-note">
                        {from ? <><WindArrow direction={data.direction} />From {from}</> : 'Direction unknown'}
                        {data.gustKmh !== null ? <span>· gusts {data.gustKmh}</span> : null}
                    </dd>
                </div>
            </dl>

            <div>
                <div
                    className="ss-wind__scale"
                    role="img"
                    aria-label={data.feelsLike === null ? 'Comfort scale unavailable' : `Comfort scale from cold to hot. Feels like ${data.feelsLike}°: ${data.comfort.label.toLowerCase()}.`}
                >
                    {scale.segments.map(segment => (
                        <span key={segment.level} data-level={segment.level} style={{ left: `${segment.start}%`, width: `${segment.end - segment.start}%` }} />
                    ))}
                    {scale.position === null ? null : <i style={{ left: `${scale.position}%` }} />}
                </div>
                <div className="ss-wind__scale-ends" aria-hidden="true"><span>Cold</span><span>Comfortable</span><span>Hot</span></div>
                <p className="ss-wind__text"><strong>{data.comfort.label}.</strong> {data.comfort.advice}{gap ? `. ${gap}.` : '.'}</p>
            </div>

            {data.factor && showFactor ? (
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

            <div className="ss-wind__block" data-wind-day-block>
                <div className="ss-wind__hours-head">
                    <p className="ss-wind__label">Today’s wind</p>
                    {chart ? <span className="ss-wind__when">{day.isNow ? `${day.timeLabel}, now` : day.timeLabel}</span> : null}
                </div>
                {chart ? (
                    <>
                        {/* The picture is decoration for a screen reader: the slider's value text and the line below say it in words. */}
                        <WindDayChart chart={chart} />
                        {onSelectMinutes ? <>
                            <DayChartSlider model={day} label="Wind hour" valueText={chart.readout.sentence} onSelectMinutes={onSelectMinutes} />
                            <DayChartFoot legend={chart.legend} kind="wind" isNow={day.isNow} onSelectMinutes={onSelectMinutes} />
                        </> : null}
                        <p className="ss-wind__text" data-wind-readout><strong>{chart.readout.when}:</strong> {chart.readout.words}</p>
                        <p className="ss-wind__source">
                            Taller and darker is windier. The dashed line is the gusts, and the letters say where the wind comes from.
                            {data.trend?.label ? ` ${data.trend.label}.` : ''}
                            {chart.estimates.pattern ? ' Faded hours follow the usual daily pattern because the forecast does not reach them.' : ''}
                            {chart.estimates.shelter ? ' Paler hours use estimated shelter for a different wind direction.' : ''}
                        </p>
                    </>
                ) : (
                    <p className="ss-wind__text">Hourly forecast data unavailable.</p>
                )}
            </div>

            {data.best ? (
                <div className="ss-wind__block ss-wind__best">
                    <ClayIcon name="clock" size={40} />
                    <div className="min-w-0">
                        <p className="ss-wind__label">Best for wind and temperature</p>
                        <p className="ss-wind__factor">{data.best.startLabel ?? '–'} – {data.best.endLabel ?? '–'}</p>
                        <p className="ss-wind__text">{data.best.reason ?? 'Best conditions in the forecast window'}.</p>
                    </div>
                </div>
            ) : null}
        </section>
    );
};

export default WindComfortPanel;
