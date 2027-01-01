import { DEFAULT_TIME_ZONE, venueLocalDate } from './balconySunEngine.js';
import { isCafeVenue } from './cafeCardTiles.js';
import { forecastKindIconName } from './clayIcons.js';
import { clayScene, sceneInputs } from './clayScene.js';
import { dayModelSun } from './dayGraph.js';
import { resolveSunFraction } from './microclimate.js';
import { outdoorSunSummary } from './outdoorSunSummary.js';
import { cardSunSentence, outsideToday, shadeByHour, venueDayWind } from './outsideToday.js';
import { skyNow } from './skyNow.js';
import { outdoorSunDay, sunMomentsFromDay } from './sunMoments.js';
import { roundedSunDay } from './sunWindowsCard.js';
import { venueCardSunSection } from './venueCardSunFlow.js';
import { windChip } from './venueConditionChips.js';
import { sunCondition } from './sunCondition.js';
import { outsideAnswer } from './venueAnswer.js';
import { isNightAt, sunSentence, venueFeelsLike, venueSunForecast } from './venueSun.js';
import { windTodayInputs } from './windToday.js';

const finite = value => {
    if (value == null || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

/**
 * The partner preview's Sun tab day: the venue card's "Today outside" hill for
 * this venue, built the way VenueCard.jsx builds it (forecast, the buildings'
 * shade from the stored horizon, the wind rows and now), so the partner sees
 * the same day guests see. Keep the two in step when either changes.
 *
 * Weather that is demo, unavailable or failed is not drawn as a forecast: the
 * model is then null and the tab says the forecast is unavailable.
 *
 * @param {object} input
 * @param {object} input.venue
 * @param {object|null} [input.weather] WeatherContext's weather
 * @param {boolean} [input.weatherUnavailable] WeatherContext's unavailable flag or an error
 * @param {object|null} [input.microclimate] freshMicroclimateEntry() for the venue
 * @param {number[]|null} [input.horizon] useVenueSunProfile()'s horizon
 * @param {Date} [input.now]
 * @param {number|null} [input.selectedMinutes] the app's time of day (todMinutes)
 * @returns {null | { model: object|null, sky: object|null, summary: object|null, forecast: object, wind: ReturnType<typeof windTodayInputs>,
 *   scene: ReturnType<typeof clayScene>, sentence: string|null }}
 *   and what the Today board and the Sun tab read besides: `answer` (outsideAnswer(), the guest card's headline and slider), `feelsLike`,
 *   `rainChance`, `daily`, `timeZone`, `night` now, and `live`, false when there is no real weather;
 *   null without coordinates or a usable time zone; `wind` is the wind section's inputs (windTodayInputs), null without live weather;
 *   `scene` is the clay scene and `sentence` the line under it (cardSunSentence), both null without a model
 */
export function partnerDayModel({ venue, weather = null, weatherUnavailable = false, microclimate = null, horizon = null, now = new Date(), selectedMinutes = null } = {}) {
    const lat = finite(venue?.lat);
    const lng = finite(venue?.lng);
    if (lat == null || lng == null) return null;
    const timeZone = venue.timeZone ?? venue.timezone ?? DEFAULT_TIME_ZONE;
    let dayKey;
    try { dayKey = venueLocalDate(now, timeZone); } catch { return null; }

    const liveWeather = weatherUnavailable || !weather || weather.unavailable || weather.source === 'demo' ? null : weather;
    const forecast = venueSunForecast({
        venue: { lat, lng, timeZone, obstacle_height: venue.obstacle_height, obstacle_distance: venue.obstacle_distance },
        weather: liveWeather,
        now,
    });
    const sky = skyNow(forecast);
    const cafe = isCafeVenue(venue);
    const day = horizon ? outdoorSunDay({ lat, lng, horizon, date: dayKey, timeZone }) : null;
    const daily = day && cafe ? roundedSunDay(day) : day;
    const moments = daily ? sunMomentsFromDay({ daily, forecast, timeZone }) : null;
    const section = venueCardSunSection({ showStay: false, outdoorDay: daily, outdoorMoments: moments, cafe });
    const summary = section === 'moments' || section === 'cafe'
        ? outdoorSunSummary({ daily, forecast, now, timeZone })
        : null;

    const feelsLike = venueFeelsLike(venue, liveWeather, microclimate);
    const dayWind = venueDayWind({ weather: liveWeather, venue, microclimate, dayKey, timeZone });
    const windNow = liveWeather ? windChip(venue, liveWeather, microclimate) : null;
    const model = dayWind ? outsideToday({
        forecast,
        shade: shadeByHour({ windows: daily?.windows ?? null, curve: microclimate?.sun_hour_fraction ?? null, timeZone }),
        windRows: dayWind.rows,
        live: {
            sunKind: (summary ?? forecast.now)?.kind ?? null,
            rain: sky?.rain ?? null,
            sunFraction: resolveSunFraction(microclimate, null),
            windKmh: windNow?.kmh ?? null,
            feelsLike,
            windFrom: dayWind.direction,
            windSource: dayWind.factor?.source ?? null,
        },
        selectedMinutes,
    }) : null;
    // The same inputs the guest card hands its wind section.
    const wind = windTodayInputs({ dayWind, windNow, feelsLike, venue });
    // The guest card's clay scene and the sentence under it, built the same way.
    const scene = model ? clayScene(model, sceneInputs({ venue, lat, lng, daily, forecast, dayKey, timeZone })) : null;
    const sun = dayModelSun(model, { dayKey, timeZone, windows: daily?.windows ?? null, forecast, now });
    const sentence = model ? cardSunSentence(model, summary?.sentence ?? sunSentence(forecast), scene?.title) : null;
    const windows = daily?.windows ?? null;
    const answer = model ? outsideAnswer(model, sunCondition(model, { windows, timeZone }), { windows, timeZone }) : null;
    return { model, sky, summary, forecast, wind, scene, sun, sentence, answer, feelsLike, rainChance: finite(liveWeather?.precipProbability),
        daily, timeZone, night: isNightAt(forecast, null), live: Boolean(liveWeather) };
}

/**
 * The outdoor space's sun for the Today board, in the guest card's sun words
 * ("Beer garden", "Sun until 4:10pm"). Null when the venue has no outdoor
 * space of its own, or no modelled sun day: the board then says the chance of rain.
 *
 * @param {{ space: ReturnType<import('./partnerVenueControls.js').partnerOutdoorSpace>, summary: object|null }} input
 * @returns {null | { icon: string, label: string, value: string }}
 */
export function partnerSunLine({ space, summary } = {}) {
    if (!space?.label || space.communal || space.room || !summary?.statText) return null;
    const label = `${space.label.charAt(0).toUpperCase()}${space.label.slice(1)}`;
    // Shade is the space's own icon; sun, rain, cloud and night read as the sky.
    return { icon: summary.kind === 'shaded' ? space.icon : forecastKindIconName(summary.kind), label, value: summary.statText };
}
