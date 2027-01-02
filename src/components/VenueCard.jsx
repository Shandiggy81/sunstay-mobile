import { venueSourceNote } from '../utils/venueSource';
import { footerPrimaryAction, websiteHostLabel } from '../utils/venueFooterActions.js';
import React, { memo, useState, useMemo, useRef, useId, useLayoutEffect, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, useDragControls, useMotionValue, useTransform, useSpring } from 'framer-motion';
import { X, Globe, Navigation, ExternalLink } from 'lucide-react';
import VenueDetailErrorBoundary from './VenueDetailErrorBoundary';
import ForecastErrorBoundary from './common/ForecastErrorBoundary';
import VenueAnswer from './VenueAnswer.jsx';
import DaySun from './DaySun.jsx';
import WindToday from './WindToday.jsx';
import RoomSunCard from './RoomSunCard';
import { BuildingPicture } from './BuildingSunPlan.jsx';
import StayBuildingSun from './StayBuildingSun.jsx';
import { buildingSunView, stayBuildingSunDay } from '../utils/buildingSunPlan.js';
import { stayAnswer } from '../utils/stayAnswer.js';
import { stayRoomTypesDisplay } from '../utils/stayRoomTypes.js';
import SunMomentsPanel from './SunMomentsPanel.jsx';
import CafeSunSection, { CafeSunMonths, CafeSunFacts } from './CafeSunSection.jsx';
import { useVenueSunProfile } from '../hooks/useVenueSunProfile';
import { cafeCardTiles, isCafeVenue, venueSunCardTiles } from '../utils/cafeCardTiles.js';
import { SUN_CARD_TYPES, venueSunCardType } from '../utils/venueSunCardType.js';
import { cardSunWindows, forecastForSunWindows, rainDuringSun, roundedSunDay } from '../utils/sunWindowsCard.js';
import { outdoorSunDay, roomsBySunToday, sunMomentsFromDay } from '../utils/sunMoments.js';
import { outdoorSunSummary } from '../utils/outdoorSunSummary.js';
import { DEFAULT_TIME_ZONE, venueLocalDate } from '../utils/balconySunEngine.js';
import { cardSunSentence, outsideToday, shadeByHour, venueDayWind } from '../utils/outsideToday.js';
import { clayScene, plainScene, sceneInputs } from '../utils/clayScene.js';
import { dayModelSun } from '../utils/dayGraph.js';
import { melbourneMinutesNow, skyMinutes } from '../utils/todMinutes.js';
import { windChip } from '../utils/venueConditionChips.js';
import { goodTimes, windTodayChart, windTodayInputs } from '../utils/windToday.js';
import { bestGlance, listedComforts } from '../utils/venueGlance.js';
import { outsideAnswer } from '../utils/venueAnswer.js';
import ClayIcon from './common/ClayIcon';
import {
  AboutAndHours,
  VenueSourceNote,
  PartnerExtrasSection,
  HourByHour,
  TodaysSun,
  VenueToolbar,
  VenueInfoHeader,
  VenueOfferingsList,
  VenueSunNow,
  VenueWeatherNow,
  VenueSunCaption,
  ListingActions,
  AccessSection,
  AreaRulesSection,
  MenuSection,
  SECTION_TITLE,
} from './VenueCardSections';
import VenuePicture from './VenuePicture.jsx';
import ClayScene from './ClayScene.jsx';
import ConditionCards from './ConditionCards.jsx';
import { HappyHourSection, ListedComforts, LiveAreaUpdates, VenueGlance } from './VenueGlance.jsx';
import { useOpenAQ } from '../hooks/useOpenAQ';
import { useTomorrowRain } from '../hooks/useTomorrowRain';
import { useDeferredForecastReady } from '../hooks/useDeferredForecastReady';
import { checkIsAccommodation } from '../utils/accommodation';
import { useWeather } from '../context/WeatherContext';
import { useMicroclimateActions, useMicroclimateState } from '../context/MicroclimateContext';
import { formatReadingTime, lookupMicroclimateEntry, readMicroclimate, resolveSunFraction } from '../utils/microclimate';
import { useScoreNow } from '../hooks/useCafeRowSun.js';
import { formatHour } from '../utils/sunForecastState';
import { canUsePointerTilt } from '../utils/canUsePointerTilt';
import { resolveOverviewScore } from '../utils/resolveOverviewScore';
import { errorBoundaryRemountKey, resetVenueDetailScroller, venueOverlayPresenceKey } from '../utils/venueDetailTabs';
import { venueStatTiles } from '../utils/venueStatTiles.js';
import { AFTER_DARK, sunCondition } from '../utils/sunCondition.js';
import { venueCardSunSection } from '../utils/venueCardSunFlow.js';
import { canShowHotelSunReport } from '../utils/hotelSunReportRoute.js';
import { hourlyStrip, isNightAt, sunSentence, venueFeelsLike, venueSunForecast } from '../utils/venueSun';
import { skyNow } from '../utils/skyNow.js';
import { venueAccessFacts } from '../utils/venueAccess.js';
import { detailsWaitLine } from '../utils/venueDetailsWait.js';
import { venueShareMessage, venueShareUrl } from '../utils/venueLink.js';
import { usePublicAccessibleToilet } from '../hooks/usePublicAccessibleToilet.js';
import { usePartnerTools } from '../hooks/usePartnerTools.js';
import { areaRuleLines, menuView, outdoorChips, partnerClock, upcomingPartnerEvents, withPartnerAccess } from '../utils/partnerTools.js';
import { offeringsBesideCafeFacts, venueOfferings } from '../utils/venueOfferings';
import { tonightFeel } from '../utils/tonightFeel.js';
import { sunSourceConfidence } from '../utils/sunSourceConfidence.js';
import { getBadgeDisplayText, getBadgeState } from '../utils/dataBadgeState.js';
import { keyAmenities } from '../utils/venueAmenities';
import { venuePerfectFor } from '../utils/venuePerfectFor.js';
import { venueHoursView, verifiedHappyHour } from '../utils/venueHours';
import { ESPY_HOURS_URL, venueVisitHours, visitSunDay } from '../utils/venueVisitHours.js';
import { venueTypeLabel } from '../utils/venueTypeLabel';

// The header with the name and sun line takes over as the white panel reaches the buttons on the picture.
const compactHeaderAt = picture => (picture ? picture.offsetHeight - 80 : 0);

