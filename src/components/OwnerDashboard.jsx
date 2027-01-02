import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronRight, Eye, PencilLine, X } from 'lucide-react';
import ClayScene from './ClayScene.jsx';
import DaySun from './DaySun.jsx';
import VenueAnswer from './VenueAnswer.jsx';
import WindToday from './WindToday.jsx';
import PartnerToolsEditor from './PartnerToolsEditor.jsx';
import PartnerRightNow from './PartnerRightNow.jsx';
import PublishedRightNow from './PublishedRightNow.jsx';
import { PartnerAreasEditor, PartnerMenuEditor } from './PartnerAreasEditor.jsx';
import { BuildingPicture } from './BuildingSunPlan.jsx';
import { PartnerSpecialEditor, PartnerStayToday, PartnerToday, PartnerTodoList } from './PartnerToday.jsx';
import { PartnerGuestView, PartnerListingCheck } from './PartnerWalkthrough.jsx';
import { PartnerHome, PartnerPool, PartnerRoomSun } from './PartnerStay.jsx';
import ClayIcon from './common/ClayIcon.jsx';
import ForecastErrorBoundary from './common/ForecastErrorBoundary.jsx';
import DataBadge from './DataBadge.jsx';
import { useMicroclimateActions, useMicroclimateState } from '../context/MicroclimateContext';
import { useWeather } from '../context/WeatherContext';
import { usePartnerTools } from '../hooks/usePartnerTools.js';
import { useVenueSunProfile } from '../hooks/useVenueSunProfile.js';
import { lookupMicroclimateEntry } from '../utils/microclimate.js';
import { sunSourceConfidence } from '../utils/sunSourceConfidence.js';
import { fitUpdatesToAreas, startAreaUpdate, stopAreaUpdate } from '../utils/areaUpdates.js';
import { partnerServiceHours, partnerTodayTasks, partnerTodayView, venueDateLabel } from '../utils/partnerToday.js';
import { partnerClock, upcomingPartnerEvents } from '../utils/partnerTools.js';
import { partnerListingRows, partnerSheet, partnerTabs, partnerTaskDestination } from '../utils/partnerListing.js';
import { partnerDayModel } from '../utils/partnerSun.js';
import { partnerStayBoard } from '../utils/partnerBoard.js';
import { plainScene } from '../utils/clayScene.js';
import { DEFAULT_TIME_ZONE } from '../utils/balconySunEngine.js';
import { SUNSTAY_EMAIL } from '../utils/listingEmail.js';
import {
    PARTNER_STAY_KEY, clampStayDate, editRoomType, partnerProfile, partnerStayTasks, restoreStayDrafts, roomTypesFor,
    stayDateRange, stayGuestVenue, updateStayDraft,
} from '../utils/partnerStay.js';
import { partnerAreaHint, partnerAreaUpdateKinds, partnerAreas, partnerOutdoorSpace, partnerTagIcon, partnerTagSuggestions, partnerType, tagLabel } from '../utils/partnerVenueControls.js';
import {
    HEATING_CHOICES, PARTNER_DRAFT_KEY, heatingConflict, offeringChanges, partnerDraftFor, resolveHeating, restorePartnerDrafts,
    updatePartnerDraft, venueWithHeating,
} from '../utils/partnerWalkthrough.js';
import './PartnerPreview.css';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const PREVIEW_NOTE = 'Preview updated on this device';
// Below this width the guest view is one tap away instead of beside the editor (PartnerPreview.css).
const SIDE_BY_SIDE = '(min-width: 1024px)';
// Where the guest view opens for each first screen: the special for a venue, the room or home sun for a stay.
const GUEST_FOCUS = { service: '[data-venue-section="specials"]', rooms: '.ss-venue-stay', home: '.ss-venue-stay' };
// Short enough to read whole in the phone's field.
const SPECIAL_PLACEHOLDER = { cafe: 'e.g. Coffee + pastry $9 before 10am', bakery: 'e.g. Pastry + coffee $9 before 10am' };
const SPECIAL_ICON = { cafe: 'coffee', bakery: 'coffee', bar: 'cocktail', hotel: 'cocktail', 'serviced-apartment': 'cocktail' };
const WHATS_ON_FRONT = new Set(['pub', 'bar']);
// An open sheet's heading names the editor inside it.
const SHEET_HEADING = 'partner-sheet-heading';
const NO_FORECAST = 'Forecast unavailable right now. We won’t guess the weather for your venue.';
const FORECAST_LOADING = 'Checking the forecast for your venue.';

