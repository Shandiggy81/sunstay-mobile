import './components/ExplorePresentation.css';
import './components/MapFirstHome.css';
import { homeSheetClause, mapHomeSummary } from './utils/mapHomeSummary.js';
import { comfortSortLabel, homeConditions, rankForConditions, rowComfortReason, sunOrderScore } from './utils/homeConditions.js';
import React, { useState, useRef, useCallback, useMemo, useEffect, Suspense, lazy, memo } from 'react';
import { WeatherProvider, useWeather } from './context/WeatherContext';
import { MicroclimateProvider, MicroclimateReadingsProvider, useVenueMicroclimate, useMicroclimateActions, useMicroclimateState } from './context/MicroclimateContext';
import { lookupMicroclimateEntry, markerScoreFromMicroclimate, readMicroclimate, resolveSunFraction } from './utils/microclimate';
import { forecastKindAt, isVenueInDirectSun, matchesTagFilters, rainAt } from './utils/venueFilters';
import { scoreDisplayState } from './utils/scoreDisplay.js';
import { rainBadge } from './utils/skyNow.js';
import { liveWarmth, liveAreaNote, isLiveFilter, matchesLiveFilters } from './utils/venueFeaturePin.js';
import { liveRowFeatures } from './utils/venueGlance.js';
import { readVenueLinkId, resolveVenueLink, venueLinkUrl, venueUrlChange } from './utils/venueLink.js';
import { isPropertyVenue, isStayVenue, matchesPropertyTypeFilters, PROPERTY_FILTERS } from './utils/propertyTypes';
import { homesEmptyState, includeNonStayResults } from './utils/propertyResults.js';
import { FOOD_TYPE_FILTERS, isFoodTypeFilter, matchesFoodTypeFilters } from './utils/venueFoodType';
import { venueTypeLabel } from './utils/venueTypeLabel';
import { filterChoiceKey } from './utils/filterRefit';
import { sunnyMapVenues } from './utils/sunnyMapVenues.js';
import { DEFAULT_TIME_ZONE, venueLocalDate } from './utils/balconySunEngine';
import { outsideToday, shadeByHour, venueDayWind } from './utils/outsideToday.js';
import { dayModelSun, windRibbon } from './utils/dayGraph.js';
import { melbourneMinutesNow, skyMinutes } from './utils/todMinutes.js';
import { activeSunMoments, createSunMomentsJob, isSunMomentFilter, sameSunMomentInputs, SUN_MOMENT_FILTERS, sunMomentEmptyState, sunMomentsByVenue, venueMatchesSunMoments } from './utils/sunMomentFilters';
import { runWhenIdle } from './utils/idleJob';
import { useSunHorizons } from './hooks/useSunHorizons';
import { withServerSkylinePilot } from './utils/skylinePilot.js';
import { useServerSkylinePilot } from './hooks/useServerSkylinePilot.js';
import AfterDarkPanel from './components/AfterDarkPanel.jsx';
import HomeSheetMode from './components/HomeSheetMode.jsx';
import HomeSheetSummary, { HomeDiscoveryInfo } from './components/HomeSheetSummary.jsx';
import HomeDemoLinks from './components/HomeDemoLinks.jsx';
import { mapCaptionProvenance } from './utils/microclimateProvenance.js';
import { homeMapCovered, showHomeSunny } from './utils/homeChrome.js';
import { mapCoveredLeft, venueCardLayout } from './utils/venuePanel.js';
import { weatherLayerKey } from './utils/weatherLayerKey.js';
import WeatherMapKey from './components/WeatherMapKey.jsx';
import { useAfterDarkEvents } from './hooks/useAfterDarkEvents.js';
import { AFTER_DARK_SCOPES, afterDarkOrigin, afterDarkScope, resolveAfterDarkMode } from './utils/afterDarkHome.js';
import MapVenuePreview from './components/MapVenuePreview';
import { isPreviewMapDrag } from './utils/mapVenuePreview';
import VenueCard from './components/VenueCard';
import StaySunPicker from './components/StaySunPicker.jsx';
import StayComparison from './components/StayComparison.jsx';
import ExperienceFinder from './components/ExperienceFinder.jsx';
import { clearExperience, discoveryContext, discoveryDataLabel, matchedMomentLabel, selectedExperience, selectExperience } from './utils/discoveryExperience.js';
import { isEstimatedRoom } from './utils/roomProfiles.js';
import { rankStays, stayMomentBadge, quickStayDate, compareStayRank } from './utils/stayRanking.js';
import ChatWidget from './components/ChatWidget';
import TopBar from './components/TopBar';
import NotificationCenter from './components/NotificationCenter';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
    ChevronUp, ChevronDown,
    Wind, Cloud, Locate
} from 'lucide-react';
import { useVenues } from './hooks/useVenues';
import { useStayRooms, useVenueDetails } from './hooks/useVenueDetails.js';
import { findHotelSunReportVenue, hotelSunReportUrl, readHotelSunReportId, readHotelSunReportRoute } from './utils/hotelSunReportRoute.js';
import { MAPBOX_TOKEN, MAX_BOUNDS } from './config/mapConfig';
import { needsPlaceLookup, parsePlaceResponse, parseSearchQuery, placeCountLabel, placeLookupUrl, searchMatchMode, venueMatchesSearch, venuesNearPlace } from './utils/locationSearch';
import { pullRefreshStatus, refreshFailureVisible } from './utils/pullRefreshStatus';
import { sheetDragCompositing } from './utils/sheetDragCompositing';
import {
    INITIAL_VISIBLE_VENUES,
    VENUES_PER_LOAD,
    venueResultIdentity,
} from './utils/progressiveVenueList';
import { ENABLE_MANUAL_VENUE_REFRESH } from './utils/manualVenueRefresh';
import MascotPullRefresh from './components/MascotPullRefresh';
import VenueRefreshButton from './components/VenueRefreshButton';
import { useVenueFeatures } from './hooks/useVenueFeatures';
import SplashScreen from './components/SplashScreen';
import { getWindWarning } from './data/windIntelligence';
import { getComfortLevel } from './utils/weatherService';
import { getSunData } from './utils/getSunData';
import { sortVenuesBySunstayScore } from './utils/sortVenuesBySunstayScore';
import { venueDisplayScore } from './utils/venueDisplayScore';
import { citySkyNow, isNightAt, MELBOURNE_CBD, venueFeelsLike, venueSunForecast } from './utils/venueSun';
import { venueConditionChips } from './utils/venueConditionChips';
import { keyAmenities, venueMatchesAmenityFilter } from './utils/venueAmenities';
import { venueIcon } from './utils/clayIcons';
import { clayIconName } from './utils/clayFilterIcons';
import ClayIcon from './components/common/ClayIcon';
import FeatureMedallion from './components/common/FeatureMedallion.jsx';
import VenueIcon from './components/common/VenueIcon';
import { SEARCH_DEBOUNCE_MS } from './utils/debounce';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { Virtuoso } from 'react-virtuoso';
import sunBadgeImg from './assets/sun-badge.jpg';
import fireIconImg from './assets/fire-icon.jpg';
import mascotLogoImg from './assets/sunny-mascot.jpg';
import FilterSheet from './components/FilterSheet';
import MapErrorBoundary from './components/MapErrorBoundary';
import AppErrorBoundary from './components/AppErrorBoundary';
import NetworkErrorModal from './components/common/NetworkErrorModal';
import EmptyVenueState from './components/common/EmptyVenueState';
import { areaCountLabel, venueInBounds } from './utils/searchArea';
import SunWindowsGraph from './components/SunWindowsGraph.jsx';
import { isCafeVenue } from './utils/cafeCardTiles.js';
import { FILTER_COZY, FILTER_SUNNY } from './utils/filterIds.js';
import { rowClearDayLine, rowSunAxis } from './utils/cafeRowSun.js';
import { listRowSunLine } from './utils/listRowSunLine.js';
import { venueSunCondition } from './utils/sunCondition.js';
import { venueRowLabel } from './utils/venueRowLabel.js';
import { loadPart } from './utils/loadPart.js';
import { isHoverPointer, isKeyboardFocus, nextHighlightedVenueId, sameVenueId } from './utils/listMapPairing.js';
import { ROW_SUN_FAILED, setCafeRowSunScrolling, useCafeRowSun, useMinuteNow, useScoreNow } from './hooks/useCafeRowSun.js';

// Mapbox GL is ~450 KB gzipped. Loading the map as its own chunk lets the top
// bar, sheet and list paint while it downloads, instead of the whole app
// waiting for it. The download starts on the first render (the map mounts
// under the splash), and a failed download stays inside MapErrorBoundary.
const VenueMap = lazy(() => loadPart(() => import('./components/Map/VenueMap')));
const OwnerDashboard = lazy(() => loadPart(() => import('./components/OwnerDashboard')));
const HotelSunReport = lazy(() => loadPart(() => import('./components/HotelSunReport.jsx')));

// Filter ID constants (cozy-mode, sunny-mode) live in utils/filterIds.

// FilterSheet chips use FILTER_CATEGORIES[].id, which is also how venue.tags
// are stored. Heating is a string on each venue (not an array).
const HEATING_FILTER_MATCHERS = {
    Fireplace: (heating) => heating.includes('fireplace'),
    Heaters: (heating) => heating.includes('heat') && !heating.includes('no heat'),
    'Indoor Warmth': (heating) => heating.includes('indoor'),
};

// Today's Melbourne CBD sky for the sun-moment chips (null for demo weather).
const sunMomentForecast = (weather) => (
    weather && weather.source !== 'demo'
        ? venueSunForecast({ venue: { lat: -37.8136, lng: 144.9631 }, weather })
        : null
);

const venueMatchesWeatherTag = (venue, filterId) => {
    // Venue tags use the same string values as FILTER_CATEGORIES[].id
    // (e.g. 'Rooftop', 'Pet Friendly'). Match the id directly instead of
    // looking up a non-existent `filter.tag` property — that always returned
    // undefined, so every tag filter used to match zero venues.
    // Key amenities match by any of their names ("Dog friendly" finds "Pet Friendly").
    const amenityMatch = venueMatchesAmenityFilter(venue, filterId);
    if (amenityMatch !== null) return amenityMatch;
    const needle = String(filterId).toLowerCase();
    const tags = venue.tags || [];
    if (tags.some(tag => String(tag).toLowerCase() === needle)) return true;
    const heatingMatcher = HEATING_FILTER_MATCHERS[filterId];
    return heatingMatcher ? heatingMatcher(String(venue.heating || '').toLowerCase()) : false;
};

const EMPTY_LIVE_FEATURES = Object.freeze({});
// A phone on its side: the same test as in MapFirstHome.css.
const SIDEWAYS_PHONE = '(min-width: 480px) and (max-width: 1023px) and (max-height: 500px)';