const finite = (value) => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

const RoomIntelligencePanel = ({ roomIntelligence }) => {
  if (!roomIntelligence) return null;
  const items = [
    roomIntelligence.sunriseView && { icon: 'morning-sun', label: 'Sunrise view' },
    roomIntelligence.floorLevel && { icon: 'hotel-views', label: `Floor ${roomIntelligence.floorLevel}` },
    roomIntelligence.poolAccess && { icon: 'beach', label: 'Pool access' },
    roomIntelligence.balcony && { icon: 'rooftop-terrace', label: 'Private balcony' },
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-2.5">
      {items.map((item) => (
        <li key={item.label} className="flex min-w-0 items-center gap-2.5">
          <ClayIcon name={item.icon} size={32} />
          <span className="min-w-0 [overflow-wrap:anywhere] text-body font-semibold text-slate-700">{item.label}</span>
        </li>
      ))}
    </ul>
  );
};

function resolveVenueWebsiteUrl(venue) {
  const raw = venue?.official_website_url || venue?.website_url || venue?.website || venue?.url;
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  return url || null;
}

// Share sheet when the browser has one, else copy the website link.
function useVenueShare(venue) {
  const [shareLabel, setShareLabel] = useState('Share');
  const copiedTimerRef = useRef(null);
  const websiteUrl = resolveVenueWebsiteUrl(venue);

  useEffect(() => () => {
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
  }, []);

  // Share SunStay's own link to this venue (?venue=<id>), so the person it's
  // sent to lands on the venue in SunStay, not on the venue's website.
  const venueId = venue?.id;
  const share = useCallback(async () => {
    if (venueId == null || typeof window === 'undefined') return;
    const url = venueShareUrl(window.location.href, venueId);
    const { title, text } = venueShareMessage(venue);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text, url });
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(url);
        setShareLabel('Link copied');
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setShareLabel('Share'), 2000);
      }
    } catch {
      // Soft fail when clipboard is unavailable.
    }
  }, [venueId, venue]);

  return { share, shareLabel, canShare: venueId != null, websiteUrl };
}

// Saved venues live on this device only; there is no account to sync them to.
const SAVED_KEY = 'ss-saved-venues';
function readSaved() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SAVED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
function useSavedVenue(venueId) {
  const id = venueId == null ? null : String(venueId);
  const [saved, setSaved] = useState(() => (id ? readSaved().includes(id) : false));
  useEffect(() => { setSaved(id ? readSaved().includes(id) : false); }, [id]);
  const toggle = useCallback(() => {
    if (!id) return;
    const list = readSaved().filter((v) => v !== id);
    const next = !saved;
    if (next) list.push(id);
    try { window.localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
    setSaved(next);
  }, [id, saved]);
  return [saved, toggle];
}

// Re-read the forecast each minute so "now" moves along the bar.
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 60_000 - Date.now() % 60_000);
    };
    // Align with real minute boundaries, including the 11pm evening cutoff.
    timer = setTimeout(tick, 60_000 - Date.now() % 60_000);
    return () => clearTimeout(timer);
  }, []);
  return now;
}

function VenueCardFooterActions({ venue, canNavigate, share }) {
  const captionId = useId();
  const directionsUrl = canNavigate
    ? `https://www.google.com/maps/dir/?api=1&destination=${Number(venue?.lat)},${Number(venue?.lng)}` : null;
  if (footerPrimaryAction({ venue, websiteUrl: share.websiteUrl }) === 'website') {
    return <div className="ss-venue-stay-footer-actions">
      {directionsUrl ? <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="ss-action ss-action--tertiary"><Navigation size={18} aria-hidden="true" />Get directions<ExternalLink size={16} aria-hidden="true" /></a>
        : <button type="button" disabled className="ss-action ss-action--tertiary" aria-label="Get directions unavailable"><Navigation size={18} aria-hidden="true" />Get directions<ExternalLink size={16} aria-hidden="true" /></button>}
      <a href={share.websiteUrl} target="_blank" rel="noopener noreferrer" className="ss-action ss-action--primary" aria-describedby={captionId}><Globe size={18} aria-hidden="true" />Visit property website<ExternalLink size={16} aria-hidden="true" /></a>
      <p id={captionId}>Opens {websiteHostLabel(share.websiteUrl)}</p>
    </div>;
  }
  return <div className="ss-venue-footer-actions">
    {share.websiteUrl ? <a href={share.websiteUrl} target="_blank" rel="noopener noreferrer" className="ss-action ss-action--secondary"><Globe size={18} aria-hidden="true" />Website</a> : null}
    {directionsUrl ? <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="ss-venue-directions ss-action ss-action--primary" aria-label="Get directions"><Navigation size={18} aria-hidden="true" />Get directions</a>
      : <button type="button" disabled className="ss-venue-directions ss-action ss-action--primary" aria-label="Get directions unavailable"><Navigation size={18} aria-hidden="true" />Get directions</button>}
  </div>;
}