// The listing-check answer stays on this device, like the rest of the partner preview.
function readDrafts() {
    try { return restorePartnerDrafts(localStorage.getItem(PARTNER_DRAFT_KEY)); } catch { return {}; }
}
function writeDrafts(map) {
    try {
        if (Object.keys(map).length) localStorage.setItem(PARTNER_DRAFT_KEY, JSON.stringify(map));
        else localStorage.removeItem(PARTNER_DRAFT_KEY);
    } catch { /* Private mode or blocked storage: the answer lasts while the panel is open. */ }
}
// Room types, the pool and the garden answer for stays, on this device too.
function readStayDrafts() {
    try { return restoreStayDrafts(localStorage.getItem(PARTNER_STAY_KEY)); } catch { return {}; }
}
function writeStayDrafts(map) {
    try { localStorage.setItem(PARTNER_STAY_KEY, JSON.stringify(map)); } catch { /* Kept while the panel is open. */ }
}
const sideBySide = () => typeof window !== 'undefined' && window.matchMedia?.(SIDE_BY_SIDE).matches;

/** One Listing row: what its editor holds, one tap from the sheet that changes it. */
function ListingRow({ row, icon, onOpen }) {
    return <button type="button" className="ss-partner-row" data-partner-row={row.key} onClick={event => onOpen(row.key, event.currentTarget)}>
        <ClayIcon name={icon} size={32} />
        <span className="ss-partner-row-text">
            <strong>{row.title}</strong>{' '}
            <span className="ss-partner-row-value" data-empty={row.empty || undefined}>{row.value}</span>
            {row.note ? <>{' '}<span className="ss-partner-row-note">{row.note}</span></> : null}
        </span>
        <ChevronRight size={20} aria-hidden="true" />
    </button>;
}