const LoadingScreen = () => (
    <div className="flex items-center justify-center h-screen bg-gradient-to-br from-amber-50 to-orange-100">
        <motion.div
            animate={{ scale: [1, 1.1, 1], rotate: [0, 5, -5, 0] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="text-center"
        >
            <div className="text-6xl mb-4">☀️</div>
            <p className="text-slate-800 font-bold text-lg">Loading Sunstay…</p>
            <p className="text-slate-500 text-sm">Finding your perfect spot</p>
        </motion.div>
    </div>
);

// ── Weather badge helpers ──────────────────────────────────────────────
const readJsonArray = (key) => {
    try {
        const parsed = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const writeJson = (key, value) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {}
};

const hasSeenSplash = () => {
    try {
        return sessionStorage.getItem('splashShown') === 'true';
    } catch {
        return false;
    }
};

const markSplashSeen = () => {
    try {
        sessionStorage.setItem('splashShown', 'true');
    } catch {}
};

const getWeatherBadge = (weather, venue) => {
    if (!weather || weather.unavailable || weather.source === 'demo') return { emoji: '', label: 'Forecast unavailable', color: '#94a3b8' };
    const condition = (weather.weather?.[0]?.main || '').toLowerCase();
    const windWarning = getWindWarning(weather.wind?.speed, venue);
    if (windWarning.level === 'red' || windWarning.level === 'orange') return { emoji: '💨', label: 'Windy', color: '#3b82f6' };
    if (condition.includes('rain') || condition.includes('drizzle')) return { emoji: '🌧️', label: 'Rain', color: '#64748b' };
    if (condition.includes('clear') || condition.includes('sunny')) return { emoji: '☀️', label: 'Sunny', color: '#f59e0b' };
    if (condition.includes('cloud')) return { emoji: '☁️', label: 'Cloudy', color: '#94a3b8' };
    return { emoji: '🌤️', label: 'Fair', color: '#f59e0b' };
};

// Soft fallback only: VenueMap prefers cached RPC effective_sun / effective_wind
// when a microclimate profile exists, and only calls this for venues without one.
const getMarkerWeatherColor = (weather, venue) => {
    if (!weather) return 'default';
    const condition = (weather.weather?.[0]?.main || '').toLowerCase();
    const windWarning = getWindWarning(weather.wind?.speed, venue);
    if (windWarning.level === 'red' || windWarning.level === 'orange') return 'windy';
    if (condition.includes('rain') || condition.includes('drizzle')) return 'rain';
    if (condition.includes('cloud')) return 'cloudy';
    return condition === 'clear' ? 'sunny' : 'default';
};

// ── VenueListCard ──────────────────────────────────────────────────────
// The row's small sun and wind graph: the venue card's own graph and day model.
// Its own component so a row's Now marker moves with the shared minute clock
// without re-rendering the row. Decoration: the row's button says the same in words.
const RowDayGraph = memo(function RowDayGraph({ sun, ribbon }) {
    const now = useMinuteNow();
    return (
        <div className="ss-vlc-day-graph" data-row-outside aria-hidden="true">
            <SunWindowsGraph variant="mini" {...sun} now={sun.now ?? now} ribbon={ribbon} />
        </div>
    );
});

const VenueListCard = memo(({ venue, isSelected, onVenueSelect, weather, stayMoment, compared, onCompare, compareFull, activeFilters, momentKeys, isHighlighted = false, onVenueHover, horizon = null, isNight = false, isRain = false, rainKind = null, live = null, comfort = null }) => {
    const liveNote = liveAreaNote(live);
    // Read from context: the list never passed this prop, so venues without a
    // microclimate profile showed no badge.
    const { calculateSunScore, unavailable: weatherUnavailableFlag, error: weatherError } = useWeather();
    // Server-side microclimate for this venue at the time-of-day slider's
    // position. Absent until the bbox fetch lands, and absent for venues with
    // no profile row, so every use below is guarded.
    const micro = useVenueMicroclimate(venue.id);
    // The raw row behind it: its measured wind shelter feeds the wind chip and
    // feels-like, the same way the venue card does.
    const { byId: microById, todMinutes } = useMicroclimateState();
    const microEntry = useMemo(() => lookupMicroclimateEntry(microById, venue.id), [microById, venue.id]);
    const liveWeather = weatherUnavailableFlag || weatherError || weather?.unavailable || weather?.source === 'demo'
        ? null
        : weather;
    // Same sheltered feels-like and sun forecast as the venue card.
    const feelsLike = venueFeelsLike(venue, liveWeather, microEntry);
    // Read again at each score step, and as the badge turns to Night, so the line
    // keeps up with the badge in an app left open.
    const scoreNow = useScoreNow();
    const sunForecast = useMemo(
        () => venueSunForecast({ venue, weather: liveWeather }),
        [venue, liveWeather, scoreNow, isNight],
    );
    // Wind and outdoor-space chips with pictures (utils/venueConditionChips).
    const chips = useMemo(
        () => venueConditionChips({ venue, forecast: sunForecast, weather: liveWeather, microclimate: microEntry }),
        [venue, sunForecast, liveWeather, microEntry],
    );
    // Wheelchair, pram, dog and hidden-gem icons after the chips (utils/venueAmenities).
    const amenities = useMemo(() => keyAmenities(venue).slice(0, 3), [venue]);
    const momentMatch = matchedMomentLabel(momentKeys, activeFilters);
    // Cafés with a building horizon read today's sun from the same rounded day
    // as their detail card, so the row's condition follows the building shade.
    const cafeHorizon = isCafeVenue(venue) ? horizon : null;
    const rowSun = useCafeRowSun({
        venueId: venue.id, lat: venue.lat, lng: venue.lng, horizon: cafeHorizon,
        timeZone: venue.timeZone ?? venue.timezone ?? undefined,
    });
    const cafeSun = Boolean(cafeHorizon) && rowSun !== ROW_SUN_FAILED;
    // The venue card's day in miniature: the same sun graph over the same wind,
    // from the same model (utils/dayGraph.js). Stays have sides, not one answer.
    const rowTimeZone = venue.timeZone ?? venue.timezone ?? DEFAULT_TIME_ZONE;
    const rowDay = useMemo(() => {
        const cafeDay = cafeSun ? rowSun?.sun ?? null : null;
        // A café still loading its building windows waits, rather than flash an open-sky day.
        if (isStayVenue(venue) || (cafeSun && !cafeDay)) return null;
        const fallback = cafeDay ? { sun: { ...cafeDay, ...rowSunAxis(cafeDay) }, ribbon: null } : null;
        if (!liveWeather) return fallback;
        let dayKey = null;
        try { dayKey = venueLocalDate(new Date(), rowTimeZone); } catch { return fallback; }
        const wind = venueDayWind({ weather: liveWeather, venue, microclimate: microEntry, dayKey, timeZone: rowTimeZone });
        const windows = cafeDay?.windows ?? null;
        const model = outsideToday({
            forecast: sunForecast,
            shade: shadeByHour({ windows, curve: microEntry?.sun_hour_fraction ?? null, timeZone: rowTimeZone }),
            windRows: wind?.rows ?? [],
            selectedMinutes: todMinutes,
        });
        const sun = dayModelSun(model, { dayKey, timeZone: rowTimeZone, windows, forecast: sunForecast });
        // For now, the graph's own minute clock places the marker.
        return sun ? { sun: { ...sun, now: model.isNow ? null : sun.now }, ribbon: windRibbon(model) } : fallback;
    }, [venue, cafeSun, rowSun, liveWeather, microEntry, rowTimeZone, sunForecast, todMinutes]);
    // The hour's sun in words, from the card's own day model and inputs (utils/sunCondition.js):
    // guests never see the 0–100 reading. It follows the time control, and the Night
    // and Rain badges, which read the city forecast at that time.
    const condition = useMemo(() => venueSunCondition({
        forecast: sunForecast,
        curve: microEntry?.sun_hour_fraction ?? null,
        sunDay: cafeSun ? rowSun?.sun ?? null : null,
        sunFraction: resolveSunFraction(microEntry, null),
        selectedMinutes: todMinutes,
        timeZone: rowTimeZone,
        night: isNight,
        rain: isRain ? (rainKind === 'raining' ? 'raining' : 'likely') : null,
    }), [sunForecast, microEntry, cafeSun, rowSun, todMinutes, rowTimeZone, isNight, isRain, rainKind]);
    // A café's clear-day sun, labelled apart from the forecast (utils/cafeRowSun).
    const clearDayLine = cafeSun ? rowClearDayLine(rowSun) : null;
    const hover = (type) => (event) => {
        const wanted = type === 'focus' ? isKeyboardFocus(event.currentTarget) : isHoverPointer(event);
        if (wanted) onVenueHover?.(venue.id, 'enter');
    };
    const unhover = (type) => (event) => {
        if (type === 'blur' || isHoverPointer(event)) onVenueHover?.(venue.id, 'leave');
    };

    // Per-venue sun reading: the same RPC microclimate reading as the map pin
    // and the detail sheet, so scrubbing TOD cannot move one and not the other.
    // Venues with no profile row fall back to the direct-sun calculateSunScore
    // (sun height × cloud × exposure), not the comfort index. It ranks the list
    // and colours the pins; guests see the condition words, never the number.
    const sunstayScore = useMemo(() => {
        const profileScore = markerScoreFromMicroclimate(micro);
        if (profileScore != null) return profileScore;
        const raw = typeof calculateSunScore === 'function' ? calculateSunScore(venue) : null;
        return Number.isFinite(raw) ? Math.round(raw) : null;
    }, [micro, calculateSunScore, venue]);
    const badgeState = scoreDisplayState({ isNight, skyKind: isRain ? 'rain' : null });
    const rainWords = badgeState === 'rain' ? rainBadge(rainKind) : null;

    const isStay = isStayVenue(venue);
    const stayRow = Boolean(stayMoment && isStay);
    const inBadge = !stayRow && badgeState !== 'score';
    // A café still loading its building windows, or a sun-moment line, leaves the condition out
    // rather than guess from the open sky.
    const conditionHidden = (cafeSun && !rowSun) || Boolean(momentMatch);
    const sunLine = listRowSunLine({
        condition,
        windText: chips.find(chip => chip.key === 'wind')?.text,
        hidden: conditionHidden,
        inBadge,
    });
    const conditionTile = !stayRow && !inBadge && !conditionHidden && condition.icon ? condition : null;

    // `typeLabel` and `vibe` are both nullable in the venues table, so the
    // subtitle is joined from present parts only — never " · Fitzroy".
    const descriptor = venueTypeLabel(venue.typeLabel || (isPropertyVenue(venue) ? venue.typeCategory : venue.vibe));
    const suburbText = String(venue.suburb ?? '').trim();
    const subtitle = [descriptor, suburbText].filter(Boolean).join(' · ');
    // What the row's button shows comes first in its name, word for word (utils/venueRowLabel).
    const rowLabel = venueRowLabel({
        venueName: venue.venueName,
        subtitle,
        sunLine: stayRow ? null : sunLine,
        notes: [liveNote, comfort?.text, momentMatch?.text],
        stayBadge: stayRow ? stayMomentBadge(venue, stayMoment) : null,
        clearDay: stayRow ? null : clearDayLine,
        windKmh: stayRow ? null : chips.find(chip => chip.key === 'wind')?.kmh ?? null,
        outdoor: stayRow ? [] : chips.filter(chip => chip.key === 'outdoor').map(chip => chip.text),
        // The badge's words always; otherwise only when the line shows the condition.
        condition: stayRow || (conditionHidden && !inBadge) ? null : condition,
        feelsLike: stayRow ? null : feelsLike,
        amenities: amenities.map(amenity => amenity.label),
    });

    return (
        // A tap anywhere on the row opens the venue. Keyboards and screen readers use
        // the row's button (the icon and words), which sits beside Compare, not around it.
        <div
            onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
                onVenueSelect(venue);
            }}
            onPointerEnter={hover('pointer')}
            onPointerLeave={unhover('pointer')}
            className={`ss-venue-list-card ${!isStay ? 'ss-explore-row' : ''} ${stayRow ? 'ss-venue-list-card--sun-moment' : ''} relative overflow-hidden ${isSelected ? 'ss-venue-list-card--active' : ''} ${isHighlighted ? 'ss-venue-list-card--paired' : ''}`}
            id={`venue-list-${venue.id}`}
        >
            {/* The clay icon, never the venue's photo: photos are full-size images
                hotlinked from venue and media sites (up to 600 KB each for a small
                square) and some aren't the venue's own. The venue card leaves them out too. */}
            <div className="ss-vlc-top">
                {/* The {' '} between parts keeps their words apart for the Label in Name
                    check (utils/labelInName); flex layout doesn't draw the spaces. */}
                {/* data-sun-reading: the reading behind the words, for tests that check the list,
                    pins and card agree. Never shown or announced. */}
                <button type="button" className="ss-vlc-open" aria-label={rowLabel} onFocus={hover('focus')} onBlur={unhover('blur')}
                    data-sun-reading={stayRow || sunstayScore == null ? undefined : sunstayScore}>
                    <span className="ss-vlc-icon" aria-hidden="true">
                        <VenueIcon icon={venueIcon(venue)} size={40} />
                    </span>{' '}
                    <span className="ss-vlc-body">
                        <span className="ss-vlc-name">{venue.venueName}</span>
                        {subtitle ? <>{' '}<span className="ss-vlc-sub">{subtitle}</span></> : null}
                        {!stayRow && sunLine && <>{' '}<span className="ss-vlc-sun-line" title={sunLine}>{sunLine}</span></>}
                        {liveNote && <>{' '}<span className="ss-vlc-moment ss-vlc-moment--live">
                            <span className="ss-vlc-moment-art">{liveRowFeatures(live).map(item => <FeatureMedallion key={item.feature} on feature={item.feature} icon={item.icon} size={46} />)}</span>
                            <span>{liveNote}</span></span></>}
                        {/* Wet, cold or windy: the declared fact that put this venue near the top. */}
                        {comfort && <>{' '}<span className="ss-vlc-moment"><FeatureMedallion icon={comfort.icon} size={40} /><span>{comfort.text}</span></span></>}
                        {momentMatch && <>{' '}<span className="ss-vlc-moment"><FeatureMedallion icon={momentMatch.icon} size={40} /><span>{momentMatch.text}</span></span></>}
                    </span>
                </button>
                {/* The badge repeats what the button's name says, so it is hidden from
                    screen readers; on a stay, Compare is the column's own control. */}
                <div className="ss-vlc-right" aria-hidden={stayRow ? undefined : 'true'}>
                    {stayRow && <button type="button" className="ss-chip ss-chip--selectable ss-stay-compare-toggle" aria-pressed={compared} disabled={!compared && compareFull} onClick={e => { e.stopPropagation(); onCompare(venue.id); }}>Compare</button>}
                    {inBadge ? (
                        // The whole list turns to Night or Rain together, from the city forecast at the chosen time.
                        <div className="ss-vlc-badge" style={{ background: '#e2e8f0', color: '#334155' }} title={rainWords ? rainWords.title : 'After dark'}>
                            <ClayIcon name={badgeState === 'rain' ? 'rain' : 'night'} size={18} />
                            <span>{rainWords ? rainWords.word : 'Night'}</span>
                        </div>
                    ) : conditionTile ? (
                        // The condition's clay picture, no number: its words are in the line beside it.
                        <div className={`ss-vlc-condition ss-vlc-condition--${conditionTile.state}`} title={conditionTile.text} data-condition={conditionTile.state}>
                            <ClayIcon name={conditionTile.icon} size={32} />
                        </div>
                    ) : null}
                </div>
            </div>
            {!stayRow && (rowDay || cafeSun) ? (
                <div className="ss-vlc-sun" data-row-sun={rowDay ? 'ready' : 'pending'} aria-hidden="true">
                    {/* Labelled potential, kept apart from the forecast line above; the button's name says it too. */}
                    {cafeSun && <p className="ss-vlc-clear-day">{clearDayLine ?? '\u00a0'}</p>}
                    {rowDay ? <RowDayGraph {...rowDay} /> : <span className="ss-vlc-sun-graph--pending" />}
                </div>
            ) : null}
            {/* The button's name already says the sun moment, so this line is for eyes only. */}
            {stayRow && <div className="ss-stay-badge-row" aria-hidden="true"><p className={`ss-stay-badge ${venue.minutes ? '' : 'ss-stay-badge--empty'}`} title={stayMomentBadge(venue, stayMoment)}>{stayMomentBadge(venue, stayMoment).replace(' · Estimated', '')}</p>{isEstimatedRoom(venue.bestRoom) && <span>Estimated</span>}</div>}
        </div>
    );
});
VenueListCard.displayName = 'VenueListCard';

const SafeAreaListFooter = () => (
    <div aria-hidden="true" style={{ height: 'calc(24px + env(safe-area-inset-bottom, 0px))' }} />
);

const VenueListFooter = ({ context }) => (
    <>
        {context?.showLoadMore ? (
            <div className="ss-load-more-venues-wrap">
                <button
                    type="button"
                    className="ss-load-more-venues"
                    onClick={context.onLoadMore}
                    aria-label="Load more venues"
                >
                    Load more venues
                </button>
            </div>
        ) : null}
        {context?.safeAreaFooter ? <SafeAreaListFooter /> : null}
    </>
);

const LiveVenueList = memo(function LiveVenueList({
    venues,
    selectedVenue,
    onVenueSelect,
    weather,
    empty,
    className,
    virtuosoRef,
    scrollParent, // scrolls with this element; without it, the list is its own scroller
    onPointerDownCapture,
    safeAreaFooter = false,
    showLoadMore = false,
    onLoadMore,
    stayMoment, comparedIds = [], onCompare,
    activeFilters, sunMomentsById,
    highlightedVenueId = null, onVenueHover, sunHorizons = null, isNight = false, isRain = false, rainKind = null, liveVenueFeatures = null,
    comfortKind = null,
}) {
    if (venues.length === 0) {
        return (
            <div
                className={className}
                onPointerDownCapture={onPointerDownCapture}
                data-visible-venues={0}
                style={{ overscrollBehaviorY: 'contain' }}
            >
                {empty}
            </div>
        );
    }

    return (
            <div
                className={className}
                onPointerDownCapture={onPointerDownCapture}
                data-visible-venues={venues.length}
                style={{ overscrollBehaviorY: 'contain' }}
            >
            <Virtuoso
                ref={virtuosoRef}
                customScrollParent={scrollParent}
                data={venues}
                computeItemKey={(_index, venue) => venue.id}
                isScrolling={setCafeRowSunScrolling}
                context={{ showLoadMore, onLoadMore, safeAreaFooter }}
                style={scrollParent ? undefined : { flex: 1, minHeight: 0, height: '100%', WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain' }}
                className="overscroll-contain"
                components={(showLoadMore || safeAreaFooter) ? { Footer: VenueListFooter } : {}}
                itemContent={(_index, venue) => (
                    <VenueListCard
                        venue={venue}
                        isSelected={selectedVenue?.id === venue.id}
                        onVenueSelect={onVenueSelect}
                        weather={weather}
                        stayMoment={stayMoment}
                        compared={comparedIds.includes(venue.id)}
                        compareFull={comparedIds.length >= 3}
                        onCompare={onCompare}
                        activeFilters={activeFilters}
                        momentKeys={sunMomentsById?.get(String(venue.id))}
                        isHighlighted={sameVenueId(highlightedVenueId, venue.id)}
                        onVenueHover={onVenueHover}
                        horizon={sunHorizons?.get(String(venue.id)) ?? null}
                        isNight={isNight}
                        isRain={isRain}
                        rainKind={rainKind}
                        live={liveVenueFeatures?.[venue.id] ?? null}
                        comfort={rowComfortReason(venue, comfortKind, liveWarmth(liveVenueFeatures?.[venue.id]))}
                    />
                )}
            />
        </div>
    );
});
LiveVenueList.displayName = 'LiveVenueList';

// 3D icons for the quick filters (src/assets/clay/*.webp).
const QUICK_FILTER_ICONS = Object.freeze({ 'all-stays': 'hotel-views', 'all-homes': 'house' });

const SelectedFoodTypeChips = ({ activeFilters, onToggle }) => (
    <>
        {FOOD_TYPE_FILTERS.filter(filter => activeFilters.includes(filter.id)).map(filter => {
            const clayName = clayIconName(filter.id);
            return (
                <button key={filter.id} type="button" onClick={() => onToggle(filter.id)} aria-pressed={true}
                    className="ss-chip ss-chip--selectable">
                    <VenueIcon icon={clayName ? { name: clayName } : { emoji: filter.icon }} size={26} />
                    <span>{filter.label}</span>
                </button>
            );
        })}
    </>
);

const PropertyFilterPills = ({ activeFilters, onToggle }) => (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Venue types">
        {PROPERTY_FILTERS.map(filter => <button key={filter.id} type="button"
            onClick={() => onToggle(filter.id)} aria-pressed={activeFilters.includes(filter.id)}
            className="ss-chip ss-chip--selectable">
            <ClayIcon name={QUICK_FILTER_ICONS[filter.id]} size={26} />{filter.label}
        </button>)}
        <SelectedFoodTypeChips activeFilters={activeFilters} onToggle={onToggle} />
    </div>
);

// One swipeable row of selected food types and quick filters: Stays, Homes,
// Sunny, Cosy, the sun moments (coffee, lunch, sunset) and Clear when
// anything is on. Each chip keeps a 44px touch target.
const QuickFilterChips = ({ activeFilters, onToggle, onClear, showClear }) => {
    const items = [
        ...PROPERTY_FILTERS.map(f => ({ id: f.id, label: f.label, icon: QUICK_FILTER_ICONS[f.id] })),
        { id: FILTER_SUNNY, label: 'Sunny now', icon: 'sun' },
        { id: FILTER_COZY, label: 'Cosy', icon: 'indoor-warmth' },
        ...SUN_MOMENT_FILTERS.map(f => ({ id: f.id, label: f.label, icon: f.icon })),
    ];
    return (
        <div className="ss-quick-chips" role="group" aria-label="Quick filters">
            <SelectedFoodTypeChips activeFilters={activeFilters} onToggle={onToggle} />
            {items.map(item => {
                const active = activeFilters.includes(item.id);
                return (
                    <button key={item.id} type="button" onClick={() => onToggle(item.id)} aria-pressed={active}
                        className="ss-chip ss-chip--selectable">
                        <ClayIcon name={item.icon} size={26} />
                        <span>{item.label}</span>
                    </button>
                );
            })}
            {showClear ? (
                <button type="button" onClick={onClear} className="ss-chip ss-chip--selectable">Clear</button>
            ) : null}
        </div>
    );
};

// ── VenueChip ──────────────────────────────────────────────────────────
const VenueChip = memo(({ venue, isSelected, onClick, weather }) => {
    const badge = useMemo(() => getWeatherBadge(weather, venue), [weather, venue]);
    return (
        <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={(e) => {
                if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
                onClick(e);
            }}
            role="button"
            aria-label={`View ${venue.venueName}`}
            className={`ss-venue-chip ss-chip ss-chip--selectable relative overflow-hidden ${isSelected ? 'ss-venue-chip--active' : ''}`}
        >
            <span>{venue.emoji}</span>
            <span className="ss-venue-chip-name">{venue.venueName.length > 16 ? venue.venueName.slice(0, 15) + '…' : venue.venueName}</span>
            <span className="ss-venue-chip-badge" style={{ color: badge.color }}>{badge.emoji}</span>
        </motion.button>
    );
});
VenueChip.displayName = 'VenueChip';

// ═══════════════════════════════════════════════════════════════════════
const AppContent = () => {
    const [splashDone, setSplashDone] = useState(() => readHotelSunReportId(window.location.search) !== null || readVenueLinkId(window.location.search) !== null || hasSeenSplash());
    const { weather, loading: weatherLoading, unavailable: weatherUnavailable, error: weatherError,
        calculateSunScore, previewMinutes, dataKind, fetchedAt } = useWeather();
    const { venues, loader, refetch, isRefreshing, isLoading: venuesLoading, source: venueSource, error: venueError } = useVenues();
    // Let useVenues start its live lookup before declaring a shared ID missing.
    const [venueLookupStarted, setVenueLookupStarted] = useState(false);
    const [linkVenueId, setLinkVenueId] = useState(() => readVenueLinkId(window.location.search));
    const sharedFallbackId = useRef(null);
    useEffect(() => { setVenueLookupStarted(true); }, []);
    const [{ id: reportId, date: reportDate }, setReportRoute] = useState(() => readHotelSunReportRoute(window.location.search));
    const reportBrief = useMemo(() => findHotelSunReportVenue(venues, reportId), [venues, reportId]);
    const reportDetails = useVenueDetails(loader, reportBrief);
    useEffect(() => {
        const syncReport = () => setReportRoute(readHotelSunReportRoute(window.location.search));
        window.addEventListener('popstate', syncReport);
        return () => window.removeEventListener('popstate', syncReport);
    }, []);
    const openSunReport = useCallback((venue, date = null) => {
        const url = hotelSunReportUrl(window.location.href, venue.id, date);
        window.history.pushState({ ...window.history.state, hotelSunReportEntry: true }, '', url);
        setReportRoute(readHotelSunReportRoute(window.location.search));
    }, []);
    const changeSunReportDate = useCallback((venue, date) => {
        const url = hotelSunReportUrl(window.location.href, venue.id, date);
        if (url === window.location.href) return;
        window.history.replaceState(window.history.state, '', url);
        setReportRoute(readHotelSunReportRoute(window.location.search));
    }, []);
    const closeSunReport = useCallback(() => {
        if (window.history.state?.hotelSunReportEntry) {
            window.history.back();
            return;
        }
        window.history.replaceState(window.history.state, '', hotelSunReportUrl(window.location.href, null));
        setReportRoute({ id: null, date: null });
    }, []);
    const pullRefreshRef = useRef(null);
    const [refreshStatus, setRefreshStatus] = useState('');
    const requestRefresh = useCallback(async () => {
        try {
            if (pullRefreshRef.current?.refresh) {
                return await pullRefreshRef.current.refresh();
            }
            setRefreshStatus(pullRefreshStatus('refreshing'));
            const result = await refetch();
            setRefreshStatus(pullRefreshStatus(result?.error ? 'error' : 'success'));
            return result;
        } catch (error) {
            setRefreshStatus(pullRefreshStatus('error'));
            return { ok: false, error };
        }
    }, [refetch]);
    const { liveVenueFeatures, updateLiveVenueFeature, published, refreshReports } = useVenueFeatures();
    const { setFallbackBbox } = useMicroclimateActions();

    // Seed the microclimate fetch with the whole map area, so the list has
    // readings before the map reports a viewport, and still has them if the
    // map never loads. The map can't leave MAX_BOUNDS and every venue fits in
    // one request (BBOX_ROW_LIMIT), so each viewport after this lies inside a
    // complete read and useVenuesInBbox skips it (utils/bboxCoverage.js).
    // Seeding from the venues' own outline instead cost 4–5 overlapping
    // downloads of the same ~1,060 rows on every cold load (22 Oct 2026). If
    // the area ever holds more rows than the limit, the read is incomplete and
    // viewports fetch as before.
    useEffect(() => {
        const [[minLng, minLat], [maxLng, maxLat]] = MAX_BOUNDS;
        setFallbackBbox({ minLng, minLat, maxLng, maxLat });
    }, [setFallbackBbox]);

    // Splash-screen readiness: weather is the remaining async dependency.
    // useVenues starts with demoVenues so the list is available immediately.
    const venuesReady = Array.isArray(venues) && venues.length > 0;
    const appReady = !weatherLoading && venuesReady;

    const comfort = useMemo(() => {
        if (!weather) return { label: 'Loading', icon: '☁️', cozy: false };
        return getComfortLevel({
            apparentTemp: weather.apparentTemp,
            precipProbability: weather.precipProbability,
            windKmh: weather.windKmh
        });
    }, [weather]);

    const [selectedVenue, setSelectedVenue]           = useState(null);
    const [previewVenue, setPreviewVenue]             = useState(null);
    // List ↔ map pairing: the venue whose row or pin the pointer is over.
    const [highlightedVenueId, setHighlightedVenueId] = useState(null);
    const handleVenueHover = useCallback((venueId, type) => {
        setHighlightedVenueId((current) => nextHighlightedVenueId(current, { type, venueId }));
    }, []);
    const mapPreviewPointer = useRef(null);
    const [isChatOpen, setIsChatOpen]                 = useState(false);
    const sunnyTriggerRef = useRef(null);
    // "Centre on map" hides the venue card but keeps the venue selected, so
    // its pin stays highlighted; tapping the pin brings the card back.
    const [venueCardLowered, setVenueCardLowered]     = useState(false);
    // ── UNIFIED filter state: single source of truth ─────────────────
    // 'cozy-mode' replaces the old activeFilter === 'Cozy'
    // 'sunny-mode' replaces the old activeFilter === 'Sunny'
    // All other tag IDs (from FILTER_CATEGORIES) are also held here.
    const [activeFilters, setActiveFilters]           = useState([]);
    const [autoWeather, setAutoWeather] = useState(true);
    const stayRooms = useStayRooms(loader, venues, activeFilters);
    const cardDetails = useVenueDetails(loader, selectedVenue);
    const [showOwnerDashboard, setShowOwnerDashboard] = useState(false);

    // NOTE: The old `activeFilter` string state ('All' | 'Cozy' | 'Sunny') has
    // been retired. Use activeFilters.includes(FILTER_COZY) and
    // activeFilters.includes(FILTER_SUNNY) instead throughout this file.

    const [customFilters, setCustomFilters] = useState(
        () => readJsonArray('sunstay-custom-filters')
    );
    const [newFilter, setNewFilter] = useState('');

    const addCustomFilter = useCallback(() => {
        if (!newFilter.trim()) return;
        const updated = [...customFilters, newFilter.trim()];
        setCustomFilters(updated);
        writeJson('sunstay-custom-filters', updated);
        setNewFilter('');
    }, [customFilters, newFilter]);

    const [cardLayout, setCardLayout] = useState(() => venueCardLayout(window.innerWidth));
    const isMobile = cardLayout === 'sheet';
    const [phoneSideways, setPhoneSideways] = useState(() => window.matchMedia(SIDEWAYS_PHONE).matches);
    useEffect(() => {
        const handleResize = () => {
            setCardLayout(venueCardLayout(window.innerWidth));
            setPhoneSideways(window.matchMedia(SIDEWAYS_PHONE).matches);
        };
        window.addEventListener('resize', handleResize, { passive: true });
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const [mobileMapExpanded, setMobileMapExpanded] = useState(false);
    const [mobileSheetState, setMobileSheetState]   = useState('peek');
    const [sheetDragging, setSheetDragging]         = useState(false);
    const [venueSheetDragging, setVenueSheetDragging] = useState(false);
    const [mobileFilterOpen, setMobileFilterOpen]   = useState(false);
    const [searchQuery, setSearchQuery]             = useState('');
    // Immediate input; filter/score/GeoJSON/fitBounds wait until typing settles.
    const settledSearchQuery = useDebouncedValue(searchQuery, SEARCH_DEBOUNCE_MS);
    // Search by name, type, suburb or postcode ("South Yarra", "3141", "CBD").
    const parsedQuery = useMemo(() => parseSearchQuery(settledSearchQuery), [settledSearchQuery]);
    // As typed first; when nothing matches, close spellings ("wonderlnad").
    const searchMatch = useMemo(() => searchMatchMode(venues, parsedQuery, venueTypeLabel), [venues, parsedQuery]);
    const searchTextMatches = searchMatch.count;
    // A place we have no venues in yet ("Brighton", "3186"), or a suburb with
    // only a few ("Fitzroy"), is looked up with Mapbox and answered with the
    // venues nearest to it.
    const [searchPlace, setSearchPlace] = useState(null);
    const placeForQuery = searchPlace && searchPlace.query === parsedQuery.raw ? searchPlace : null;
    useEffect(() => {
        if (placeForQuery || !needsPlaceLookup(parsedQuery, searchTextMatches, { suburb: searchMatch.suburb })) return undefined;
        if (!MAPBOX_TOKEN.startsWith('pk.')) return undefined;
        const controller = new AbortController();
        const query = parsedQuery.raw;
        // A small suburb is looked up by its own name, so "fitzory" lands on Fitzroy.
        fetch(placeLookupUrl(searchMatch.suburb ?? query, MAPBOX_TOKEN), { signal: controller.signal })
            .then(res => (res.ok ? res.json() : null))
            .then(json => {
                const place = parsePlaceResponse(json);
                if (place) setSearchPlace({ ...place, query });
            })
            .catch(() => {});
        return () => controller.abort();
    }, [parsedQuery, searchTextMatches, searchMatch.suburb, placeForQuery]);
    const nearPlace = useMemo(
        () => (placeForQuery ? venuesNearPlace(venues, placeForQuery) : null),
        [venues, placeForQuery]
    );
    const [isLocating, setIsLocating]               = useState(false);
    const [locateHint, setLocateHint]               = useState(null);
    const [eventCamera, setEventCamera]             = useState(null);
    const [locatedPoint, setLocatedPoint]           = useState(null);

    const mapRef  = useRef(null);
    const sidebarVirtuosoRef = useRef(null);
    const [sidebar, setSidebar] = useState(null);
    const sidebarMotion = useReducedMotion() ? 'instant' : 'smooth';
    const mobileVirtuosoRef = useRef(null);

    const openMobileFilters  = useCallback((e) => { e?.stopPropagation(); setPreviewVenue(null); setMobileFilterOpen(true); }, []);
    const closeMobileFilters = useCallback((e) => { e?.preventDefault(); e?.stopPropagation(); setMobileFilterOpen(false); }, []);
    const stopSheetPointer   = useCallback((e) => { e.stopPropagation(); }, []);

    const cozyWeatherActive = useMemo(() => {
        if (!weather) return false;
        // fetchOpenMeteoWeather() (src/utils/weatherService.js) does not return
        // top-level `minTemp`/`windSpeed` fields — read the actual nested shape:
        // today's low lives at daily.temperature_2m_min[0] (°C), and wind speed
        // lives at wind.speed (m/s), converted here to km/h for the threshold.
        const minTemp = weather.daily?.temperature_2m_min?.[0];
        const precipitation = weather.precipitation;
        if (minTemp == null || precipitation == null) return false;
        return minTemp < 8 || precipitation > 0.5 || weather.windKmh > 15;
    }, [weather]);

    // Derived booleans from the unified array — used by VenueMap & filteredVenues
    const cozyFilterActive  = activeFilters.includes(FILTER_COZY);
    const sunnyFilterActive = activeFilters.includes(FILTER_SUNNY);

    // The Sunny filter reads each venue's own sun at the slider time, plus the
    // Melbourne hourly forecast for that hour (the same one the Sun Forecast
    // tab uses). UV is safety info only.
    const { byId: rawMicroById, todMinutes: listTodMinutes, viewportBbox } = useMicroclimateState();
    // The weather layer on the map: 'rain', 'wind' or null. Shared by the header and the map's layers menu.
    const [weatherLayer, setWeatherLayer] = useState(null);
    const [weatherLayerStatus, setWeatherLayerStatus] = useState('loading');
    const [weatherLayerTime, setWeatherLayerTime] = useState(null);
    // Turning Rain or Wind on is asking to see the map, so an open list drops out of the way.
    // A paused map re-sends the layer that's already on, which must leave the list alone.
    const changeWeatherLayer = useCallback(layer => {
        setWeatherLayer(layer);
        if (layer && layer !== weatherLayer) setMobileSheetState('peek');
    }, [weatherLayer]);
    const weatherMapOpen = isMobile && weatherLayer !== null;
    const [homeModeChoice, setHomeModeChoice] = useState(() => {
        try { return sessionStorage.getItem('ss-home-sheet-mode'); } catch { return null; }
    });
    const homeNow = useMinuteNow();
    const scoreNow = useScoreNow();
    // Tonight follows the real Melbourne clock, independently of map preview time.
    const homeIsNight = useMemo(() => isNightAt(venueSunForecast({
        venue: { lat: -37.8136, lng: 144.9631, timeZone: DEFAULT_TIME_ZONE }, weather, now: new Date(homeNow),
    })), [weather, homeNow]);
    const homeMode = resolveAfterDarkMode(homeModeChoice, homeIsNight);
    const eventOrigin = useMemo(() => afterDarkOrigin(eventCamera, locatedPoint), [eventCamera, locatedPoint]);
    // How far tonight's list reaches: Nearby on every load, Wider Melbourne only once chosen.
    const [afterDarkReach, setAfterDarkReach] = useState('nearby');
    const rememberHomeMode = (mode) => {
        setHomeModeChoice(mode);
        try { sessionStorage.setItem('ss-home-sheet-mode', mode); } catch { /* Session choice still works in memory. */ }
    };
    const handleHomeMode = (mode) => {
        rememberHomeMode(mode);
        setPreviewVenue(null);
        if (isMobile && mode === 'after-dark') {
            setMobileSheetState('expanded');
            requestAnimationFrame(() => document.querySelector('.ss-mobile-sheet .ss-home-sheet-mode button[aria-pressed=true]')?.focus({ preventScroll: true }));
        }
    };
    // The list's time for the sky. The slider stops at 8 pm, so on Now this is the real clock.
    const listSkyMinutes = skyMinutes(listTodMinutes, melbourneMinutesNow(new Date(homeNow)));
    const liveWeather = weatherUnavailable || weatherError || weather?.unavailable || weather?.source === 'demo'
        ? null : weather;
    const listForecast = useMemo(() => venueSunForecast({ venue: MELBOURNE_CBD, weather: liveWeather }),
        [liveWeather, homeNow]);
    const sunnyForecastKind = forecastKindAt(listForecast, listSkyMinutes);
    // Sun down at the list's time (Melbourne CBD sunrise and sunset), shared by
    // the sheet line, list badges and map pins so they always agree. Sunrise and
    // sunset come from the sun's position, so this works without live weather.
    const cityNight = isNightAt(listForecast, listSkyMinutes);
    // Rain at the list's time, in the sky-now verdict's words ('raining' | 'likely' | null).
    const cityRainAt = liveWeather ? rainAt(listForecast, listSkyMinutes) : null;
    const cityRain = cityRainAt != null;

    // Sun-moment chips (and Sunny's chat): which venues get sun today in
    // each moment, from their stored building horizon and today's Melbourne
    // forecast. Computed only while a chip is on or the chat is open.
    const sunHorizons = useSunHorizons(venues);
    const serverSkyline = useServerSkylinePilot();
    const venuesById = useMemo(() => Object.fromEntries(venues.map(venue => [venue.id, venue])), [venues]);
    const microById = useMemo(() => withServerSkylinePilot(rawMicroById, serverSkyline, new Date(homeNow),
        { weather: liveWeather, venuesById }), [rawMicroById, serverSkyline, homeNow, liveWeather, venuesById]);
    const wantedSunMoments = useMemo(() => activeSunMoments(activeFilters), [activeFilters]);
    const needSunMoments = wantedSunMoments.length > 0 || isChatOpen;
    // Turning the last chip off drops the result; keep it so switching a chip
    // back on the same day, with the same venues and weather, is instant.
    const sunMomentsMemoRef = useRef(null);
    const sunMomentsById = useMemo(() => {
        if (!needSunMoments) return null;
        const inputs = { venues, horizons: sunHorizons, weather, day: venueLocalDate(new Date()) };
        const previous = sunMomentsMemoRef.current;
        if (previous && sameSunMomentInputs(previous.inputs, inputs)) return previous.value;
        const value = sunMomentsByVenue(venues, sunHorizons, { forecast: sunMomentForecast(weather) });
        sunMomentsMemoRef.current = { inputs, value };
        return value;
    }, [needSunMoments, venues, sunHorizons, weather]);

    // Work the chips' answer out ahead of time, in small slices while the
    // phone is idle, so the first chip tap reads a ready result instead of
    // calculating sun for every venue at once. Restarts when the venues,
    // horizons or weather change; stops while a chip or the chat needs the
    // answer now (the memo above then calculates it directly).
    useEffect(() => {
        if (needSunMoments || !Array.isArray(venues) || venues.length === 0 || sunHorizons.size === 0) return undefined;
        const inputs = { venues, horizons: sunHorizons, weather, day: venueLocalDate(new Date()) };
        if (sameSunMomentInputs(sunMomentsMemoRef.current?.inputs, inputs)) return undefined;
        const job = createSunMomentsJob(venues, sunHorizons, { forecast: sunMomentForecast(weather) });
        return runWhenIdle(job, {
            onDone: (value) => {
                if (!sameSunMomentInputs(sunMomentsMemoRef.current?.inputs, inputs)) sunMomentsMemoRef.current = { inputs, value };
            },
        });
    }, [needSunMoments, venues, sunHorizons, weather]);

    // ── Unified venue filtering ────────────────────────────────────────
    // One pass feeds the map pins, sidebar list, mobile sheet, and counts.
    const filteredVenues = useMemo(() => {
        const filters = activeFilters || [];
        const typeFilters = filters.filter(f => f.startsWith('all-') && !isFoodTypeFilter(f));
        const foodFilters = filters.filter(isFoodTypeFilter);
        const intentFilters = filters.filter(f => f.startsWith('sun-'));
        const liveFilters = filters.filter(isLiveFilter);
        const tagFilters = filters.filter(f =>
            !isLiveFilter(f) &&
            !f.startsWith('all-') &&
            !f.startsWith('sun-') &&
            f !== FILTER_COZY &&
            f !== FILTER_SUNNY &&
            !isSunMomentFilter(f)
        );
        return stayRooms.rows.filter(venue => {
            if (!matchesPropertyTypeFilters(venue, typeFilters)) return false;
            if (!matchesFoodTypeFilters(venue, foodFilters)) return false;
            if (!matchesLiveFilters(liveVenueFeatures[venue.id], liveFilters)) return false;

            if (intentFilters.length > 0 && !venue.roomStatus) {
                const rooms = venue.roomTypes || [];
                const hasRoomMatch = rooms.some(room => intentFilters.some(intentId => {
                    if (intentId === 'sun-morning')   return room.sunProfile?.useCase === 'Morning coffee' && (room.hasBalcony || room.hasOutdoorArea);
                    if (intentId === 'sun-sunset')    return room.sunProfile?.useCase === 'Sunset drinks' && (room.hasBalcony || room.hasOutdoorArea);
                    if (intentId === 'sun-allday')    return room.sunScore >= 70 && (room.sunProfile?.summerHours >= 6 || room.sunProfile?.winterHours >= 4) && ['N','NE','NW'].includes(room.orientation);
                    if (intentId === 'sun-shaded')    return room.sunProfile?.useCase === 'Shade retreat' || room.sunScore <= 40;
                    if (intentId === 'sun-highfloor') return (room.floorLevel || 0) >= 8 && room.obstructionLevel === 'Open' && room.hasBalcony;
                    return false;
                }));
                if (!hasRoomMatch) return false;
            }

            if (!matchesTagFilters(venue, tagFilters, venueMatchesWeatherTag)) return false;

            if (cozyFilterActive) {
                const liveState = liveVenueFeatures[venue.id] || EMPTY_LIVE_FEATURES;
                const hasLiveCozy = liveState.fireplaceOn || liveState.heatersOn || liveState.activeKinds?.includes('shelter');
                const hasStaticCozy =
                    (venue.shielding?.rainCover ?? 0) > 80 ||
                    venue.tags?.some(t => ['cozy', 'covered', 'indoor'].includes(String(t).toLowerCase())) ||
                    venue.hasCozy;
                if (!hasLiveCozy && !hasStaticCozy) return false;
            }

            if (sunnyFilterActive) {
                const liveState = liveVenueFeatures[venue.id] || EMPTY_LIVE_FEATURES;
                const entry = lookupMicroclimateEntry(microById, venue.id);
                const reading = entry ? readMicroclimate(entry, listTodMinutes) : null;
                if (!isVenueInDirectSun({ reading, forecastKind: sunnyForecastKind, roofClosed: liveState.roofClosed })) {
                    return false;
                }
            }

            if (wantedSunMoments.length > 0
                && !venueMatchesSunMoments(sunMomentsById?.get(String(venue.id)), wantedSunMoments)) return false;

            if (nearPlace) {
                if (!nearPlace.ids.has(String(venue.id))) return false;
            } else if (!venueMatchesSearch(venue, parsedQuery, venueTypeLabel, { fuzzy: searchMatch.fuzzy })) return false;

            return true;
        });
    }, [stayRooms.rows, activeFilters, cozyFilterActive, sunnyFilterActive, liveVenueFeatures, parsedQuery, searchMatch.fuzzy, nearPlace, microById, listTodMinutes, sunnyForecastKind, wantedSunMoments, sunMomentsById]);

    // "Search this area" narrows only the list to the map area the user
    // searched. Pins, filter fitBounds and the microclimate fetch still use
    // every filtered venue. A new filter or search starts from all venues.
    const [areaBounds, setAreaBounds] = useState(null);
    useEffect(() => { setAreaBounds(null); }, [activeFilters, settledSearchQuery]);
    const handleShowAllAreas = useCallback(() => setAreaBounds(null), []);
    // The map refits to the results only when this changes (see utils/filterRefit).
    // A looked-up place counts as a new search, so the map flies to it.
    const mapFilterKey = useMemo(
        () => filterChoiceKey(activeFilters, placeForQuery ? `${settledSearchQuery}@${placeForQuery.lat},${placeForQuery.lng}` : settledSearchQuery),
        [activeFilters, settledSearchQuery, placeForQuery]
    );
    // Ask Sunny's "Show on map": while set, the map and the sheet show exactly
    // these venue ids, in Sunny's order, whatever the filters, search and area
    // (none of which change). A new filter or search, Clear all, or opening
    // Sunny again brings the usual results back. The picks lapse in the same
    // render as that change (not an effect later), so the map's first fit can
    // never frame stale picks; the effects further down then drop the state.
    const [sunnyMap, setSunnyMap] = useState(null); // { ids, filterKey } | null
    const sunnyMapIds = sunnyMap && !isChatOpen && sunnyMap.filterKey === mapFilterKey ? sunnyMap.ids : null;
    const listVenues = useMemo(() => {
        if (sunnyMapIds) {
            const byId = new Map(stayRooms.rows.map((venue) => [String(venue.id), venue]));
            return sunnyMapIds.map((id) => byId.get(String(id))).filter(Boolean);
        }
        return areaBounds ? filteredVenues.filter((venue) => venueInBounds(venue, areaBounds)) : filteredVenues;
    }, [sunnyMapIds, stayRooms.rows, filteredVenues, areaBounds]);
    const areaEmpty = !!areaBounds && listVenues.length === 0 && filteredVenues.length > 0;

    // Filter first, then rank by the same score each card's badge shows:
    // cached microclimate at the slider minute, else the direct-sun score.
    const staysActive = activeFilters.includes('all-stays');
    const [stayMoment, setStayMoment] = useState('coffee');
    const [stayDate, setStayDate] = useState(null);
    const [comparedIds, setComparedIds] = useState([]);
    const [compareOpen, setCompareOpen] = useState(false);
    const compareTriggerRef = useRef(null);
    const closeStayComparison = useCallback(() => setCompareOpen(false), []);
    const toggleCompare = useCallback(id => setComparedIds(ids => ids.includes(id) ? ids.filter(v => v !== id) : ids.length < 3 ? [...ids, id] : ids), []);
    const rankedStays = useMemo(() => {
        if (!staysActive) return [];
        const now = new Date();
        return listVenues.flatMap(venue => rankStays([venue], {
            moment: stayMoment,
            date: quickStayDate(stayDate, now, venue.timeZone ?? venue.timezone ?? DEFAULT_TIME_ZONE),
        })).sort(compareStayRank);
    }, [staysActive, listVenues, stayMoment, stayDate]);
    const selectedStayDate = staysActive && isStayVenue(selectedVenue)
        ? quickStayDate(stayDate, new Date(homeNow), selectedVenue.timeZone ?? selectedVenue.timezone ?? DEFAULT_TIME_ZONE)
        : null;
    const comparisonVenues = useMemo(() => rankedStays.filter(v => comparedIds.includes(v.id)), [rankedStays, comparedIds]);
    const stayPicker = <>
        {staysActive && <StaySunPicker moment={stayMoment} date={stayDate} onMoment={setStayMoment} onDate={setStayDate} compareCount={comparisonVenues.length} onCompare={event => { compareTriggerRef.current = event.currentTarget; setCompareOpen(true); }} />}
        {stayRooms.incomplete && <div role="status" className="flex shrink-0 items-center justify-between gap-2 px-3 text-caption">
            <span>Some sun estimates are unavailable.</span>
            <button type="button" className="min-h-11 shrink-0 underline" disabled={stayRooms.loading} onClick={stayRooms.retry}>
                {stayRooms.loading ? 'Retrying…' : 'Retry estimates'}
            </button>
        </div>}
    </>;
    // Wet, very hot, cold or windy right now: venues with declared warmth, shade or
    // shelter lead, sun order within each tier (least sun first in extreme heat). Fine weather, Stays and an explicit Sunny
    // filter keep the pure sun order.
    // The sky now (skyNow.js): the same rain verdict the header, list rows and cards word.
    const citySky = useMemo(() => citySkyNow(liveWeather, { now: new Date(homeNow) }), [liveWeather, homeNow]);
    const homeCondition = useMemo(() => homeConditions(liveWeather, { sky: citySky }), [liveWeather, citySky]);
    const listCondition = !autoWeather || staysActive || sunnyFilterActive ? null : homeCondition;
    const sortedVenues = useMemo(
        () => staysActive ? includeNonStayResults(listVenues, rankedStays) : rankForConditions(sortVenuesBySunstayScore(listVenues, (venue) => sunOrderScore(venueDisplayScore(venue, {
            byId: microById,
            todMinutes: listTodMinutes,
            calculateSunScore,
            now: new Date(scoreNow),
        }), listCondition)), listCondition, liveVenueFeatures),
        [staysActive, rankedStays, listVenues, calculateSunScore, previewMinutes, microById, listTodMinutes, listCondition, scoreNow, liveVenueFeatures]
    );
    const resultIdentity = useMemo(() => venueResultIdentity(sortedVenues), [sortedVenues]);
    const [visibleVenueCount, setVisibleVenueCount] = useState(INITIAL_VISIBLE_VENUES);
    const [windowIdentity, setWindowIdentity] = useState(resultIdentity);
    if (windowIdentity !== resultIdentity) {
        setWindowIdentity(resultIdentity);
        setVisibleVenueCount(INITIAL_VISIBLE_VENUES);
    }
    const renderedVenues = useMemo(
        () => sortedVenues.slice(0, visibleVenueCount),
        [sortedVenues, visibleVenueCount],
    );
    const hasMoreVenues = visibleVenueCount < sortedVenues.length;
    const handleLoadMoreVenues = useCallback(() => {
        setVisibleVenueCount((count) => count + VENUES_PER_LOAD);
    }, []);

    const filteredVenueIds = useMemo(
        () => listVenues.map(venue => venue.id),
        [listVenues]
    );

    // --- DEV DIAGNOSTICS ---
    useEffect(() => {
        if (!import.meta.env.DEV) return;

        console.log("=== VENUE PIPELINE DIAGNOSTICS ===");
        console.log(`1. Active venues count: ${venues.length}`);

        const rawIds = venues.map(v => v.id);
        const uniqueIds = new Set(rawIds);
        console.log(`2. Unique IDs in venues: ${uniqueIds.size}`);

        // Find duplicates
        const duplicates = rawIds.filter((item, index) => rawIds.indexOf(item) !== index);
        if (duplicates.length > 0) console.log(`   Duplicate IDs found:`, duplicates);

        // Find invalid coordinates
        const invalidCoords = venues.filter(v => {
            const lat = Number(v.lat);
            const lng = Number(v.lng);
            return isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180;
        }).map(v => v.id);
        if (invalidCoords.length > 0) console.log(`   Invalid coordinate IDs:`, invalidCoords);

        console.log(`3. Active Filters:`, activeFilters);
        console.log(`4. filteredVenueIds count: ${filteredVenueIds.length}`);
        console.log(`5. Final filteredVenues count (list render): ${filteredVenues.length}`);

        const removedByFilters = venues.filter(v => !filteredVenues.includes(v));
        console.log(`   Removed by filters count: ${removedByFilters.length}`);
        if (removedByFilters.length > 0) {
            console.log(`   IDs removed:`, removedByFilters.map(v => v.id));
        }
        console.log("==================================");
    }, [venues, filteredVenues, filteredVenueIds, activeFilters]);
    // --- END DIAGNOSTICS ---

    const matchingCount = listVenues.length;
    const homeSummary = useMemo(() => mapHomeSummary(listVenues.map(venue => venueDisplayScore(venue, {
        byId: microById, todMinutes: listTodMinutes, calculateSunScore, now: new Date(scoreNow),
    }))), [listVenues, microById, listTodMinutes, calculateSunScore, scoreNow]);
    // A wet, cold or windy day says so (with the count of declared comfy
    // venues) instead of "0 in full sun". The clause and its icon are picked
    // together, so rain or night never sits beside a sun.
    const comfortSort = useMemo(() => comfortSortLabel(listVenues, listCondition, liveVenueFeatures), [listVenues, listCondition, liveVenueFeatures]);
    const canClear = activeFilters.length > 0 || Boolean(searchQuery.trim() || areaBounds || comfortSort);
    const homeClause = useMemo(() => homeSheetClause({ venues: listVenues, condition: listCondition, summary: homeSummary, night: cityNight, rain: citySky?.rain ?? null, features: liveVenueFeatures }), [listVenues, listCondition, homeSummary, cityNight, citySky, liveVenueFeatures]);
    const peekDragged = useRef(false);
    const showAllAction = (className = '') => (
        <button
            type="button"
            onClick={(e) => { e.stopPropagation(); handleShowAllAreas(); }}
            className={`ss-action ss-action--tertiary ${className}`}
        >
            Show all
        </button>
    );
    const homesEmpty = useMemo(() => homesEmptyState({ venues, filters: activeFilters, loading: venuesLoading }), [venues, activeFilters, venuesLoading]);
    // A sun-moment chip that today's forecast rules out says so, instead of "too specific".
    const momentEmpty = useMemo(
        () => (wantedSunMoments.length ? sunMomentEmptyState({ filters: activeFilters, forecast: sunMomentForecast(weather) }) : null),
        [wantedSunMoments, activeFilters, weather],
    );
    const emptyCopy = momentEmpty ?? homesEmpty;
    const listEmptyState = areaEmpty ? (
        <EmptyVenueState
            announce
            onClearFilters={handleShowAllAreas}
            title="Nothing in this part of the map"
            message="No venues match here. Zoom out and search again, or see every venue."
            actionLabel="Show all venues"
        />
    ) : listVenues.length === 0 ? (
        <EmptyVenueState {...emptyCopy} announce onClearFilters={() => handleClearFilters()} />
    ) : null;
    const stableFilteredIds = filteredVenueIds;

    useEffect(() => { setPreviewVenue(null); }, [mapFilterKey]);

    // Sunny's map picks (sunnyMap, above) have already lapsed by these renders;
    // drop them so a filter toggled off again, or a closed chat, can't revive them.
    useEffect(() => { setSunnyMap(null); }, [mapFilterKey]);
    useEffect(() => { if (isChatOpen) setSunnyMap(null); }, [isChatOpen]);

    const closePreview = useCallback(() => setPreviewVenue(null), []);
    // Observe canvas gestures in the UI wrapper; Mapbox keeps all of its own
    // pointer handling, marker sync, camera and recovery behavior unchanged.
    const startPreviewMapGesture = useCallback((event) => {
        if (!event.target.closest('.mapboxgl-canvas')) return;
        mapPreviewPointer.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    }, []);
    const movePreviewMapGesture = useCallback((event) => {
        if (isPreviewMapDrag(mapPreviewPointer.current, { pointerId: event.pointerId, x: event.clientX, y: event.clientY })) {
            setPreviewVenue(null);
            mapPreviewPointer.current = null;
        }
    }, []);
    const endPreviewMapGesture = useCallback(() => { mapPreviewPointer.current = null; }, []);

    const handleVenueSelect = useCallback((venue) => {
        if (!venue) return;
        sharedFallbackId.current = null;
        pullRefreshRef.current?.reset?.();
        setLinkVenueId(null); // A deliberate selection replaces a pending share.
        setPreviewVenue(null);
        setSelectedVenue(venue);
        setVenueCardLowered(false);
        setMobileSheetState('peek');
    }, []);

    // The list, Sunny and the footer hide while the venue card is showing,
    // not while a venue is merely selected on the map.
    const venueCardOpen = Boolean(selectedVenue) && !venueCardLowered;
    // On a computer the card is a panel, with the list and the map still in use around it.
    const venuePanelOpen = venueCardOpen && !isMobile;
    const handlePinSelect = useCallback((venue) => {
        if (!venue) return;
        // The open panel changes to the pin's venue.
        if (venuePanelOpen) { handleVenueSelect(venue); return; }
        pullRefreshRef.current?.reset?.();
        setSelectedVenue(null);
        setVenueCardLowered(false);
        setPreviewVenue(venue);
        setMobileSheetState('peek');
    }, [venuePanelOpen, handleVenueSelect]);

    const handleCloseCard  = useCallback(() => {
        sharedFallbackId.current = null;
        pullRefreshRef.current?.reset?.();
        setSelectedVenue(null);
        setVenueCardLowered(false);
        setVenueSheetDragging(false);
    }, []);

    // Shareable venue links (?venue=<id>, utils/venueLink.js): a link opens
    // that card once the live venue list is in; the address bar follows the
    // open card, and the phone's back gesture closes it.
    const venueLink = useMemo(
        () => resolveVenueLink({ id: linkVenueId, venues, loading: venuesLoading, lookupStarted: venueLookupStarted, lookupError: venueError }),
        [linkVenueId, venues, venuesLoading, venueLookupStarted, venueError],
    );
    useEffect(() => {
        if (venueLink.status !== 'found') return;
        handleVenueSelect(venueLink.venue);
        if (venueSource === 'fallback') sharedFallbackId.current = String(venueLink.venue.id);
    }, [venueLink, handleVenueSelect, venueSource]);
    useEffect(() => {
        // A bundled copy can open during an outage. When the live catalogue
        // returns, update that same open card without navigating or reopening
        // a card the guest has already closed.
        const id = sharedFallbackId.current;
        if (!id || venueSource !== 'supabase') return;
        sharedFallbackId.current = null;
        if (!selectedVenue || String(selectedVenue.id) !== id) return;
        const live = venues.find(venue => String(venue.id) === id);
        if (live) setSelectedVenue(live);
        else {
            setLinkVenueId(id);
            setSelectedVenue(null);
        }
    }, [venueSource, venues, selectedVenue]);
    const dismissVenueLink = useCallback(() => {
        window.history.replaceState({ ...window.history.state, venueCardEntry: false }, '', venueLinkUrl(window.location.href, null));
        setLinkVenueId(null);
    }, []);
    const selectedVenueId = selectedVenue?.id ?? null;
    useEffect(() => {
        if (linkVenueId) return; // a shared link is still opening; keep its ?venue
        const change = venueUrlChange({
            href: window.location.href,
            openId: selectedVenueId,
            cardEntry: Boolean(window.history.state?.venueCardEntry),
        });
        if (!change) return;
        if (change.action === 'push') window.history.pushState({ ...window.history.state, venueCardEntry: true }, '', change.url);
        else if (change.action === 'replace') window.history.replaceState(window.history.state, '', change.url);
        else window.history.back();
    }, [selectedVenueId, linkVenueId]);
    const venuesRef = useRef(venues);
    useEffect(() => { venuesRef.current = venues; }, [venues]);
    useEffect(() => {
        const syncCardFromUrl = () => {
            sharedFallbackId.current = null;
            const id = readVenueLinkId(window.location.search);
            const venue = id ? venuesRef.current.find(v => String(v.id) === id) : null;
            setLinkVenueId(id && !venue ? id : null);
            setSelectedVenue(prev => id && prev && String(prev.id) === id ? prev : venue ?? null);
            if (!venue) {
                setVenueCardLowered(false);
                setVenueSheetDragging(false);
            }
        };
        window.addEventListener('popstate', syncCardFromUrl);
        return () => window.removeEventListener('popstate', syncCardFromUrl);
    }, []);

    const handleCenterOnMap = useCallback((venue) => {
        const lng = Number(venue?.lng ?? venue?.longitude);
        const lat = Number(venue?.lat ?? venue?.latitude);
        // Beside the panel the map already shows.
        if (isMobile) setVenueCardLowered(true);
        setVenueSheetDragging(false);
        if (Number.isFinite(lng) && Number.isFinite(lat)) mapRef.current?.resizeAndFly?.([lng, lat]);
    }, [isMobile]);
    const toggleChat       = useCallback(() => { setPreviewVenue(null); setIsChatOpen(p => !p); }, []);
    const closeChat        = useCallback(() => setIsChatOpen(false), []);
    const handleOwnerDashboardClose = useCallback(() => setShowOwnerDashboard(false), []);
    const handleSelectedVenueUpdate = useCallback((updated) => {
        setSelectedVenue(prev => prev ? { ...prev, ...updated } : updated);
    }, []);

    const handleFilterToggle = useCallback((tag) => {
        setActiveFilters(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
        setSelectedVenue(null);
    }, []);

    const handleClearFilters = useCallback(() => {
        // A manual filter can mask the automatic sort. Don't revive it on clear.
        if (['wet', 'hot', 'windy', 'cold', 'grey'].includes(homeCondition)) setAutoWeather(false);
        setActiveFilters([]);
        setSearchQuery('');
        setAreaBounds(null);
        setSunnyMap(null);
    }, [homeCondition]);

    const handleExperienceSelect = (id) => {
        const next = selectExperience(activeFilters, id);
        setActiveFilters(next.filters);
        if (next.moment) setStayMoment(next.moment);
        setPreviewVenue(null);
        setSelectedVenue(null);
        if (isMobile) setMobileSheetState('expanded');
        requestAnimationFrame(() => {
            document.getElementById(isMobile ? 'mobile-discovery-results' : 'desktop-discovery-results')?.focus({ preventScroll: true });
            // On a short laptop screen the first result is below the fold. 'nearest' moves nothing when it's in view.
            if (!isMobile) (sidebar?.querySelector('.ss-venue-list-card') ?? sidebar?.querySelector('.ss-venue-list'))?.scrollIntoView({ block: 'nearest', behavior: sidebarMotion });
        });
    };
    const experienceContext = discoveryContext({ filters: activeFilters, moment: stayMoment, date: stayDate, todMinutes: listTodMinutes });
    const dataLabel = discoveryDataLabel({ source: venueSource, loading: venuesLoading, error: venueError, weather, weatherLoading });

    const homeCount = areaBounds ? areaCountLabel(matchingCount) : nearPlace ? placeCountLabel(matchingCount, placeForQuery, nearPlace.radiusM) : `${matchingCount.toLocaleString('en-AU')} ${matchingCount === 1 ? 'venue' : 'venues'}`;
    const captionBadge = useMemo(() => mapCaptionProvenance({
        venues: filteredVenues, bbox: viewportBbox,
        microById, todMinutes: listTodMinutes, weatherKind: dataKind, weatherFetchedAt: fetchedAt,
    }), [filteredVenues, viewportBbox, microById, listTodMinutes, dataKind, fetchedAt]);
    const experienceFinder = <ExperienceFinder selected={selectedExperience(activeFilters, stayMoment)} onSelect={handleExperienceSelect}
        onClear={() => setActiveFilters(clearExperience(activeFilters))} canClear={clearExperience(activeFilters).length !== activeFilters.length} />;
    const discoveryInfo = <HomeDiscoveryInfo experienceContext={experienceContext} dataLabel={dataLabel} captionBadge={captionBadge} cozy={cozyFilterActive} />;

    // The chat stays open: Sunny shows matching venues as cards to tap.
    const makeChatFilter = (filter) => () => {
        setActiveFilters([filter]);
        setSelectedVenue(null);
    };
    const handleFindWheelchair    = useCallback(makeChatFilter('Wheelchair Accessible'), []);
    const handleFindDogFriendly   = useCallback(makeChatFilter('Pet Friendly'), []);
    const handleFindSmoking       = useCallback(makeChatFilter('Smoking Area'), []);
    const handleFindFamily        = useCallback(makeChatFilter('Pram Friendly'), []);
    const handleFindBusiness      = useCallback(makeChatFilter('Large Groups'), []);
    const handleFindSunny         = useCallback(makeChatFilter(FILTER_SUNNY), []);
    const handleFindRooftop       = useCallback(makeChatFilter('Rooftop'), []);
    const handleFindIndoor        = useCallback(makeChatFilter('Indoor Warmth'), []);
    const handleFindWindSheltered = useCallback(makeChatFilter('Shaded'), []);

    const handleSurpriseMe = useCallback(() => {
        const randomVenue = venues[Math.floor(Math.random() * venues.length)];
        setActiveFilters([]);
        handleVenueSelect(randomVenue);
        setTimeout(() => setIsChatOpen(false), 1500);
    }, [handleVenueSelect, venues]);

    // Chat "Show on map": close the chat, pin only the places from that Sunny
    // recommendation that match a live venue and can be mapped, and frame them.
    // Filters and search stay as they are but don't hide or add pins here.
    const handleShowOnMap = useCallback((recommended) => {
        const picks = sunnyMapVenues(recommended, venues);
        if (picks.length === 0) return;
        setSelectedVenue(null);
        setVenueCardLowered(false);
        setMobileSheetState('peek');
        setIsChatOpen(false);
        setSunnyMap({ ids: picks.map(venue => venue.id), filterKey: mapFilterKey });
        mapRef.current?.fitVenues?.(picks);
    }, [venues, mapFilterKey]);

    const handleSunnySetFilters = useCallback((tags) => {
        setActiveFilters(Array.isArray(tags) ? tags : []);
    }, []);

    // A venue card in the chat: open the venue and close the chat.
    const handleChatOpenVenue = useCallback((venue) => {
        if (!venue) return;
        handleVenueSelect(venue);
        setIsChatOpen(false);
    }, [handleVenueSelect]);

    const handleRecenter = useCallback(() => {
        mapRef.current?.flyTo({ center: [144.9631, -37.8136], zoom: 12, duration: 1200 });
    }, []);

    const handleLocateMe = useCallback(() => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            console.warn('[Sunstay] Geolocation is not available');
            setLocateHint('Location unavailable');
            return;
        }
        setIsLocating(true);
        setLocateHint(null);
        try {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setIsLocating(false);
                    const lng = Number(pos?.coords?.longitude);
                    const lat = Number(pos?.coords?.latitude);
                    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
                        console.warn('[Sunstay] Locate Me returned invalid coordinates');
                        setLocateHint('Could not find you');
                        return;
                    }
                    const [[minLng, minLat], [maxLng, maxLat]] = MAX_BOUNDS;
                    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
                        // SunStay covers greater Melbourne; the map can't pan outside it.
                        setLocateHint('Showing Melbourne');
                        handleRecenter();
                        return;
                    }
                    setLocatedPoint({ lat, lng });
                    try {
                        if (mapRef.current?.locateUser) {
                            mapRef.current.locateUser({ lng, lat, zoom: 14 });
                        } else {
                            mapRef.current?.flyTo?.({ center: [lng, lat], zoom: 14, duration: 1100 });
                        }
                    } catch (flyErr) {
                        console.warn('[Sunstay] Locate Me fly failed:', flyErr?.message);
                    }
                },
                (err) => {
                    setIsLocating(false);
                    const denied = err?.code === 1;
                    setLocateHint(denied ? 'Location off · showing Melbourne' : 'Could not find you · showing Melbourne');
                    handleRecenter();
                    console.warn('[Sunstay] Locate Me failed:', err?.message || err);
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
            );
        } catch (e) {
            setIsLocating(false);
            setLocateHint('Could not find you · showing Melbourne');
            handleRecenter();
            console.warn('[Sunstay] Locate Me error:', e?.message);
        }
    }, [handleRecenter]);

    useEffect(() => {
        if (!locateHint) return undefined;
        const t = setTimeout(() => setLocateHint(null), 2800);
        return () => clearTimeout(t);
    }, [locateHint]);

    const renderedVenuesRef = useRef(renderedVenues);
    renderedVenuesRef.current = renderedVenues;
    // The list follows the venue the map shows as selected: a tapped pin's
    // preview or the open venue card. It scrolls to that row and marks it.
    const pairedVenue = previewVenue ?? selectedVenue;
    const pairedVenueId = pairedVenue?.id ?? null;
    useEffect(() => {
        // Picked while typing: the list is still the old one until the search settles.
        if (pairedVenueId == null || searchQuery !== settledSearchQuery) return undefined;
        const index = renderedVenuesRef.current.findIndex((v) => v.id === pairedVenueId);
        if (index < 0) return undefined;
        mobileVirtuosoRef.current?.scrollIntoView?.({ index, behavior: 'smooth' });
        // The computer column, once it has drawn the settled list. A row that's drawn moves only as far as it needs to.
        // The browser works that out, as Virtuoso's idea of what shows goes stale when the chips above change height.
        // Not cancelled if the card closes first: the row should be in view by then.
        requestAnimationFrame(() => {
            const row = sidebar?.querySelector(`#${CSS.escape(`venue-list-${pairedVenueId}`)}`);
            if (row) row.scrollIntoView({ block: 'nearest', behavior: sidebarMotion });
            else sidebarVirtuosoRef.current?.scrollToIndex({ index, align: 'start' });
        });
        return undefined;
    }, [pairedVenueId, settledSearchQuery]);

    const selectedLiveFeatureState = selectedVenue?.id ? liveVenueFeatures?.[selectedVenue.id] : null;
    const selectedVenueLiveFeatures = useMemo(() => {
        if (!selectedVenue?.id || !selectedLiveFeatureState) return EMPTY_LIVE_FEATURES;
        return { [selectedVenue.id]: selectedLiveFeatureState };
    }, [selectedVenue?.id, selectedLiveFeatureState]);

    const selectedVenueSunData = useMemo(() =>
        selectedVenue?.lat && selectedVenue?.lng
            ? getSunData(selectedVenue.lat, selectedVenue.lng, { timeZone: selectedVenue.timeZone ?? selectedVenue.timezone ?? DEFAULT_TIME_ZONE })
            : null,
        [selectedVenue?.lat, selectedVenue?.lng, selectedVenue?.timeZone, selectedVenue?.timezone]
    );

    const selectedVenueScore = weather?.score ?? weather?.rawWeather?.score ?? 70;

    const sheetDrag = sheetDragCompositing({ dragging: sheetDragging });
    const sheetExpanded = mobileSheetState === 'expanded' && !venueCardOpen;
    const weatherKey = weatherLayerKey({
        layer: weatherLayer, status: weatherLayerStatus, time: weatherLayerTime, weather, zoom: eventCamera?.zoom, night: homeMode === 'after-dark', now: new Date(homeNow),
    });
    useEffect(() => {
        if (!selectedVenue) setVenueSheetDragging(false);
    }, [selectedVenue]);
    const sheetClassName = `ss-mobile-sheet ${homeMode === 'after-dark' ? 'ss-mobile-sheet--after-dark' : ''} ${homeMode === 'sun' && filteredVenues.length === 0 ? 'ss-mobile-sheet--empty' : ''} ${sheetDrag.className}`.trim();
    useEffect(() => {
        if (!sheetExpanded) setSheetDragging(false);
    }, [sheetExpanded]);
    const sheetMotionProps = {
            drag: 'y',
            dragConstraints: { top: 0, bottom: 0 },
            dragElastic: 0.1,
            onDragStart: () => setSheetDragging(true),
            onDragEnd: (_, { offset, velocity }) => {
                setSheetDragging(false);
                if (offset.y > 100 || velocity.y > 500) setMobileSheetState('peek');
            },
            initial: { y: '100%' },
            animate: { y: 0 },
            exit: { y: '100%' },
            transition: { type: 'spring', damping: 25, stiffness: 200 },
    };
    const backdropMotionProps = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
    const afterDark = useAfterDarkEvents({
        open: homeMode === 'after-dark' && !(isMobile && venueCardOpen) && !mobileFilterOpen && reportId === null && (!isMobile || sheetExpanded),
        origin: eventOrigin,
        radiusKm: AFTER_DARK_SCOPES[afterDarkReach].radiusKm,
        // Same public client configuration used by postChatSunny.
        supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
        anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    });
    const afterDarkPanel = <AfterDarkPanel origin={eventOrigin} venues={venues} weather={weather} state={afterDark}
        scope={afterDarkReach} onScope={choice => setAfterDarkReach(afterDarkScope(choice))} onRetry={afterDark.retry} onCosy={() => { rememberHomeMode('sun'); handleExperienceSelect('cozy'); }}
        onLocate={handleLocateMe} locating={isLocating} locateHint={locateHint} />;

    return (
        <MicroclimateReadingsProvider byId={microById}>
            {!splashDone && (
                <SplashScreen
                    isReady={appReady}
                    onComplete={() => {
                        markSplashSeen();
                        setSplashDone(true);
                    }}
                />
            )}

            <NotificationCenter
                venue={cardDetails.venue}
                weather={weather}
                sunData={selectedVenueSunData}
                score={selectedVenueScore}
            />

            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {refreshStatus}
            </div>

            <div
                className={`ss-app-root ss-map-first-home ${previewVenue ? 'ss-map-first-home--preview' : ''} ${sheetExpanded ? 'ss-map-first-home--list-open' : ''} ${sheetExpanded && homeMode === 'after-dark' ? 'ss-map-first-home--after-dark' : ''} ${weatherMapOpen ? 'ss-map-first-home--weather' : ''} ${weatherMapOpen || phoneSideways ? 'ss-map-first-home--tight' : ''} ${venuePanelOpen ? 'ss-map-first-home--dock' : ''} flex h-dvh min-h-0 flex-col overflow-hidden ${mobileMapExpanded ? 'ss-app-root--map-expanded' : ''}`}
            >
                {/* Explore uses a solid warm surface; detail weather retains its own presentation. */}

                <TopBar hidden={venueCardOpen && cardLayout !== 'beside'} previewMinutes={listTodMinutes} now={new Date(homeNow)}
                    weather={weather} onFiltersOpen={openMobileFilters} comfort={comfort}
                    searchQuery={searchQuery} onSearchChange={setSearchQuery}
                    onSearchSubmit={() => { setPreviewVenue(null); if (isMobile) setMobileSheetState('expanded'); }}
                    venues={venues} onSuggestionSelect={handleVenueSelect}
                    weatherLayer={weatherLayer} onWeatherLayerChange={changeWeatherLayer}
                    sharedVenueNotice={linkVenueId && venueLink.status !== 'found' ? (
                        <div className="pointer-events-auto mt-2 flex flex-wrap items-center gap-x-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1 text-sm text-slate-900" data-shared-venue-notice>
                            <p role="status" aria-atomic="true" className="flex-1 min-w-40">
                                {venueLink.status === 'retry' ? 'Couldn’t load this venue. Try again.'
                                    : venueLink.status === 'missing' ? 'This venue isn’t in the current list.'
                                        : 'Opening shared venue…'}
                            </p>
                            {venueLink.status === 'retry' && (
                                <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => { void refetch(); }}>
                                    Try again
                                </button>
                            )}
                            <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={dismissVenueLink}>
                                Browse venues
                            </button>
                        </div>
                    ) : null}
                />

                <main className="ss-main relative flex min-h-0 w-full flex-1 overflow-hidden">
                    {/* LEFT: Venue List — desktop sidebar at lg (1024px) only */}
                    <aside ref={setSidebar} className={`ss-sidebar ${homeMode === 'after-dark' ? 'ss-sidebar--after-dark' : ''} hidden h-full w-full flex-col overflow-hidden border-r border-slate-200 bg-white lg:flex lg:w-96`}>
                        <HomeSheetMode mode={homeMode} onChange={handleHomeMode} />
                        <HomeDemoLinks />
                        {homeMode === 'after-dark' ? (!isMobile && afterDarkPanel) : <>
                        {experienceFinder}
                        <div className="px-4"><PropertyFilterPills activeFilters={activeFilters} onToggle={handleFilterToggle} /></div>
                        {/* Quick-filter pills share the unified filter state. */}
                        <div className="ss-quick-filter-row flex flex-shrink-0 gap-2 px-4">
                            <button
                                onClick={() => handleFilterToggle(FILTER_COZY)}
                                className="ss-chip ss-chip--selectable"
                                aria-pressed={cozyFilterActive}
                            >
                                <ClayIcon name="indoor-warmth" size={26} />Cosy
                            </button>
                            <button
                                onClick={() => handleFilterToggle(FILTER_SUNNY)}
                                className="ss-chip ss-chip--selectable"
                                aria-pressed={sunnyFilterActive}
                            >
                                <ClayIcon name="sun" size={26} />Sunny
                            </button>
                            {/* Beside the chips it clears. A cold or wet day shows it from the start, and as a line under the
                                count it pushed the first venue off a laptop. */}
                            {canClear && (
                                <button onClick={handleClearFilters} className="ss-action ss-action--tertiary ml-auto">Clear all</button>
                            )}
                        </div>

                        <div className="ss-sidebar-count" id="desktop-discovery-results" tabIndex={-1}>
                            <span className="inline-flex items-center gap-2">
                                {homeCount}
                                {areaBounds ? showAllAction('-my-3') : null}
                                {ENABLE_MANUAL_VENUE_REFRESH ? (
                                    <VenueRefreshButton
                                        onRefresh={requestRefresh}
                                        isRefreshing={isRefreshing}
                                    />
                                ) : null}
                            </span>
                            <span className="inline-flex items-center gap-2">
                                {isRefreshing ? <span className="ss-venue-refresh-status">Updating…</span> : null}
                                {!isRefreshing && refreshFailureVisible(refreshStatus) ? (
                                    <span className="ss-venue-refresh-status ss-venue-refresh-status--error">Couldn't update</span>
                                ) : null}
                            </span>
                            {!isMobile && discoveryInfo}
                        </div>

                        {!isMobile && stayPicker}
                        {!isMobile && sidebar ? (
                                <MascotPullRefresh
                                    ref={pullRefreshRef}
                                    enabled={false}
                                    showMascot={false}
                                    onRefresh={refetch}
                                    onStatusChange={setRefreshStatus}
                                    className="ss-venue-list"
                                >
                                    <LiveVenueList
                                        className="ss-mascot-ptr__scroller"
                                        virtuosoRef={sidebarVirtuosoRef}
                                        scrollParent={sidebar}
                                        venues={renderedVenues}
                                        stayMoment={staysActive ? stayMoment : null}
                                        comparedIds={comparedIds}
                                        onCompare={toggleCompare}
                                        showLoadMore={hasMoreVenues}
                                        onLoadMore={handleLoadMoreVenues}
                                        selectedVenue={pairedVenue}
                                        onVenueSelect={handleVenueSelect}
                                        highlightedVenueId={highlightedVenueId}
                                        onVenueHover={handleVenueHover}
                                        sunHorizons={sunHorizons}
                                        isNight={cityNight}
                                        isRain={cityRain}
                                        rainKind={cityRainAt}
                                        liveVenueFeatures={liveVenueFeatures}
                                        comfortKind={comfortSort ? listCondition : null}
                                        weather={weather}
                                        activeFilters={activeFilters}
                                        sunMomentsById={sunMomentsById}
                                        empty={listEmptyState}
                                    />
                                </MascotPullRefresh>
                        ) : null}
                        </>}
                    </aside>

                    {/* RIGHT: Map */}
                    <section className={`ss-map-area relative flex min-h-0 flex-1 flex-col ${mobileMapExpanded ? 'ss-map-area--expanded' : ''}`}>
                        <div
                            className="ss-map-container relative min-h-0 flex-1"
                            onPointerDownCapture={previewVenue ? startPreviewMapGesture : undefined}
                            onPointerMoveCapture={previewVenue ? movePreviewMapGesture : undefined}
                            onPointerUpCapture={endPreviewMapGesture}
                            onPointerCancelCapture={endPreviewMapGesture}
                        >
                            <MapErrorBoundary>
                                <Suspense fallback={<div className="ss-map-loading" role="status">Loading map…</div>}>
                                    <VenueMap
                                        ref={mapRef}
                                        venues={venues}
                                        onVenueSelect={handlePinSelect}
                                        selectedVenue={previewVenue ?? selectedVenue}
                                        coveredLeft={venuePanelOpen ? mapCoveredLeft(cardLayout) : 0}
                                        highlightedVenueId={highlightedVenueId}
                                        onVenueHover={handleVenueHover}
                                        filteredVenueIds={stableFilteredIds}
                                        focusVenues={sunnyMapIds ? listVenues : null}
                                        activeSunMoment={wantedSunMoments[0] ?? null}
                                        sunMomentsById={sunMomentsById}
                                        filterKey={mapFilterKey}
                                        liveVenueFeatures={liveVenueFeatures}
                                        weatherColorFn={getMarkerWeatherColor}
                                        skyKind={sunnyForecastKind}
                                        rainKind={cityRainAt}
                                        cozyWeatherActive={cozyWeatherActive}
                                        cozyFilterActive={cozyFilterActive}
                                        isNight={cityNight}
                                        nightMode={homeMode === 'after-dark'}
                                        isExpanded={mobileMapExpanded}
                                        searchedArea={areaBounds}
                                        onSearchArea={setAreaBounds}
                                        onCameraSettle={setEventCamera}
                                        weatherLayer={weatherLayer}
                                        onWeatherLayerChange={changeWeatherLayer}
                                        weatherLayerCovered={homeMapCovered({ chatOpen: isChatOpen, venueOpen: venueCardOpen, sheetExpanded,
                                            filtersOpen: mobileFilterOpen, reportOpen: reportId !== null, isMobile })}
                                        onWeatherLayerStatus={setWeatherLayerStatus}
                                        onWeatherLayerTime={setWeatherLayerTime}
                                    />
                                </Suspense>
                            </MapErrorBoundary>
                        </div>

                        {/* Zero-Results Filter Overlay — desktop only: on mobile the
                            bottom sheet already carries the card, and the map area
                            behind it is too occluded to centre a second copy in. */}
                        <AnimatePresence>
                            {!isMobile && filteredVenues.length === 0 && (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    className="ss-map-empty absolute inset-0 z-30 flex items-center justify-center bg-slate-900/30 pointer-events-none"
                                >
                                    {/* The card and its spring live in EmptyVenueState;
                                        the sidebar copy is the one that announces. */}
                                    <EmptyVenueState
                                        {...emptyCopy}
                                        onClearFilters={handleClearFilters}
                                        className="pointer-events-auto"
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Bottom-anchored map controls — clear of the collapsed venue sheet */}
                        <div className={`ss-home-locate-layer pointer-events-none absolute inset-x-0 z-50 ${previewVenue ? 'bottom-[calc(env(safe-area-inset-bottom)+310px)] lg:bottom-[230px]' : 'bottom-[calc(env(safe-area-inset-bottom)+90px)] lg:bottom-[46px]'}`}>
                            {/* Right column: Locate Me + Recenter + Sunny — Filters+TOD live in VenueMap */}
                            <div className="pointer-events-none absolute right-4 bottom-0 flex flex-col items-end gap-3">
                                {locateHint && (
                                    <div
                                        role="status"
                                        className="pointer-events-none max-w-[200px] rounded-pill bg-slate-900/85 px-3.5 py-2 text-secondary font-semibold text-white shadow-e2 ring-1 ring-inset ring-white/15"
                                    >
                                        {locateHint}
                                    </div>
                                )}
                                {/* One location button. If location is off or the user is
                                    outside Melbourne, it falls back to the Melbourne view. */}
                                <div className="ss-explore-locate pointer-events-auto flex flex-col overflow-hidden rounded-card border border-white/60 bg-white/90 shadow-e2 divide-y divide-slate-900/[0.07]">
                                    <motion.button
                                        type="button"
                                        className="flex h-11 w-11 min-h-11 min-w-11 items-center justify-center text-sky-700 transition-colors active:bg-slate-900/10 disabled:cursor-wait disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-600"
                                        whileTap={{ scale: 0.92 }}
                                        onClick={handleLocateMe}
                                        disabled={isLocating}
                                        aria-label="Locate Me"
                                        title="Locate Me"
                                        id="locate-me"
                                    >
                                        <Locate size={19} strokeWidth={2.25} className={isLocating ? 'animate-pulse' : undefined} />
                                    </motion.button>
                                </div>

                            </div>
                        </div>
                        <AnimatePresence mode="wait">
                            {previewVenue ? (
                                <MapVenuePreview
                                    key={previewVenue.id}
                                    venue={previewVenue}
                                    weather={weather}
                                    onOpen={handleVenueSelect}
                                    onClose={closePreview}
                                    mapExpanded={mobileMapExpanded}
                                />
                            ) : null}
                        </AnimatePresence>
                    </section>

                    {selectedVenue && !venueCardLowered && (
                        <VenueCard
                            key={selectedVenue.id}
                            panel={!isMobile}
                            venue={cardDetails.venue}
                            details={cardDetails}
                            stayMatch={staysActive ? rankedStays.find(v => v.id === selectedVenue.id) : null}
                            stayDate={selectedStayDate}
                            weather={weather}
                            liveVenueFeatures={selectedVenueLiveFeatures}
                            onClose={handleCloseCard}
                            onOpenSunReport={openSunReport}
                            onCenter={handleCenterOnMap}
                            cozyWeatherActive={cozyWeatherActive}
                            setShowOwnerDashboard={cardDetails.loading || cardDetails.error ? null : setShowOwnerDashboard}
                            setSelectedVenue={setSelectedVenue}
                            onSheetGesture={setVenueSheetDragging}
                        />
                    )}

                    <AnimatePresence>
                        {showOwnerDashboard && (
                            <Suspense fallback={null}>
                                <OwnerDashboard
                                    venue={cardDetails.venue}
                                    liveVenueFeatures={liveVenueFeatures}
                                    setLiveVenueFeatures={updateLiveVenueFeature}
                                    published={published}
                                    refreshReports={refreshReports}
                                    onClose={handleOwnerDashboardClose}
                                    onVenueUpdate={handleSelectedVenueUpdate}
                                />
                            </Suspense>
                        )}
                    </AnimatePresence>

                    <FilterSheet
                        isOpen={mobileFilterOpen}
                        onClose={closeMobileFilters}
                        activeFilters={activeFilters}
                        onToggleFilter={handleFilterToggle}
                        onClearAll={handleClearFilters}
                        canClear={canClear}
                        autoWeather={autoWeather}
                        onAutoWeather={setAutoWeather}
                        showReports={Object.keys(liveVenueFeatures).length > 0 || activeFilters.some(isLiveFilter)}
                        published={published}
                        customFilters={customFilters}
                        newCustomFilter={newFilter}
                        setNewCustomFilter={setNewFilter}
                        onAddCustomFilter={addCustomFilter}
                        resultCount={matchingCount}
                    />
                </main>

                {/* Hidden while Filters is open: the fixed bar sat on top of the
                    sheet's "Show N venues" button and swallowed the tap. */}
                {!mobileMapExpanded && !venueCardOpen && !mobileFilterOpen && (
                    <div className={`ss-home-sheet-peek ${homeMode === 'after-dark' ? 'ss-home-sheet-peek--after-dark' : ''}`}
                        role="region" aria-label={homeMode === 'after-dark' ? "Tonight's events" : 'Venues'}>
                    <motion.div
                        drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={0.12}
                        onPointerDown={() => { peekDragged.current = false; }}
                        onDragStart={() => { peekDragged.current = true; }}
                        onDragEnd={(_, { offset, velocity }) => { if (offset.y < -40 || velocity.y < -300) { setPreviewVenue(null); setMobileSheetState('expanded'); } }}
                        className={`ss-mobile-sheet-handle ${mobileSheetState === 'expanded' ? 'ss-mobile-sheet-handle--expanded' : ''}`}
                        onClick={() => { if (peekDragged.current) { peekDragged.current = false; return; } setPreviewVenue(null); setMobileSheetState(prev => prev === 'expanded' ? 'peek' : 'expanded'); }}
                    >
                        <div className="ss-mobile-sheet-grab" />
                        {/* While Rain or Wind is on the peek is one slim line; the rest is a tap away in the list. */}
                        <HomeSheetSummary mode={homeMode} onModeChange={handleHomeMode} count={homeCount} clause={homeClause?.text} clauseIcon={homeClause?.icon}
                            slim={weatherMapOpen} onExpand={() => { setPreviewVenue(null); setMobileSheetState('expanded'); }} />
                        {!weatherMapOpen && <>
                            {areaBounds && homeMode === 'sun' ? showAllAction() : null}
                            {homeMode === 'sun' && ENABLE_MANUAL_VENUE_REFRESH && <VenueRefreshButton onRefresh={requestRefresh} isRefreshing={isRefreshing} />}
                            {homeMode === 'after-dark' ? <p className="ss-home-night-source">Events within 3 km · Events from Ticketmaster</p> : discoveryInfo}
                            <HomeDemoLinks />
                        </>}
                    </motion.div>
                    </div>
                )}

                {showHomeSunny({ chatOpen: isChatOpen, venueOpen: isMobile && venueCardOpen, sheetExpanded, isMobile, filtersOpen: mobileFilterOpen }) && (
                    <div className="ss-home-sunny-row">
                        <button ref={sunnyTriggerRef} type="button" className="ss-home-sunny-fab" onClick={toggleChat} aria-label="Ask Sunny">
                            <img src={mascotLogoImg} alt="" width={44} height={44} /><span>Ask Sunny</span>
                        </button>
                        <WeatherMapKey view={weatherKey} startOpen={!isMobile} />
                    </div>
                )}

                <AnimatePresence>
                    {sheetExpanded && (
                        <>
                            <motion.div
                                {...backdropMotionProps}
                                onClick={() => setMobileSheetState('peek')}
                                className="ss-mobile-sheet-backdrop"
                            />
                            <motion.div
                                {...sheetMotionProps}
                                className={sheetClassName}
                                role="region" aria-label={homeMode === 'after-dark' ? "Tonight's events list" : 'Venue list'}
                                data-sheet-dragging={sheetDragging ? '1' : '0'}
                                data-sheet-will-change={sheetDrag.willChange}
                                data-sheet-backdrop={sheetDrag.backdropFilter}
                            >
                                <div className="ss-mobile-sheet-head">
                                    <div className="ss-mobile-sheet-grab" />
                                    <HomeSheetSummary mode={homeMode} onModeChange={handleHomeMode} count={homeCount} clause={homeClause?.text} clauseIcon={homeClause?.icon} />
                                    {homeMode === 'sun' && <>
                                        <span id="home-list-context" className="sr-only">{experienceContext}. {dataLabel}</span>
                                        {areaBounds ? showAllAction() : null}
                                        {ENABLE_MANUAL_VENUE_REFRESH && <VenueRefreshButton onRefresh={requestRefresh} isRefreshing={isRefreshing} />}
                                        {isRefreshing ? <p className="ss-venue-refresh-status">Updating…</p> : refreshFailureVisible(refreshStatus) ? <p className="ss-venue-refresh-status ss-venue-refresh-status--error">Couldn't update</p> : null}
                                    </>}
                                    <HomeDemoLinks className="ss-home-demo-links--head" />
                                </div>
                                {homeMode === 'after-dark' ? afterDarkPanel : <>
                                <div className="ss-home-list-chips ss-swipe-row" onPointerDownCapture={e => e.stopPropagation()}>
                                    {!staysActive && <span className="ss-explore-sort">{comfortSort ? <><ClayIcon name={listCondition === 'hot' ? 'shaded' : 'indoor-warmth'} size={22} />{comfortSort}</> : <><ClayIcon name="sun" size={22} />Sunniest first</>}</span>}
                                    {experienceFinder}
                                    <QuickFilterChips activeFilters={activeFilters} onToggle={handleFilterToggle} onClear={handleClearFilters}
                                        showClear={canClear} />
                                </div>
                                {stayPicker}
                                    <MascotPullRefresh
                                        ref={pullRefreshRef}
                                        enabled
                                        showMascot
                                        onRefresh={refetch}
                                        onStatusChange={setRefreshStatus}
                                        className="ss-mobile-sheet-list"
                                    >
                                        <LiveVenueList
                                            className="ss-mascot-ptr__scroller"
                                            virtuosoRef={mobileVirtuosoRef}
                                            onPointerDownCapture={stopSheetPointer}
                                            safeAreaFooter
                                            venues={renderedVenues}
                                        stayMoment={staysActive ? stayMoment : null}
                                        comparedIds={comparedIds}
                                        onCompare={toggleCompare}
                                            showLoadMore={hasMoreVenues}
                                            onLoadMore={handleLoadMoreVenues}
                                            selectedVenue={pairedVenue}
                                            onVenueSelect={handleVenueSelect}
                                            highlightedVenueId={highlightedVenueId}
                                            onVenueHover={handleVenueHover}
                                            sunHorizons={sunHorizons}
                                            isNight={cityNight}
                                            isRain={cityRain}
                                            rainKind={cityRainAt}
                                            liveVenueFeatures={liveVenueFeatures}
                                            comfortKind={comfortSort ? listCondition : null}
                                            weather={weather}
                                            activeFilters={activeFilters}
                                            sunMomentsById={sunMomentsById}
                                            empty={listEmptyState}
                                        />
                                    </MascotPullRefresh>
                                </>}
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>

                {staysActive && compareOpen && comparisonVenues.length > 0 && <StayComparison venues={comparisonVenues} moment={stayMoment} onClose={closeStayComparison} returnFocusRef={compareTriggerRef} />}
                <ChatWidget
                    isOpen={isChatOpen}
                    onClose={closeChat}
                    returnFocusRef={sunnyTriggerRef}
                    weather={weather}
                    selectedVenue={cardDetails.venue}
                    onSetFilters={handleSunnySetFilters}
                    venues={venues}
                    sunMomentsById={sunMomentsById}
                    onOpenVenue={handleChatOpenVenue}
                    onFindWheelchair={handleFindWheelchair}
                    onFindDogFriendly={handleFindDogFriendly}
                    onFindSmoking={handleFindSmoking}
                    onSurpriseMe={handleSurpriseMe}
                    onShowOnMap={handleShowOnMap}
                    onFindFamily={handleFindFamily}
                    onFindBusiness={handleFindBusiness}
                    onFindSunny={handleFindSunny}
                    onFindRooftop={handleFindRooftop}
                    onFindIndoor={handleFindIndoor}
                    onFindWindSheltered={handleFindWindSheltered}
                />

                <motion.div
                    initial={{ y: 100, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ duration: 0.6, delay: 0.6 }}
                    className={`ss-footer-badge ${venueCardOpen ? 'hidden' : ''}`}
                >
                    <img src={fireIconImg} alt="" className="ss-footer-badge-icon" />
                    SunStay preview · {venues.length} listings
                </motion.div>
            </div>
            {reportId !== null && (
                <Suspense fallback={null}>
                    <HotelSunReport key={reportId} venue={reportDetails.venue} date={reportDate} onDateChange={changeSunReportDate}
                        loading={reportDetails.loading || (!reportBrief && (!venueLookupStarted || venuesLoading))}
                        onRetry={reportDetails.error ? reportDetails.retry : null} onClose={closeSunReport} />
                </Suspense>
            )}
        </MicroclimateReadingsProvider>
    );
};

// <AppContent /> is constructed here, so MicroclimateProvider's own state
// updates (viewport bbox, slider scrub) reuse the same element and React skips
// re-rendering the tree. Only components reading a microclimate value update.
const App = () => (
    <>
        <WeatherProvider>
            <MicroclimateProvider>
                <AppErrorBoundary>
                    <AppContent />
                </AppErrorBoundary>
            </MicroclimateProvider>
        </WeatherProvider>
        {/* Outside the providers: the offline boundary watches the connection
            itself and must not depend on weather or microclimate state. */}
        <NetworkErrorModal />
    </>
);

export default App;