// ── Main VenueCard ────────────────────────────────────────────
// `preview`: the partner preview's guest view. The same card, drawn as a region
// inside that panel instead of a modal sheet: no focus grab or return, no
// backdrop, drag, tilt or slide-in, and no Escape/Tab handling of its own.
// `panel`: on a computer, a region between the list and the map. They stay in use, so focus isn't
// trapped and nothing covers them; Escape closes the panel from anywhere no other layer has it.
function VenueCard({ venue, details, weather, onClose, onCenter, onOpenSunReport, setShowOwnerDashboard, setSelectedVenue, liveVenueFeatures, onSheetGesture, stayMatch, stayDate, preview = false, panel: docked = false }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [allSidesOpen, setAllSidesOpen] = useState(false);
  // The hour picked on another date's slider. Today's hour is the whole app's.
  const [dateHour, setDateHour] = useState(null);
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(false);
  const scrollerRef = useRef(null);
  const dialogRef = useRef(null);
  const compactCloseRef = useRef(null);
  const openerRef = useRef(null);
  const returnFocusFrame = useRef(null);
  const now = useMinuteClock();
  // Section ids are per card, so the partner preview's guest view (a second
  // card on the page) labels its own sections, not this card's.
  const sectionId = useId();
  const headingIds = { stay: `${sectionId}-stay`, moments: `${sectionId}-moments`, goodToKnow: `${sectionId}-good-to-know` };
  const isReadyToFetch = useDeferredForecastReady(moreOpen, venue?.id ?? '');
  const auxEnabled = moreOpen && isReadyToFetch;

  useLayoutEffect(() => {
    setMoreOpen(false);
    compactRef.current = false;
    setCompact(false);
    resetVenueDetailScroller(scrollerRef.current);
  }, [venue?.id]);

  useLayoutEffect(() => {
    if (preview) return undefined;
    cancelAnimationFrame(returnFocusFrame.current);
    if (!openerRef.current) openerRef.current = document.activeElement;
    const panel = dialogRef.current;
    scrollerRef.current?.querySelector('[aria-label="Close venue details"]')?.focus({ preventScroll: true });
    return () => {
      // Around a panel the list and map are in use: only give focus back if the panel has it.
      if (panel?.hasAttribute('data-venue-dock') && !panel.contains(document.activeElement) && document.activeElement !== document.body) return;
      // The list collapses when a venue opens, so its row may no longer be visible.
      // Wait for that render before returning to the opener or the list handle.
      returnFocusFrame.current = requestAnimationFrame(() => {
        if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(element => element !== panel)) return;
        // Another venue has taken the panel over.
        if (document.querySelector('[data-venue-dock]')) return;
        const canFocus = element => element instanceof HTMLElement && element.isConnected && element.tabIndex >= 0 && !element.disabled && !element.closest('[inert]') && element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
        const previous = openerRef.current;
        // An exiting mobile list row can still be mounted during its animation.
        const opener = !previous?.closest('.ss-mobile-sheet') && canFocus(previous) ? previous
          : [...document.querySelectorAll('.ss-home-summary-copy'), document.querySelector('.ss-map-first-search-pill input')].find(canFocus);
        opener?.focus({ preventScroll: true });
      });
    };
  }, []);

  const handleDialogKeyDown = event => {
    // Sun Report and partner preview are separate, portalled dialogs.
    if (event.defaultPrevented || !dialogRef.current?.contains(event.target)) return;
    if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
    if (event.key !== 'Tab' || docked) return;
    const controls = [...dialogRef.current.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
      .filter(element => element.tabIndex >= 0 && !element.disabled && !element.closest('[aria-hidden="true"], [inert]') && element.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };

  useEffect(() => {
    if (!docked) return undefined;
    // Looked at before any other handler runs, so one press closes one layer.
    let free = false;
    const look = (event) => {
      if (event.key !== 'Escape') return;
      free = !event.target.closest?.('input, textarea, select') && ![...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')]
        .some(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
    };
    const close = (event) => { if (event.key === 'Escape' && free && !event.defaultPrevented) onClose(); };
    window.addEventListener('keydown', look, true);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('keydown', look, true); window.removeEventListener('keydown', close); };
  }, [docked, onClose]);

  // The match can arrive before the venue's own rooms, when no room is marked yet.
  const matchShown = Boolean(stayMatch?.bestRoom && venue?.roomTypes?.includes?.(stayMatch.bestRoom));
  useEffect(() => {
    if (!matchShown) return;
    const frame = requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      const target = scroller?.querySelector('[data-matching-room="true"]');
      // Just under the header, which is showing by then.
      if (target) scroller.scrollTo({ top: scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 80,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [venue?.id, stayMatch?.bestRoom, matchShown]);

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const show = scroller.scrollTop > compactHeaderAt(scroller.querySelector('[data-venue-picture]'));
    if (show !== compactRef.current) {
      compactRef.current = show;
      setCompact(show);
    }
  }, []);

  // Turning the phone changes the picture's height, not the scroll position.
  useEffect(() => {
    window.addEventListener('resize', handleScroll);
    return () => window.removeEventListener('resize', handleScroll);
  }, [handleScroll]);

  useLayoutEffect(() => {
    if (compact && document.activeElement?.closest('.ss-venue-toolbar')) compactCloseRef.current?.focus({ preventScroll: true });
    else if (!compact && document.activeElement === compactCloseRef.current) scrollerRef.current?.querySelector('[aria-label="Close venue details"]')?.focus({ preventScroll: true });
  }, [compact]);

  // Server-side microclimate for this venue, read at the time-of-day slider's
  // position. Same `venues_in_bbox` row, `todMinutes` and score clock the map
  // markers and the list use, so the card score cannot drift from the pin or the list.
  const { todMinutes, byId: microById } = useMicroclimateState();
  const scoreNow = useScoreNow();
  // Stale rows are already gone from `byId` for every surface (useVenuesInBbox),
  // so the card never calls an old reading live, and never drops one alone.
  const microclimateEntry = useMemo(() => lookupMicroclimateEntry(microById, venue?.id), [microById, venue?.id]);
  const microclimate = useMemo(() => readMicroclimate(microclimateEntry, todMinutes, new Date(scoreNow)), [microclimateEntry, todMinutes, scoreNow]);
  const microclimateAtLabel = useMemo(() => formatReadingTime(todMinutes), [todMinutes]);

  const dragControls = useDragControls();
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [4, -4]), { stiffness: 200, damping: 25 });
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-4, 4]), { stiffness: 200, damping: 25 });
  const cardRectRef = useRef(null);
  const enableTilt = useMemo(() => !preview && !docked && canUsePointerTilt(), [preview, docked]);
  function handlePointerEnter(e) {
    if (!enableTilt) return;
    cardRectRef.current = e.currentTarget.getBoundingClientRect();
  }
  function handlePointerMove(e) {
    const rect = cardRectRef.current;
    if (!enableTilt || !rect) return;
    mouseX.set((e.clientX - rect.left) / rect.width - 0.5);
    mouseY.set((e.clientY - rect.top) / rect.height - 0.5);
  }
  function handlePointerLeave() {
    if (!enableTilt) return;
    cardRectRef.current = null;
    mouseX.set(0);
    mouseY.set(0);
  }

  const {
    weather: contextWeather,
    loading: weatherLoading,
    error: weatherError,
    unavailable: weatherUnavailableFlag,
    getSunScoreResult,
    fetchedAt: weatherFetchedAt,
  } = useWeather();
  // These controls share one selection with the map and list. Null follows the clock.
  const { setTodMinutes: selectOutsideMinutes } = useMicroclimateActions();
  const weatherData = contextWeather ?? weather ?? null;
  const weatherUnavailable = Boolean(
    weatherUnavailableFlag || weatherError || weatherData?.unavailable || weatherData?.source === 'demo',
  );
  // Demo or failed weather must not be drawn as a real forecast.
  const liveWeather = weatherUnavailable ? null : weatherData;

  const safeVenue = venue || {};
  const { lat, lng, vibe, suburb } = safeVenue;
  const shielding = safeVenue.shielding && typeof safeVenue.shielding === 'object' ? safeVenue.shielding : null;
  const displayName = venue?.venueName ?? venue?.name ?? venue?.title ?? 'Unnamed venue';
  const subtitle = useMemo(() => {
    const vibeText = Array.isArray(vibe) ? vibe.filter(Boolean).join(', ') : vibe;
    const type = venueTypeLabel(safeVenue.typeLabel || vibeText);
    return [type, String(suburb ?? '').trim()].filter(Boolean).join(' · ');
  }, [safeVenue.typeLabel, vibe, suburb]);
  const address = String(venue?.address ?? venue?.full_street_address ?? '').trim() || null;
  const mapsUrl = address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
  const hasValidCoordinates = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
    && Number(lat) >= -90 && Number(lat) <= 90 && Number(lng) >= -180 && Number(lng) <= 180;
  const isHotelOrStay = checkIsAccommodation(venue);

  const share = useVenueShare(safeVenue);
  const [saved, toggleSaved] = useSavedVenue(venue?.id);

  const overviewScore = resolveOverviewScore({
    loading: weatherLoading,
    getSunScoreResult,
    venue,
    microclimateEntry,
    todMinutes,
    now: new Date(scoreNow),
  });
  const score = overviewScore.score;
  const venueTimeZone = venue?.timeZone ?? venue?.timezone ?? DEFAULT_TIME_ZONE;
  let todayKey = null;
  try { todayKey = venueLocalDate(now, venueTimeZone); } catch { /* bad time zone: no section */ }
  const candidateSkyline = microclimateEntry?.skylinePilot;
  const skylinePilot = candidateSkyline?.date === todayKey ? candidateSkyline : null;

  // One sun forecast for the stat row, "Today's sun", its bar, the hourly
  // strip and the sunset tile.
  const forecast = useMemo(
    () => venueSunForecast({
      venue: { lat: finite(lat), lng: finite(lng), timeZone: venueTimeZone, obstacle_height: venue?.obstacle_height, obstacle_distance: venue?.obstacle_distance },
      weather: liveWeather,
      now,
    }),
    [lat, lng, venueTimeZone, venue?.obstacle_height, venue?.obstacle_distance, liveWeather, now],
  );
  const hours = useMemo(() => hourlyStrip(liveWeather, { now, forecast, timeZone: venueTimeZone }), [liveWeather, now, forecast, venueTimeZone]);
  const tonight = useMemo(() => tonightFeel({ venue, weather: liveWeather, now }), [venue, liveWeather, now]);
  const sentence = sunSentence(forecast);
  // The sky now (rain in the reading, rain likely, cloud), worded the same on every part of the card.
  const skyNowView = skyNow(forecast);
  // Sun down at the chosen time (the scrubber, like the list): the header says "After dark" even without a forecast.
  const skyAtMinutes = skyMinutes(todMinutes, melbourneMinutesNow(now));
  const nightAtScoreTime = isNightAt(forecast, skyAtMinutes);
  const publicToilet = usePublicAccessibleToilet(venue);

  // Sheltered feels-like and wind remain the same values as the list.
  const feelsLike = venueFeelsLike(venue, liveWeather, microclimateEntry);
  const rainChance = finite(liveWeather?.precipProbability);
  const uvIndex = finite(liveWeather?.uvi ?? liveWeather?.uvIndex);

  const { aqLabel, pm25 } = useOpenAQ(lat, lng, { enabled: auxEnabled });
  const { rainArrivalMins, rainArrivalLabel } = useTomorrowRain(lat, lng, { enabled: auxEnabled });

  const offerings = useMemo(() => venueOfferings(venue), [venue]);
  const amenities = useMemo(() => keyAmenities(venue), [venue]);
  // Right-now area updates, already limited to the ones still running (useVenueFeatures).
  const liveUpdates = venue?.id ? liveVenueFeatures?.[venue.id]?.areaUpdates ?? [] : [];

  // Room details come from the venue itself, never from a lookup by name:
  // a name match can attach another venue's rooms.
  const roomIntelligence = venue?.roomIntelligence;
  const roomTypes = Array.isArray(venue?.roomTypes) ? venue.roomTypes : [];
  const showStay = isHotelOrStay && (roomIntelligence || roomTypes.length > 0);
  // Today's roomTypes are modelled facade sides, so the section names sides, not rooms.
  const stayDisplay = roomTypes.length > 0 ? stayRoomTypesDisplay(venue) : null;
  // Bars, cafes and other outdoor venues: today's sun from the buildings
  // around them (stored horizon) plus today's forecast sky.
  const { horizon: storedHorizon, geometryConfidence } = useVenueSunProfile(showStay ? null : venue?.id);
  const sunHorizon = skylinePilot?.horizon ?? storedHorizon;
  // Cafés get the café sun card, whose windows are rounded to whole minutes
  // so the stat row, the sentence and the headline all show the same total.
  const isCafe = !showStay && isCafeVenue(venue);
  // Rooftops, beer gardens and courtyards named in the venue's own label keep the
  // sun moments, under their own headline, best-for copy and tiles (brief stage 5).
  const outdoorCardType = showStay || isCafe ? null : venueSunCardType(venue);
  const selectedStayDate = stayDate ?? stayMatch?.daily?.date ?? null;
  const roomSunDate = selectedStayDate ?? todayKey;
  const isOtherDate = showStay && roomSunDate !== todayKey;
  const stayDay = useMemo(() => (showStay && roomSunDate
    ? stayBuildingSunDay({ venue, rooms: venue.roomTypes, date: roomSunDate, display: stayRoomTypesDisplay(venue) })
    : null), [showStay, roomSunDate, venue]);
  // Recomputed when the venue's day changes, not every minute.
  const outdoorDay = useMemo(() => {
    if (skylinePilot) return skylinePilot.daily;
    const day = sunHorizon && todayKey ? outdoorSunDay({ lat, lng, horizon: sunHorizon, date: todayKey, timeZone: venueTimeZone }) : null;
    return day && isCafe ? roundedSunDay(day) : day;
  }, [skylinePilot, sunHorizon, lat, lng, todayKey, venueTimeZone, isCafe]);
  const outdoorMoments = useMemo(
    () => (outdoorDay ? sunMomentsFromDay({ daily: outdoorDay, forecast, timeZone: venueTimeZone }) : null),
    [outdoorDay, forecast, venueTimeZone],
  );
  const sunSection = venueCardSunSection({ showStay, outdoorDay, outdoorMoments, cafe: isCafe });
  // With sun moments on screen, the stat row and sentence read the same
  // building-shaded windows as the moments' total, not the open-sky forecast.
  const outdoorSummary = sunSection === 'moments' || sunSection === 'cafe'
    ? outdoorSunSummary({ daily: outdoorDay, forecast, now, timeZone: venueTimeZone })
    : null;
  // Partner preview data (this device only) fills in what the listing lacks, labelled as such.
  const { tools: partnerTools } = usePartnerTools(venue?.id);
  const verifiedHH = verifiedHappyHour(venue);
  const happyHour = verifiedHH ?? partnerTools?.happyHour ?? null;
  const partnerClockNow = partnerClock(now, venueTimeZone);
  const partnerEvents = upcomingPartnerEvents(partnerTools?.events, partnerClockNow);
  const partnerOutdoor = outdoorChips(partnerTools?.outdoor);
  const partnerAreaRules = areaRuleLines(partnerTools?.areas);
  const partnerMenu = menuView(partnerTools?.menu);
  const visitHours = venueVisitHours(venue, now);
  const hoursView = visitHours?.note
    ? { verified: true, text: visitHours.note, sourceUrl: ESPY_HOURS_URL }
    : venueHoursView(venue);
  const description = [venue?.venue_description, venue?.description, venue?.about]
    .find((d) => typeof d === 'string' && d.trim())?.trim() ?? null;

  const statTiles = venueStatTiles({ venue, microclimate: microclimateEntry, weather: liveWeather, forecast, feelsLike, sunNow: outdoorSummary });
  // Sun and wind together: the sky from this card's forecast, the venue's own
  // shade and the day's wind rows, lined up by local hour (utils/outsideToday.js).
  // The wind section uses the day model on every card, including stays.
  const dayWind = useMemo(
    () => venueDayWind({ weather: liveWeather, venue, microclimate: microclimateEntry, dayKey: todayKey, timeZone: venueTimeZone }),
    [liveWeather, todayKey, venueTimeZone, venue, microclimateEntry],
  );
  const windNow = liveWeather ? windChip(venue, liveWeather, microclimateEntry) : null;
  const dayModel = dayWind ? outsideToday({
    forecast,
    shade: shadeByHour({ windows: outdoorDay?.windows ?? null, curve: microclimateEntry?.sun_hour_fraction ?? null, timeZone: venueTimeZone }),
    windRows: dayWind.rows,
    // What the tiles show for this moment, so "now" cannot disagree with them.
    live: { sunKind: (outdoorSummary ?? forecast.now)?.kind ?? null, rain: skyNowView?.rain ?? null, sunFraction: resolveSunFraction(microclimateEntry, null), windKmh: windNow?.kmh ?? null, feelsLike, windFrom: dayWind.direction, windSource: dayWind.factor?.source ?? null },
    selectedMinutes: todMinutes,
  }) : null;
  // The day model and visit hours are rebuilt on every render (each slider
  // move), so key the suggestions by what they're made from: the venue, the
  // minute and the hot hours.
  const heatHours = dayModel?.extremeHeatHours;
  const heatKey = heatHours?.join(',') ?? '';
  const suggestionDay = useMemo(
    () => visitSunDay(outdoorDay, visitHours, now, heatHours),
    [outdoorDay, venue?.id, now, heatKey],
  );
  const suggestionMoments = useMemo(() => (suggestionDay === outdoorDay ? outdoorMoments
    : (suggestionDay ? sunMomentsFromDay({ daily: suggestionDay, forecast, timeZone: venueTimeZone }) : null)),
  [suggestionDay, outdoorDay, outdoorMoments, forecast, venueTimeZone]);
  const windInputs = useMemo(
    () => windTodayInputs({ dayWind, windNow, feelsLike, venue }),
    [dayWind, windNow?.kmh, feelsLike, venue],
  );
  const windSection = dayModel && windInputs ? {
    model: dayModel, ...windInputs, onSelectMinutes: selectOutsideMinutes, visitHours,
  } : null;
  const outside = showStay ? null : dayModel;
  const scene = useMemo(() => outside ? clayScene(outside, sceneInputs({
    venue, lat, lng, daily: outdoorDay, forecast, dayKey: todayKey, timeZone: venueTimeZone,
  })) : null, [outside, venue, lat, lng, outdoorDay, forecast, todayKey, venueTimeZone]);
  // With no sun path to draw (no hourly weather, no coordinates), the venue's own picture under a plain sky.
  const picture = scene?.path.length > 1 ? scene : plainScene(venue, { night: nightAtScoreTime });
  // The same day as the shared sun graph, the forecast's cloud and rain included (utils/dayGraph.js).
  const daySun = useMemo(() => (outside ? dayModelSun(outside, {
    dayKey: todayKey, timeZone: venueTimeZone, windows: outdoorDay?.windows ?? null, forecast, now,
  }) : null), [outside, todayKey, venueTimeZone, outdoorDay, forecast, now]);
  // The sticky header's words for the chosen hour: the scene title's state, so it can't disagree with the card.
  const headerCondition = showStay ? null
    : outside ? sunCondition(outside, { windows: outdoorDay?.windows ?? null, timeZone: venueTimeZone })
    : nightAtScoreTime ? AFTER_DARK : null;
  // A stay's building at the chosen hour, for its picture, its headline and its sides.
  const stayPlan = stayDay ? buildingSunView({
    day: stayDay, now, range: dayModel?.range, forecast, sky: skyNowView,
    picked: isOtherDate ? (dateHour?.date === roomSunDate ? dateHour.hour : null) : Number.isFinite(todMinutes) ? Math.floor(todMinutes / 60) : null,
  }) : null;
  // The headline, the sun line and the slider at the top, for the chosen hour (utils/venueAnswer.js, stayAnswer.js).
  const answer = showStay ? stayAnswer({ day: stayDay, plan: stayPlan, now, forecast, sky: skyNowView })
    : outsideAnswer(outside, headerCondition, { windows: outdoorDay?.windows ?? null, timeZone: venueTimeZone });
  // The best time runs from now on: it doesn't follow the slider (utils/venueGlance.js).
  const nowCondition = outside ? sunCondition({ ...outside, selectedHour: outside.nowHour, raining: skyNowView?.rain === 'raining' },
    { windows: outdoorDay?.windows ?? null, timeZone: venueTimeZone }) : null;
  const bestTile = !outside || !windInputs || nowCondition?.state === 'dark' ? null
    : bestGlance(goodTimes(outside, windTodayChart(outside, windInputs), visitHours),
      { hoursChecked: Boolean(visitHours), closingUnknown: Boolean(visitHours?.unknownClose) });
  const comforts = listedComforts(venue, { offerings, updates: liveUpdates });
  const sunNowSentence = outdoorSummary?.sentence ?? sentence;
  const outsideSentence = cardSunSentence(outside, sunNowSentence, scene?.title);
  // The day's graph and its sentence, inside the card's sun section. For an hour with no forecast the line at the top says so.
  const dayGraph = daySun ? <DaySun sun={daySun} sentence={outside.isNow || outside.verdict ? outsideSentence : null} note={scene?.key.note} /> : null;
  // The weather row follows the chosen hour.
  const outsideTiles = outside && !outside.isNow ? [
    statTiles[0],
    { ...statTiles[1], value: outside.readout.windWord ?? 'Unavailable', note: outside.readout.windKmh != null ? `${outside.readout.windKmh} km/h` : null },
    { ...statTiles[2], value: outside.readout.feelsLike != null ? `${outside.readout.feelsLike}°C` : '–' },
  ] : statTiles;
  const cardSun = outdoorDay ? cardSunWindows(outdoorDay) : null;
  // Stay cards can show another date's rooms, so today's rain only goes on outdoor sun cards.
  const rain = sunSection === 'stay' ? null : rainDuringSun({ forecast: liveWeather ? forecast : null, sun: cardSun });
  const typedMoments = sunSection === 'moments' && outdoorCardType ? outdoorCardType : null;
  const cafeFactKeys = sunSection === 'cafe' ? cafeCardTiles(venue, { microclimate: microclimateEntry, now }).map((tile) => tile.key)
    : typedMoments ? venueSunCardTiles(venue, { type: typedMoments, microclimate: microclimateEntry, now }).map((tile) => tile.key) : [];
  const sky = forecastForSunWindows({ forecast: liveWeather ? forecast : null, sun: cardSun });
  const sunSource = sunSourceConfidence({ horizon: sunHorizon, geometryConfidence: geometryConfidence ?? microclimateEntry?.geometry_confidence ?? null, dataSource: venue?.data_source });
  const forecastLabel = getBadgeDisplayText(getBadgeState({ kind: 'forecast', updatedAt: weatherFetchedAt, now })).visibleLabel;

  const handleManage = setShowOwnerDashboard
    ? () => { setShowOwnerDashboard(true); setSelectedVenue?.(venue); }
    : null;

  const overlayMotionProps = preview || docked ? { initial: false }
    : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.25 } };
  const articleMotionProps = preview || docked ? { initial: false } : {
    drag: 'y',
    dragControls,
    dragListener: false,
    dragConstraints: { top: 0, bottom: 0 },
    dragElastic: 0.15,
    onDragStart: () => onSheetGesture?.(true),
    onDragEnd: (_, i) => {
      onSheetGesture?.(false);
      if (i.offset.y > 100 || i.velocity.y > 400) onClose();
    },
    initial: { y: '100%' },
    animate: { y: 0 },
    exit: { y: '100%' },
    transition: { type: 'spring', damping: 30, stiffness: 280 },
  };

  return (
    <AnimatePresence>
      <motion.div
        key={venueOverlayPresenceKey(venue?.id)}
        {...overlayMotionProps}
        ref={dialogRef}
        role={preview || docked ? 'region' : 'dialog'}
        aria-modal={preview || docked ? undefined : 'true'}
        data-venue-dock={docked || undefined}
        aria-label={preview ? `${displayName} guest card preview` : `${displayName} details`}
        onKeyDown={preview ? undefined : handleDialogKeyDown}
        className={docked ? 'ss-venue-dock' : `absolute inset-0 z-[110] flex flex-col overflow-hidden${preview ? '' : ' bg-slate-950/55'}`}
        onClick={preview || docked ? undefined : onClose}
      >
        <motion.article
          {...articleMotionProps}
          aria-label={displayName}
          // The reading behind the condition, for tests that check the list, pins and card agree. Never shown.
          data-sun-reading={showStay || !Number.isFinite(score) ? undefined : Math.round(score)}
          onClick={e => e.stopPropagation()}
          style={{
            ...(enableTilt ? { rotateX, rotateY, transformStyle: 'preserve-3d', perspective: 1200 } : null),
            boxShadow: docked ? 'var(--shadow-e2)' : 'var(--shadow-e1)',
          }}
          className="ss-venue-detail-card pointer-events-auto relative z-50 flex h-full min-h-0 w-full select-none flex-col overflow-hidden rounded-t-sheet bg-white font-sans"
          onPointerEnter={enableTilt ? handlePointerEnter : undefined}
          onPointerMove={enableTilt ? handlePointerMove : undefined}
          onPointerLeave={enableTilt ? handlePointerLeave : undefined}
        >
          {/* Compact header: name + sun condition stay visible once the hero scrolls away. */}
          <div
            className={`absolute inset-x-0 top-0 z-30 flex items-center gap-3 border-b border-slate-900/[0.06] bg-white px-4 py-1.5 shadow-e2 transition-[opacity,transform] duration-200 ${compact ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'}`}
            aria-hidden={!compact}
          >
            <button
              ref={compactCloseRef}
              type="button"
              onClick={onClose}
              tabIndex={compact ? 0 : -1}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-slate-900/[0.06] text-slate-800 active:bg-slate-900/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              aria-label="Close venue details"
            >
              <X size={19} strokeWidth={2.5} />
            </button>
            {/* Two lines in the close button's height, so a long name keeps its room at 320px. */}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-section font-extrabold leading-tight tracking-normal text-slate-900">{displayName}</span>
              {headerCondition ? (
                <span className="block truncate text-secondary font-bold leading-snug text-gold-text" data-header-condition={headerCondition.state} title={headerCondition.text}>{headerCondition.text}</span>
              ) : null}
            </span>
            {headerCondition?.icon ? (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-amber-50">
                <ClayIcon name={headerCondition.icon} size={28} />
              </span>
            ) : null}
          </div>

          <div
            ref={scrollerRef}
            data-venue-card-scroller
            onScroll={handleScroll}
            className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white"
          >
            <VenuePicture key={venue?.id} dark={stayPlan?.view ? !stayPlan.view.sun : picture.dim} toolbar={(
              <VenueToolbar
                compact={compact}
                onClose={onClose}
                onShare={share.share}
                shareLabel={share.shareLabel}
                canShare={share.canShare}
                saved={saved}
                onToggleSave={toggleSaved}
                onDragStart={preview || docked ? undefined : (e) => dragControls.start(e)}
              />
            )}>
              {stayPlan?.view ? <BuildingPicture cover view={stayPlan.view} pale={stayPlan.pale} /> : <ClayScene cover scene={picture} />}
            </VenuePicture>

            <div className="ss-venue-panel">
              <VenueDetailErrorBoundary
                key={errorBoundaryRemountKey(venue?.id)}
                venueId={venue?.id}
                onClose={onClose}
              >
                <div className="ss-venue-card-content">
                  {/* No score beside the name: the verdict and scene title just below say the sun and wind for the chosen hour. */}
                  <VenueInfoHeader name={displayName} subtitle={subtitle} />
                  {details?.loading && <p className="ss-venue-sun-caption" role="status">Loading venue details…</p>}
                  {details?.error && <p className="ss-venue-sun-caption" role="alert">Venue details unavailable. <button type="button" className="min-h-11 underline" onClick={details.retry}>Try again</button></p>}
                  <div className="ss-venue-sun-block">
                    {answer ? (
                      <VenueAnswer {...answer} onHour={hour => (isOtherDate ? setDateHour({ date: roomSunDate, hour }) : selectOutsideMinutes(hour * 60))}
                        onNow={answer.isNow || isOtherDate ? null : () => selectOutsideMinutes(null)} />
                    ) : <>
                      <VenueSunNow tile={statTiles[0]} />
                      <p className="ss-venue-sun-sentence">{outsideSentence}</p>
                    </>}
                    {weatherUnavailable && !weatherLoading ? <p className="ss-venue-sun-caption" role="status">Live weather is unavailable right now, so the forecast below is limited.</p> : null}
                    <LiveAreaUpdates updates={liveUpdates} source={liveVenueFeatures?.[venue.id]?.source} timeZone={venueTimeZone} />
                    {/* Tonight is about today, so it goes while the card shows another date. */}
                    <VenueGlance best={bestTile} tonight={isOtherDate ? null : tonight} hours={hoursView.verified ? hoursView.text : null} />
                    {showStay ? null : (
                      <VenueWeatherNow tiles={outsideTiles} rainChance={outside && !outside.isNow ? outside.readout.rainChance : rainChance}
                        at={outside && !outside.isNow ? outside.timeLabel : null} windPoint={outside?.readout.windPoint} />
                    )}
                    <ListedComforts comforts={comforts} />
                    <HappyHourSection happyHour={happyHour} fromPartnerPreview={!verifiedHH && Boolean(happyHour)} />

                    {outside && windSection ? (
                      <ForecastErrorBoundary>
                        <WindToday {...windSection} brief />
                      </ForecastErrorBoundary>
                    ) : null}

                    {sunSection === 'stay' ? (
                      <section aria-labelledby={headingIds.stay} className="ss-venue-stay flex flex-col gap-3">
                        <div>
                          <h3 id={headingIds.stay} className={SECTION_TITLE}>{stayDisplay?.headline ?? (venue.typeCategory === 'Residential' ? 'Your property' : 'Your stay')}</h3>
                          {stayDisplay?.trustLine ? <p className="mt-1 text-caption font-semibold text-slate-500">{stayDisplay.trustLine}</p> : null}
                        </div>
                        <StayBuildingSun day={stayDay} view={stayPlan?.view}
                          wind={liveWeather && !isOtherDate ? { from: finite(liveWeather.windDirection ?? liveWeather.wind?.deg), kmh: finite(liveWeather.wind?.speed) == null ? null : liveWeather.wind.speed * 3.6 } : null} />
                        {onOpenSunReport && canShowHotelSunReport(venue) ? (
                          <button
                            type="button"
                            onClick={() => onOpenSunReport(venue, selectedStayDate)}
                            className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-pill border border-slate-200 bg-white px-4 py-2 text-body font-bold text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 active:bg-slate-50"
                          >
                            <ClayIcon name="hotel-views" size={28} />
                            See the sun report
                          </button>
                        ) : null}
                        <RoomIntelligencePanel roomIntelligence={roomIntelligence} />
                        {/* The building view summarises each side. The sunniest opens in full first. */}
                        {roomsBySunToday(roomTypes, venue, roomSunDate, stayMatch?.bestRoom).map((room, i) => (i === 0 || allSidesOpen
                          ? <RoomSunCard key={room?.id ?? i} room={room} venue={venue} date={roomSunDate} highlighted={stayMatch?.bestRoom === room} forecast={roomSunDate === todayKey ? forecast : null} />
                          : null))}
                        {roomTypes.length > 1 ? (
                          <button type="button" className="ss-venue-text-action ss-action ss-action--tertiary self-start" aria-expanded={allSidesOpen} onClick={() => setAllSidesOpen(open => !open)}>
                            {allSidesOpen ? 'Show the sunniest only' : `Show all ${roomTypes.length} ${stayDisplay ? 'sides' : 'rooms'} in full`}
                          </button>
                        ) : null}
                      </section>
                    ) : null}

                    {sunSection === 'today' ? (
                      <ForecastErrorBoundary>
                        <TodaysSun forecast={forecast}>{dayGraph}</TodaysSun>
                      </ForecastErrorBoundary>
                    ) : null}

                    {sunSection === 'moments' ? (
                      <ForecastErrorBoundary>
                        <section aria-labelledby={headingIds.moments} className="flex flex-col gap-3">
                          <h3 id={headingIds.moments} className={SECTION_TITLE}>{typedMoments ? SUN_CARD_TYPES[typedMoments].title : 'Sun moments today'}</h3>
                          <SunMomentsPanel daily={outdoorDay} summary={outdoorMoments} timeZone={venueTimeZone} now={now} label="sun at this venue" forecast={forecast} graph={!dayGraph} compact>{dayGraph}</SunMomentsPanel>
                        </section>
                      </ForecastErrorBoundary>
                    ) : null}

                    {sunSection === 'cafe' ? (
                      <ForecastErrorBoundary>
                        <CafeSunSection
                          venue={venue}
                          daily={outdoorDay}
                          horizon={sunHorizon}
                          geometryConfidence={geometryConfidence ?? microclimateEntry?.geometry_confidence ?? null}
                          microclimateEntry={microclimateEntry}
                          forecast={liveWeather ? forecast : null}
                          showDetails={false}
                          now={now}
                          timeZone={venueTimeZone}
                        >{dayGraph}</CafeSunSection>
                      </ForecastErrorBoundary>
                    ) : null}

                    {sunSection !== 'cafe' ? <>
                      <VenueSunCaption source={sunSource} buildingData={Boolean(outdoorDay)}
                        sunrise={forecast.sunriseHour != null ? formatHour(forecast.sunriseHour) : null}
                        sunset={forecast.sunsetHour != null ? formatHour(forecast.sunsetHour) : null}
                        timeZoneLabel={venueTimeZone === DEFAULT_TIME_ZONE ? 'Melbourne time' : 'Venue local time'} />
                      {sky && (sky.kind === 'cloud' || sky.kind === 'mixed') ? <p className="ss-venue-sun-caption">{sky.text}</p> : null}
                    </> : null}
                  </div>

                  {showStay ? <VenueWeatherNow tiles={statTiles} rainChance={rainChance} /> : null}
                  {rain ? <div className="ss-venue-rain-row"><ClayIcon name="rain" size={28} /><div><p>{rain.title}</p>{rain.detail ? <p>{rain.detail}</p> : null}</div></div> : null}
                  <ForecastErrorBoundary><HourByHour items={hours} forecastLabel={forecastLabel} /></ForecastErrorBoundary>
                  <ConditionCards open={moreOpen} onToggle={() => setMoreOpen(v => !v)} uvIndex={uvIndex} aqLabel={aqLabel} pm25={pm25}
                    rainArrivalMins={rainArrivalMins} rainArrivalLabel={rainArrivalLabel} venue={venue} microclimate={microclimate} microclimateEntry={microclimateEntry} microclimateAtLabel={microclimateAtLabel} shielding={shielding}
                    windSection={showStay ? windSection : null} windSectionShown={Boolean(windSection)} windDay={dayModel} windRows={dayWind?.rows ?? null} />
                  {sunSection === 'cafe' ? <CafeSunMonths venue={venue} daily={outdoorDay} suggestionDay={suggestionDay} horizon={sunHorizon} timeZone={venueTimeZone} /> : null}
                  {typedMoments ? <CafeSunMonths venue={venue} daily={outdoorDay} suggestionDay={suggestionDay} horizon={sunHorizon} timeZone={venueTimeZone} venueType={typedMoments} /> : null}
                  {sunSection === 'moments' && !typedMoments && venuePerfectFor(suggestionMoments) ? <div className="ss-venue-summary-row"><ClayIcon name="sun" size={32} /><p>Best for {venuePerfectFor(suggestionMoments)}</p></div> : null}

                  <section aria-labelledby={headingIds.goodToKnow} className="ss-venue-good-to-know">
                    <h3 id={headingIds.goodToKnow} className={SECTION_TITLE}>Good to know</h3>
                    {description ? <p className="ss-venue-description">{description}</p> : null}
                    {sunSection === 'cafe' ? <CafeSunFacts venue={venue} microclimateEntry={microclimateEntry} now={now} /> : null}
                    {typedMoments ? <CafeSunFacts venue={venue} microclimateEntry={microclimateEntry} now={now} venueType={typedMoments} /> : null}
                    <VenueOfferingsList key={venue?.id} offerings={offeringsBesideCafeFacts(offerings, cafeFactKeys)} amenities={amenities} />
                    {address || (onCenter && hasValidCoordinates) ? <div className="ss-venue-fact"><ClayIcon name="map-pin" size={40} /><span>{address ?? displayName}</span>
                      {onCenter && hasValidCoordinates ? <button type="button" onClick={() => onCenter(venue)} className="ss-venue-text-action ss-action ss-action--tertiary">Map</button>
                        : mapsUrl ? <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="ss-venue-text-action ss-action ss-action--tertiary">Map</a> : null}
                    </div> : null}
                    <AboutAndHours hours={hoursView} waiting={detailsWaitLine(details, 'opening hours')} websiteUrl={visitHours?.note ? ESPY_HOURS_URL : share.websiteUrl} />
                    <AccessSection access={venueAccessFacts(withPartnerAccess(venue, partnerTools))} waiting={detailsWaitLine(details, 'access details')} publicToilet={publicToilet} />
                    <AreaRulesSection areas={partnerAreaRules} />
                    <MenuSection menu={partnerMenu} />
                    <PartnerExtrasSection events={partnerEvents} outdoor={partnerOutdoor} />
                  </section>
                  <ListingActions venue={venue} venueName={displayName} onManage={handleManage} />
                  <VenueSourceNote note={venueSourceNote(venue)} />
                </div>
              </VenueDetailErrorBoundary>
            </div>
          </div>

          {/* Sticky Bottom CTA — in-flow so it cannot bleed into the TopBar */}
          <div className="ss-venue-footer relative z-20 shrink-0">
            <VenueCardFooterActions venue={safeVenue} canNavigate={hasValidCoordinates} share={share} />
          </div>
        </motion.article>
      </motion.div>
    </AnimatePresence>
  );
}

VenueCard.displayName = 'VenueCard';
export default memo(VenueCard);