function OwnerDashboardInner({ venue, onClose, liveVenueFeatures, setLiveVenueFeatures, onVenueUpdate, published, refreshReports }) {
    const venueId = venue.id;
    const venueName = venue.venueName || venue.name || 'Your venue';
    const type = partnerType(venue);
    // Which first screen: a venue's service, a hotel's room types, or a short-stay home.
    const profile = partnerProfile(venue);
    const service = profile.lead === 'service';
    const tabs = partnerTabs(profile);
    const timeZone = venue.timeZone ?? venue.timezone ?? DEFAULT_TIME_ZONE;
    const roomNameRef = useRef(null);
    const poolRef = useRef(null);
    const gardenRef = useRef(null);
    const reduceMotion = useReducedMotion();
    const panelRef = useRef(null);
    const contentRef = useRef(null);
    const frameRef = useRef(null);
    const editScrollRef = useRef(0);
    const returningRef = useRef(false);
    // The control that opened the guest view, for focus to come back to.
    const openerRef = useRef(null);
    const editButtonRef = useRef(null);
    const tabsBarRef = useRef(null);
    const tabRefs = useRef({});
    const sheetHeadingRef = useRef(null);
    // The row or task that opened a sheet, and how far its tab was scrolled, for closing to come back to.
    const sheetOpenerRef = useRef(null);
    const sheetScrollRef = useRef(0);
    const sheetClosingRef = useRef(false);
    const [now, setNow] = useState(() => new Date());
    const [tab, setTab] = useState('today');
    const [sheet, setSheet] = useState(null);
    // The tabs have reached the top, where the close button is: they make room for it.
    const [stuck, setStuck] = useState(false);
    const [hours, setHours] = useState(() => Object.fromEntries(DAYS.map(day => [day,
        venue.hours?.[day] && typeof venue.hours[day] === 'object' ? { ...venue.hours[day] }
            : { open: '', close: '', closed: true },
    ])));
    const [hoursStatus, setHoursStatus] = useState('');
    const [vibeStatus, setVibeStatus] = useState('');
    const [customTag, setCustomTag] = useState('');
    // The heating check reads the listing as it was when the panel opened, so
    // previewing tags doesn't make the question vanish mid-answer.
    const [conflict] = useState(() => heatingConflict(venue));
    const [drafts, setDrafts] = useState(readDrafts);
    const heating = conflict ? partnerDraftFor(drafts, venueId) : null;
    const { tools, update } = usePartnerTools(venueId);
    // Phone and narrow windows show one view at a time; wide windows show both.
    const [view, setView] = useState('edit');
    const [guestChecked, setGuestChecked] = useState(false);
    const [activeTags, setActiveTags] = useState(() => {
        const tags = Array.isArray(venue.tags) ? venue.tags : Array.isArray(venue.vibe) ? venue.vibe : venue.vibe ? [venue.vibe] : [];
        const own = [...new Set(tags.filter(tag => typeof tag === 'string' && tag.trim()))];
        // A heating answer from an earlier visit already shapes the tags shown.
        return (heating ? resolveHeating({ ...venue, tags: own }, heating).tags : own).slice(0, 8);
    });
    // Tags from the last "Preview tags", kept on this device; they can add an outdoor area to Right now.
    const [previewedTags, setPreviewedTags] = useState(null);
    // Right now: the areas updates are posted for (the manager's own once saved), and the updates still running.
    const defaultAreas = partnerAreas(venue, { previewTags: previewedTags });
    const areas = partnerAreas(venue, { previewTags: previewedTags, saved: tools?.areas });
    const nowAreas = areas.filter(area => partnerAreaUpdateKinds(area, venue, previewedTags).length);
    const areaUpdates = liveVenueFeatures?.[venueId]?.areaUpdates ?? [];
    const areaHint = partnerAreaHint(areas, venue, previewedTags);
    const suggestions = partnerTagSuggestions(venue);
    const [stayDrafts, setStayDrafts] = useState(readStayDrafts);
    const [roomsEditorOpen, setRoomsEditorOpen] = useState(false);
    const stayDraft = stayDrafts[venueId] ?? null;
    const stayRange = stayDateRange(now, timeZone);
    const stayDate = clampStayDate(stayDraft?.date, stayRange);
    const rooms = useMemo(() => (profile.lead === 'rooms' ? roomTypesFor(venue, stayDraft, stayDate) : null), [profile.lead, venue, stayDraft, stayDate]);
    const updateStay = patch => setStayDrafts(previous => {
        const next = updateStayDraft(previous, venueId, patch);
        writeStayDrafts(next);
        return next;
    });
    // Changing a confirmed room type takes its confirmation away (editRoomType).
    const updateRoom = (index, patch) => updateStay({ rooms: rooms.map((room, at) => at === index ? editRoomType(room, patch) : room) });
    // The guest card with this preview's answers on it.
    const guestVenue = useMemo(() => stayGuestVenue(venueWithHeating(venue, heating), { rooms, garden: stayDraft?.garden ?? null }),
        [venue, heating, rooms, stayDraft?.garden]);
    // What's off the card, unless an answer only renamed it ("Garden" to "Shared garden").
    const changes = offeringChanges(venue, guestVenue);
    const removed = changes.removed.filter(label => !changes.added.some(added => added.toLowerCase().includes(label.toLowerCase())));
    const clock = partnerClock(now);
    const serviceHours = partnerServiceHours(venue);
    const tasks = service
        ? partnerTodayTasks({ venue: guestVenue, tools, heatingConflict: conflict, heatingAnswered: Boolean(heating),
            hoursKnown: Boolean(serviceHours), guestChecked, eventsTask: WHATS_ON_FRONT.has(profile.key), today: clock.today })
        : partnerStayTasks({ profile, venue, date: stayDate, rooms: rooms ?? [], pool: stayDraft?.pool ?? null, garden: stayDraft?.garden ?? null, guestChecked });
    const listingRows = partnerListingRows({ profile, tools, serviceHours, tags: activeTags, clock });

    // The Sun tab's day is the guest card's: the same forecast, venue reading and
    // time of day, so the two move together. Today is always about now.
    const { weather, loading: weatherLoading, error: weatherError, unavailable: weatherUnavailable } = useWeather();
    const { todMinutes, byId } = useMicroclimateState();
    const { setTodMinutes: selectMinutes } = useMicroclimateActions();
    const { horizon, geometryConfidence } = useVenueSunProfile(service ? venueId : null);
    const microclimate = lookupMicroclimateEntry(byId, venueId);
    const dayInputs = useMemo(() => ({ venue: guestVenue, weather, weatherUnavailable: Boolean(weatherUnavailable || weatherError), microclimate, horizon, now }),
        [guestVenue, weather, weatherUnavailable, weatherError, microclimate, horizon, now]);
    const today = useMemo(() => partnerDayModel(dayInputs), [dayInputs]);
    const day = useMemo(() => (todMinutes == null ? today : partnerDayModel({ ...dayInputs, selectedMinutes: todMinutes })), [today, dayInputs, todMinutes]);
    const stayBoard = useMemo(() => (service ? null : partnerStayBoard({ venue, lead: profile.lead, date: stayRange.today, now, day: today })),
        [service, venue, profile.lead, stayRange.today, now, today]);
    const space = partnerOutdoorSpace(venue, previewedTags);
    // The picture follows the slider on the Sun tab, and shows now everywhere else, with the service it's now.
    const pictured = service && tab === 'sun' ? day : today;
    const scene = pictured?.scene?.path.length > 1 ? pictured.scene : plainScene(venue, { night: Boolean(pictured?.night) });
    const serviceTag = service && (pictured?.model?.isNow ?? true) ? partnerTodayView({ venue, forecast: null, now }).service?.label ?? null : null;
    const sunSource = service ? sunSourceConfidence({ horizon, geometryConfidence, dataSource: venue.data_source }) : null;

    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        const previous = document.activeElement;
        const root = document.getElementById('root');
        const wasInert = root?.inert;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        if (root) root.inert = true;
        panelRef.current?.querySelector('[aria-label="Close partner preview"]')?.focus({ preventScroll: true });
        return () => {
            document.body.style.overflow = previousOverflow;
            if (root) root.inert = wasInert;
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
        };
    }, []);

    // Right-now updates stay on this device (useVenueFeatures): no Supabase
    // write, since publishing needs partner sign-in and a server-side path.
    // Saving replaces the venue's entry, so older whole-venue switches go.
    const changeAreaUpdates = useCallback(change => setLiveVenueFeatures?.(previous => {
        const { [venueId]: saved, ...rest } = previous ?? {};
        const next = change(saved?.areaUpdates ?? []);
        return next.length ? { ...rest, [venueId]: { areaUpdates: next } } : rest;
    }), [venueId, setLiveVenueFeatures]);
    const startUpdate = (area, kind, minutes) => changeAreaUpdates(list => startAreaUpdate(list, { area, kind, minutes, now: Date.now() }));
    const stopUpdate = (area, kind) => changeAreaUpdates(list => stopAreaUpdate(list, { areaId: area.id, kind }, Date.now()));
    const addTag = tag => {
        if (activeTags.length >= 8 || activeTags.includes(tag)) return;
        setActiveTags(tags => [...tags, tag]);
    };
    const addCustomTag = () => {
        const tag = customTag.trim().slice(0, 20);
        if (!tag || activeTags.includes(tag) || activeTags.length >= 8) return;
        addTag(tag); setCustomTag('');
    };
    const hasHours = DAYS.some(day => hours[day].open || hours[day].close);

    const chooseHeating = choice => {
        const next = updatePartnerDraft(drafts, venueId, choice);
        setDrafts(next);
        writeDrafts(next);
        setActiveTags(tags => resolveHeating({ ...venue, tags }, choice).tags.slice(0, 8));
    };

    // Scroll the guest card to what this first screen changes (its Specials line, or a stay's sun), so the manager sees it.
    const revealSpecial = useCallback((selector = GUEST_FOCUS[profile.lead]) => {
        const frame = frameRef.current;
        const scroller = frame?.querySelector('[data-venue-card-scroller]');
        const target = frame?.querySelector(selector);
        if (!scroller || !target || !frame.getClientRects().length) return;
        const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 96;
        scroller.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
        target.classList.add('ss-partner-flash');
        setTimeout(() => target.classList.remove('ss-partner-flash'), 1600);
    }, [profile.lead]);

    // Sheets: one editor at a time in place of the tabs. Closing comes back to
    // the row or task that opened it, at the same scroll position.
    const openSheet = (key, opener = null) => {
        if (!partnerSheet(key)) return;
        sheetOpenerRef.current = opener instanceof HTMLElement ? opener : document.activeElement;
        sheetScrollRef.current = contentRef.current?.scrollTop ?? 0;
        setSheet(key);
    };
    const closeSheet = () => {
        if (!sheet) return;
        sheetClosingRef.current = true;
        setSheet(null);
    };
    useLayoutEffect(() => {
        const content = contentRef.current;
        if (sheet) {
            content?.scrollTo({ top: 0, behavior: 'instant' });
            sheetHeadingRef.current?.focus({ preventScroll: true });
            return;
        }
        if (!sheetClosingRef.current) return;
        sheetClosingRef.current = false;
        content?.scrollTo({ top: sheetScrollRef.current, behavior: 'instant' });
        const opener = sheetOpenerRef.current;
        const canReturn = opener instanceof HTMLElement && opener.isConnected && opener.getClientRects().length > 0;
        (canReturn ? opener : tabRefs.current[tab])?.focus({ preventScroll: true });
    }, [sheet, tab]);

    // Phone: one tap to the guest view and back. The editor stays mounted while
    // hidden, so every unsaved field is kept, and its scroll position comes back.
    const guestHeading = () => frameRef.current?.closest('section')?.querySelector('h3');
    const showView = next => {
        if (next === view) {
            // Edit while editing: back from a sheet to the tabs.
            if (next === 'edit') closeSheet();
            return;
        }
        if (next === 'guest') {
            editScrollRef.current = contentRef.current?.scrollTop ?? 0;
            openerRef.current = document.activeElement;
            setGuestChecked(true);
        } else returningRef.current = true;
        setView(next);
    };
    useLayoutEffect(() => {
        // The control that switched views can sit in the half that just hid (a
        // to-do row, the guest card's close). Then focus moves to the half now
        // showing instead of being lost; the Edit and Guest view buttons keep it.
        const active = document.activeElement;
        const focusLost = !(active instanceof HTMLElement) || active === document.body || !active.getClientRects().length;
        if (view === 'guest') {
            revealSpecial();
            if (focusLost) guestHeading()?.focus({ preventScroll: true });
        } else if (returningRef.current) {
            returningRef.current = false;
            contentRef.current?.scrollTo({ top: editScrollRef.current, behavior: 'instant' });
            const opener = openerRef.current;
            const canReturn = opener instanceof HTMLElement && opener !== document.body && panelRef.current?.contains(opener) && opener.getClientRects().length > 0;
            if (focusLost) (canReturn ? opener : editButtonRef.current)?.focus({ preventScroll: true });
        }
    }, [view, revealSpecial]);
    // Wide windows: a new special shows in the guest view beside the editor as it saves.
    const deal = tools?.happyHour?.deal ?? '';
    const firstDeal = useRef(true);
    useEffect(() => {
        if (firstDeal.current) { firstDeal.current = false; return; }
        if (deal && sideBySide()) revealSpecial(GUEST_FOCUS.service);
    }, [deal, revealSpecial]);

    const selectTab = (key, focus = false) => {
        if (key !== tab) {
            setTab(key);
            contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
        }
        if (focus) tabRefs.current[key]?.focus({ preventScroll: true });
    };
    // Left and Right move between the tabs (and wrap), Home and End jump to the ends.
    const onTabKey = event => {
        const at = tabs.findIndex(entry => entry.key === tab);
        const last = tabs.length - 1;
        const next = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[event.key];
        if (next == null) return;
        event.preventDefault();
        selectTab(tabs[next].key, true);
    };
    const onEditorScroll = () => {
        const content = contentRef.current, bar = tabsBarRef.current;
        if (content && bar) setStuck(!bar.hidden && content.scrollTop > 0 && bar.getBoundingClientRect().top <= content.getBoundingClientRect().top + 1);
    };
    const scrollEditorTo = element => {
        const content = contentRef.current;
        if (!content || !element) return;
        // Clear of the sticky tabs.
        const covered = tabsBarRef.current?.offsetHeight ?? 0;
        content.scrollTo({ top: element.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop - covered - 12 });
    };
    // A Today task opens its sheet, the guest view, or (a stay's room types, pool and garden) the Sun tab at that editor.
    const openTask = (target, opener) => {
        const destination = partnerTaskDestination(target);
        if (destination?.view === 'guest') {
            setGuestChecked(true);
            if (sideBySide()) { revealSpecial(); guestHeading()?.focus({ preventScroll: true }); }
            else showView('guest');
            return;
        }
        if (destination?.sheet) { openSheet(destination.sheet, opener); return; }
        if (destination?.tab !== 'sun') return;
        flushSync(() => {
            setTab('sun');
            if (destination.focus === 'rooms') setRoomsEditorOpen(true);
        });
        const element = destination.focus === 'rooms' ? roomNameRef.current
            : destination.focus === 'pool' ? poolRef.current : gardenRef.current?.querySelector('button');
        scrollEditorTo(destination.focus === 'rooms' ? element?.closest('fieldset') : element?.closest('section, .ss-partner-garden'));
        element?.focus({ preventScroll: true });
    };

    const sheetInfo = partnerSheet(sheet);
    const sheetIcon = sheet === 'special' ? SPECIAL_ICON[profile.key] ?? 'pint' : sheetInfo?.icon;
    const tabPanel = key => ({ role: 'tabpanel', id: `partner-panel-${key}`, 'aria-labelledby': `partner-tab-${key}`, 'data-partner-panel': key,
        className: 'ss-partner-tabpanel', hidden: Boolean(sheet) || tab !== key });
    const heatingAnswer = HEATING_CHOICES.find(choice => choice.id === heating)?.label ?? null;

    return createPortal(<div className="ss-partner-overlay" onClick={onClose} onKeyDown={event => {
        if (event.key === 'Escape') {
            event.stopPropagation();
            // An open sheet closes first; the next Escape closes the preview.
            if (sheet && (view === 'edit' || sideBySide())) closeSheet();
            else onClose();
        }
        if (event.key === 'Tab') {
            const controls = [...panelRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]')]
                .filter(element => element.getClientRects().length);
            const first = controls[0], last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
    }}>
        <motion.section ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="partner-preview-title" className="ss-partner-panel ss-partner-panel--guest"
            initial={reduceMotion ? false : { y: 32, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
            onClick={event => event.stopPropagation()}>
            {/* On the picture, then beside the tabs once it has scrolled away; on every view. */}
            <button type="button" className="ss-partner-close" onClick={onClose} aria-label="Close partner preview"><X size={20} aria-hidden="true" /></button>
            <div className="ss-partner-body" data-view={view}>
            <div ref={contentRef} className="ss-partner-content" data-stuck={stuck || undefined} onScroll={onEditorScroll}>
                <div className="ss-partner-picture" data-partner-picture hidden={Boolean(sheet)}>
                    <ForecastErrorBoundary fallback={<div className="ss-venue-picture__empty" aria-hidden="true" />}>
                        {stayBoard?.plan?.view ? <BuildingPicture cover view={stayBoard.plan.view} pale={stayBoard.plan.pale} /> : <ClayScene cover scene={scene} />}
                    </ForecastErrorBoundary>
                    {serviceTag ? <p className="ss-partner-open-tag" data-partner-open>{serviceTag}</p> : null}
                </div>
                <header className="ss-partner-header" data-sheet={Boolean(sheet) || undefined}>
                    <h2 id="partner-preview-title">{venueName}</h2>
                    <p className="ss-partner-subtitle">{type.label} · {published ? 'Right now reports are public. Other edits are previews.' : 'Preview, saved on this phone'}</p>
                </header>
                <div ref={tabsBarRef} className="ss-partner-tabs-bar" hidden={Boolean(sheet)}>
                    <div className="ss-switch" role="tablist" aria-label="Partner preview sections">
                        {tabs.map(entry => <button key={entry.key} ref={element => { tabRefs.current[entry.key] = element; }} type="button" role="tab"
                            id={`partner-tab-${entry.key}`} data-partner-tab={entry.key} aria-selected={tab === entry.key} aria-controls={`partner-panel-${entry.key}`}
                            tabIndex={tab === entry.key ? 0 : -1} onClick={() => selectTab(entry.key)} onKeyDown={onTabKey}>{entry.label}</button>)}
                    </div>
                </div>

                <div {...tabPanel('today')}>
                    {service ? <>
                        <PartnerToday venue={venue} now={now} day={today} space={space} whatsOn={WHATS_ON_FRONT.has(profile.key)
                            ? { next: upcomingPartnerEvents(tools?.events, clock)[0] ?? null, onAdd: event => openSheet('events', event.currentTarget) } : null} />
                        <PartnerTodoList tasks={tasks} onTask={openTask} />
                    </> : <>
                        <PartnerStayToday board={stayBoard} date={venueDateLabel(now, timeZone)} loading={weatherLoading} home={profile.lead === 'home'} />
                        <PartnerTodoList tasks={tasks} onTask={openTask} heading="Before you host" />
                    </>}
                    {published ? <PublishedRightNow venueId={venueId} updates={areaUpdates} timeZone={timeZone} refresh={refreshReports} />
                    : nowAreas.length || areaUpdates.length ? <PartnerRightNow areas={nowAreas} kindsFor={area => partnerAreaUpdateKinds(area, venue, previewedTags)}
                        updates={areaUpdates} onStart={startUpdate} onStop={stopUpdate} timeZone={timeZone}
                        hint={service ? areaHint : null} onAddArea={service ? event => openSheet('areas', event.currentTarget) : null} /> : null}
                </div>

                <div {...tabPanel('sun')}>
                    {service ? <section className="ss-partner-sun" aria-labelledby="partner-sun-heading">
                        {/* The guest card's order: the answer and its slider, the day, then the wind.
                            Plain blocks, not landmarks: the guest card beside this tab has the same sections. */}
                        {day?.answer ? <ForecastErrorBoundary><VenueAnswer {...day.answer} onHour={hour => selectMinutes(hour * 60)}
                            onNow={day.answer.isNow ? null : () => selectMinutes(null)} /></ForecastErrorBoundary>
                            : <p className="ss-partner-sun-missing"><ClayIcon name="cloud" size={28} /><span>{weatherLoading ? FORECAST_LOADING : NO_FORECAST}</span></p>}
                        <div className="ss-partner-sun-head">
                            <h3 id="partner-sun-heading">Your sun today</h3>
                            <p>{space ? `${space.label.charAt(0).toUpperCase()}${space.label.slice(1)} · venue’s mapped point` : 'Venue’s mapped point'}</p>
                        </div>
                        {day?.model ? <ForecastErrorBoundary><DaySun sun={day.sun} sentence={day.sentence} note={day.scene?.key?.note ?? null} /></ForecastErrorBoundary> : null}
                        {sunSource ? <div className="ss-partner-source"><DataBadge kind={sunSource.kind} source={sunSource.basis} /><p>{sunSource.line}</p></div> : null}
                        {day?.model && day.wind ? <ForecastErrorBoundary><WindToday model={day.model} {...day.wind} region={false} onSelectMinutes={selectMinutes} /></ForecastErrorBoundary> : null}
                    </section> : profile.lead === 'rooms' ? <>
                        <PartnerRoomSun ref={roomNameRef} venue={venue} date={stayDate} range={stayRange} rooms={rooms} editorOpen={roomsEditorOpen}
                            onEditor={setRoomsEditorOpen} onDate={date => updateStay({ date })} onRoom={updateRoom} onSeeGuest={() => showView('guest')} />
                        <PartnerPool venue={venue} date={stayDate} answer={stayDraft?.pool ?? null} onAnswer={pool => updateStay({ pool })} firstRef={poolRef} />
                    </> : <PartnerHome venue={venue} date={stayDate} range={stayRange} garden={stayDraft?.garden ?? null}
                        onDate={date => updateStay({ date })} onGarden={garden => updateStay({ garden })} gardenRef={gardenRef} />}
                </div>

                <div {...tabPanel('listing')}>
                    <ul className="ss-partner-rows">
                        {/* A stay has no Today task for the heating question, so it leads the listing. */}
                        {conflict && !service ? <li><ListingRow icon="heater" onOpen={openSheet}
                            row={{ key: 'heating', title: partnerSheet('heating').title, value: heatingAnswer ?? 'Not answered yet', empty: !heatingAnswer, note: null }} /></li> : null}
                        {listingRows.map(row => <li key={row.key}><ListingRow row={row} icon={row.icon ?? SPECIAL_ICON[profile.key] ?? 'pint'} onOpen={openSheet} /></li>)}
                    </ul>
                    <section className="ss-partner-card ss-partner-invite"><ClayIcon name="sun" size={56} /><h3>Want this live for your guests?</h3><p>Let’s bring your venue’s sun story to SunStay.</p>
                        <a className="ss-partner-button" href={`mailto:${SUNSTAY_EMAIL}?subject=${encodeURIComponent(`SunStay partner enquiry: ${venueName}`)}`}>Become a SunStay partner</a>
                    </section>
                </div>

                {/* Every editor stays mounted, so nothing typed is lost between sheets. */}
                <div className="ss-partner-sheet" data-partner-sheet={sheet ?? undefined} hidden={!sheet}>
                    <div className="ss-partner-sheet-head">
                        {sheetIcon ? <ClayIcon name={sheetIcon} size={32} /> : null}
                        <h3 id={SHEET_HEADING} ref={sheetHeadingRef} tabIndex={-1}>{sheetInfo?.title}</h3>
                        <button type="button" className="ss-partner-done" onClick={closeSheet}>Done</button>
                    </div>
                    {service || profile.specials ? <div hidden={sheet !== 'special'}>
                        <PartnerSpecialEditor tools={tools} update={update} labelledBy={SHEET_HEADING} placeholder={service ? SPECIAL_PLACEHOLDER[profile.key] : undefined}
                            note={service ? null : `Your listing mentions a ${profile.offer}, so specials and events stay here.`} />
                    </div> : null}
                    {profile.events ? <div hidden={sheet !== 'events'}><PartnerToolsEditor venueId={venueId} only="events" labelledBy={SHEET_HEADING} /></div> : null}
                    {service ? <div hidden={sheet !== 'hours'}><section className="ss-partner-card" aria-labelledby={SHEET_HEADING}>
                        <p className="ss-partner-help">{hasHours ? 'Use your actual opening hours to preview your next service and its weather.' : 'Set your opening hours here to preview your next service and its weather.'}</p>
                        <div className="ss-partner-hours">
                            {DAYS.map(day => <div key={day} className="ss-partner-day"><span>{DAY_LABELS[day]}</span>
                                {/* The name says what the button shows ("Mon Closed"), so a voice command for the words on it works. */}
                                <button type="button" aria-label={`${DAY_LABELS[day]} ${hours[day].closed ? 'Closed' : 'Open'}`} onClick={() => setHours(previous => ({ ...previous, [day]: { ...previous[day], closed: !previous[day].closed } }))}>{hours[day].closed ? 'Closed' : 'Open'}</button>
                                {!hours[day].closed && <div className="ss-partner-time-range">
                                    <input aria-label={`${DAY_LABELS[day]} opening time`} type="time" value={hours[day].open} onChange={event => setHours(previous => ({ ...previous, [day]: { ...previous[day], open: event.target.value } }))} />
                                    <span>to</span>
                                    <input aria-label={`${DAY_LABELS[day]} closing time`} type="time" value={hours[day].close} onChange={event => setHours(previous => ({ ...previous, [day]: { ...previous[day], close: event.target.value } }))} />
                                </div>}
                            </div>)}
                            <button type="button" className="ss-partner-button" onClick={() => { onVenueUpdate?.({ ...venue, hours }); setHoursStatus(PREVIEW_NOTE); }}>Preview service hours</button>
                        </div>
                        <p role="status" className="ss-partner-save-status">{hoursStatus}</p>
                    </section></div> : null}
                    <div hidden={sheet !== 'access'}><PartnerToolsEditor venueId={venueId} only="access" labelledBy={SHEET_HEADING} /></div>
                    {service ? <div hidden={sheet !== 'areas'}><PartnerAreasEditor venueId={venueId} defaults={defaultAreas} labelledBy={SHEET_HEADING}
                        onSaved={saved => changeAreaUpdates(list => fitUpdatesToAreas(list, saved, Date.now()))} /></div> : null}
                    {service ? <div hidden={sheet !== 'outdoor'}><PartnerToolsEditor venueId={venueId} only="outdoor" labelledBy={SHEET_HEADING} /></div> : null}
                    {service ? <div hidden={sheet !== 'menu'}><PartnerMenuEditor venueId={venueId} labelledBy={SHEET_HEADING} /></div> : null}
                    <div hidden={sheet !== 'tags'}><section className="ss-partner-card" aria-labelledby={SHEET_HEADING}>
                        <p className="ss-partner-help">{activeTags.length}/8 tags</p>
                        <div className="ss-partner-tags">{activeTags.map(tag => <button type="button" key={tag} aria-label={`Remove ${tagLabel(tag)}`} onClick={() => setActiveTags(tags => tags.filter(value => value !== tag))}>
                            <ClayIcon name={partnerTagIcon(tag)} size={28} /><span>{tagLabel(tag)}</span><X size={14} aria-hidden="true" />
                        </button>)}</div>
                        <p className="ss-partner-help">Add what fits your venue</p>
                        <div className="ss-partner-tags ss-partner-suggestions">{suggestions.map(tag => <button type="button" key={tag} disabled={activeTags.includes(tag) || activeTags.length >= 8} onClick={() => addTag(tag)}><ClayIcon name={partnerTagIcon(tag)} size={28} /><span>{tag}</span></button>)}</div>
                        <div className="ss-partner-custom-tag"><input aria-label="Custom tag" type="text" placeholder="Add your own tag" maxLength={20} value={customTag} onChange={event => setCustomTag(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') addCustomTag(); }} /><button type="button" className="ss-partner-button ss-partner-button--soft" disabled={!customTag.trim() || activeTags.length >= 8} onClick={addCustomTag}>Add</button></div>
                        <button type="button" className="ss-partner-button" onClick={() => { setPreviewedTags(activeTags); onVenueUpdate?.({ ...venue, tags: activeTags }); setVibeStatus(PREVIEW_NOTE); }}>Preview tags</button>
                        <p role="status" className="ss-partner-save-status">{vibeStatus}</p>
                    </section></div>
                    {conflict ? <div hidden={sheet !== 'heating'}>
                        <PartnerListingCheck conflict={conflict} heating={heating} onHeatingChange={chooseHeating} labelledBy={SHEET_HEADING} />
                    </div> : null}
                </div>
            </div>
            <div className="ss-partner-guest-column">
                <PartnerGuestView ref={frameRef} venue={guestVenue} liveVenueFeatures={liveVenueFeatures} removed={removed} onBack={() => showView('edit')}
                    stayDate={profile.lead !== 'service' && stayDate !== stayRange.today ? stayDate : null} />
            </div>
            </div>
            <div className="ss-partner-viewbar">
                <div className="ss-switch" role="group" aria-label="Partner preview view">
                    <button ref={editButtonRef} type="button" aria-pressed={view === 'edit'} onClick={() => showView('edit')}><PencilLine size={18} aria-hidden="true" />Edit</button>
                    <button type="button" aria-pressed={view === 'guest'} onClick={() => showView('guest')}><Eye size={18} aria-hidden="true" />Guest view</button>
                </div>
            </div>
        </motion.section>
    </div>, document.body);
}

export default function OwnerDashboard(props) {
    return props.venue ? <OwnerDashboardInner key={props.venue.id} {...props} /> : null;
}
