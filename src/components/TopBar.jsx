import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, ChevronRight, ListFilter, MapPin, Search, X } from 'lucide-react';
import headerLogo from '../assets/logo-header-hd.webp';
import { presentWind } from '../utils/presentWind';
import { resolveFiltersControls } from '../utils/filtersControls';
import { headerWeatherSummary, describeWind } from '../utils/headerWeatherSummary';
import { weatherClayIcon } from '../utils/weatherClayIcon';
import { nextWeatherLayer } from '../utils/weatherLayers.js';
import ClayIcon from './common/ClayIcon.jsx';
import VenueIcon from './common/VenueIcon';
import { venueIcon } from '../utils/clayIcons';
import { searchSuggestions, nextSuggestionIndex } from '../utils/searchSuggestions.js';
import { venueTypeLabel } from '../utils/venueTypeLabel';
import HomePopover from './HomePopover.jsx';
import { homePreviewLabel } from '../utils/homeChrome.js';
import './ExploreHeader.css';
import './MapFirstTopBar.css';

const LOGO_W = 136;
const LOGO_H = 110;

/** Floating map controls; all weather, search and Sunny behavior remains shared. */
const suggestionType = venue => venueTypeLabel(venue?.typeLabel || venue?.vibe || '');

// weatherLayer / onWeatherLayerChange: the Rain and Wind switches, shared with the map's layers menu (App owns them).
const TopBar = ({ weather, onFiltersOpen, comfort, searchQuery = '', onSearchChange, onSearchSubmit, venues = null, onSuggestionSelect, previewMinutes, now, hidden = false, weatherLayer = null, onWeatherLayerChange, sharedVenueNotice = null }) => {
    const [open, setOpen] = useState(false);
    const weatherButton = useRef(null), weatherPanel = useRef(null);
    // Type-ahead: venues by name, then suburbs (utils/searchSuggestions.js).
    const [searchFocused, setSearchFocused] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const listboxId = useId();
    const typed = useDeferredValue(searchQuery);
    const suggestions = useMemo(
        () => (searchFocused && onSuggestionSelect ? searchSuggestions(typed, venues, { typeLabel: suggestionType }) : { venues: [], places: [] }),
        [searchFocused, typed, venues, onSuggestionSelect],
    );
    const options = useMemo(() => [
        ...suggestions.venues.map(s => ({ kind: 'venue', key: `v-${s.venue.id}`, ...s })),
        ...suggestions.places.map(p => ({ kind: 'place', key: `p-${p.label}`, ...p })),
        ...(suggestions.venues.length || suggestions.places.length ? [{ kind: 'all', key: 'all' }] : []),
    ], [suggestions]);
    const showSuggestions = searchFocused && options.length > 0;
    const choose = (option, input) => {
        if (!option) return;
        input?.blur?.();
        setSearchFocused(false);
        setActiveIndex(-1);
        if (option.kind === 'venue') onSuggestionSelect?.(option.venue);
        else if (option.kind === 'place') { onSearchChange?.(option.label); onSearchSubmit?.(); }
        else onSearchSubmit?.();
    };
    const reducedMotion = useReducedMotion();
    const detailsId = useId();
    const windView = presentWind(weather);
    const filtersUi = resolveFiltersControls();
    const summary = headerWeatherSummary(weather, { windView, comfort, now: now ?? new Date() });
    const hasDetails = summary.details.length > 0;
    const weatherOpen = open && !hidden && !showSuggestions && hasDetails;
    const previewLabel = homePreviewLabel({ minutes: previewMinutes, now, weather });

    useEffect(() => {
        if (hidden || showSuggestions || !hasDetails) setOpen(false);
    }, [hidden, showSuggestions, hasDetails]);

    useEffect(() => {
        if (!weatherOpen) return;
        const control = target => target?.closest?.('button,input,select,textarea,a[href],[tabindex],[contenteditable="true"]');
        const dialogOpen = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')]
            .some(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
        const focusTile = () => {
            if (!dialogOpen() && weatherButton.current?.getClientRects().length && !weatherButton.current.disabled) weatherButton.current.focus({ preventScroll: true });
        };
        const close = returnFocus => {
            setOpen(false);
            if (returnFocus) focusTile();
        };
        const outside = event => {
            if (weatherButton.current?.contains(event.target) || weatherPanel.current?.contains(event.target)) return;
            // Preserve a tapped control's focus; a background tap returns to the tile.
            close(false);
            if (!control(event.target)) requestAnimationFrame(() => {
                // Touch's compatibility mousedown can clear focus after pointerup.
                if (!control(document.activeElement)) focusTile();
            });
        };
        const escape = event => {
            if (event.key !== 'Escape' || event.defaultPrevented || dialogOpen()) return;
            event.preventDefault();
            close(!control(document.activeElement));
        };
        document.addEventListener('pointerup', outside);
        // Check dialog ownership before its bubbling Escape handler hides it.
        document.addEventListener('keydown', escape, true);
        return () => {
            document.removeEventListener('pointerup', outside);
            document.removeEventListener('keydown', escape, true);
        };
    }, [weatherOpen]);

    return (
        <motion.header hidden={hidden}
            initial={reducedMotion ? false : { y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
            className={`ss-explore-topbar ss-map-first-topbar ${showSuggestions ? 'ss-map-first-topbar--suggesting' : ''}`}
        >
            <div className="ss-map-first-topbar-row">
                <img src={headerLogo} alt="SunStay" width={LOGO_W} height={LOGO_H} draggable={false} decoding="async" className="ss-map-first-brand" />
                <div className="ss-home-weather-column">
                    <button ref={weatherButton} type="button" onClick={() => setOpen(value => !value)} disabled={!summary.details.length}
                        aria-label={[summary.temperature, summary.condition, summary.details.length ? describeWind(windView.speedKmh) : null, summary.details.length ? windView.speedLabel : null].filter(Boolean).join(', ')}
                        aria-expanded={weatherOpen} aria-controls={detailsId} className="ss-home-weather-card">
                        <ClayIcon name={weatherClayIcon(summary.condition, { isNight: weather?.isDay === false })} size={28} />
                        {/* The {' '} keeps words apart for the Label in Name check; grid and flex layout don't draw them. */}
                        <span className="ss-home-weather-copy"><strong>{summary.temperature}</strong>{' '}<span>{summary.condition}</span></span>
                        {summary.details.length > 0 && <>{' '}<span className="ss-home-weather-divider" /><ClayIcon name="windsock" size={22} />
                        <span className="ss-home-wind-copy"><strong>{describeWind(windView.speedKmh) ?? 'Wind unavailable'}</strong>{' '}<span>{windView.speedLabel ?? '–'}</span></span></>}
                    </button>
                    <div className="ss-home-layers">
                        {[['rain', 'Rain', 'Rain radar', 'rain'], ['wind', 'Wind', 'Wind map', 'windsock']].map(([id, label, name, icon]) => (
                            <button key={id} type="button" role="switch" aria-checked={weatherLayer === id} aria-label={name} className="ss-home-layer"
                                onClick={() => onWeatherLayerChange?.(nextWeatherLayer(weatherLayer, id))}>
                                <ClayIcon name={icon} size={24} /><span>{label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
            <div className="ss-home-search-row">
                <div className="ss-map-first-search-column">
                    <div className="ss-map-first-search-pill ss-chip ss-chip--info" role="search">
                        <Search size={16} aria-hidden="true" className="ss-map-first-search-icon" />
                        <input type="text" inputMode="search" aria-label="Search venues" placeholder="Find a sunny spot"
                            role="combobox" aria-autocomplete="list" aria-expanded={showSuggestions} aria-controls={listboxId}
                            aria-activedescendant={showSuggestions && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
                            value={searchQuery} onChange={event => { onSearchChange?.(event.target.value); setActiveIndex(-1); }}
                            onFocus={() => setSearchFocused(true)}
                            onBlur={() => { setSearchFocused(false); setActiveIndex(-1); }}
                            onKeyDown={event => {
                                if (showSuggestions && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                                    event.preventDefault();
                                    const step = event.key === 'ArrowDown' ? 1 : -1;
                                    setActiveIndex(index => nextSuggestionIndex(index, step, options.length));
                                    return;
                                }
                                if (event.key === 'Escape' && showSuggestions) { event.preventDefault(); setActiveIndex(-1); event.currentTarget.blur(); return; }
                                if (event.key !== 'Enter') return;
                                if (showSuggestions && activeIndex >= 0) { event.preventDefault(); choose(options[activeIndex], event.currentTarget); return; }
                                // The keyboard's Search key shows the results and drops the keyboard.
                                if (searchQuery.trim()) { event.preventDefault(); event.currentTarget.blur(); onSearchSubmit?.(); }
                            }}
                            autoComplete="off" spellCheck={false} enterKeyHint="search" />
                        {searchQuery && <button type="button" aria-label="Clear search"
                            className="ss-map-first-search-clear" onClick={() => onSearchChange?.('')}><X size={16} /></button>}
                        <HomePopover label="Preview time" triggerLabel={`${previewLabel}, Preview time`} className="ss-home-time" trigger={<><span>{previewLabel}</span><ChevronDown size={14} aria-hidden="true" /></>}>
                            <div id="explore-time-controls" />
                        </HomePopover>
                    </div>
                </div>
                {typeof onFiltersOpen === 'function' && filtersUi.headerVisible && (
                    <button type="button" onClick={event => { event.stopPropagation(); onFiltersOpen(event); }}
                        className="ss-explore-filter-button ss-map-first-filters" aria-label={filtersUi.headerAccessibleName} title={filtersUi.headerLabel}>
                        <ListFilter size={19} strokeWidth={2.25} aria-hidden="true" />
                    </button>
                )}
            </div>
            {showSuggestions ? (
                <ul id={listboxId} role="listbox" aria-label="Search suggestions" className="ss-search-suggestions">
                    {options.map((option, index) => (
                        <li key={option.key} id={`${listboxId}-${index}`} role="option" aria-selected={index === activeIndex}
                            className={`ss-search-suggestion ${index === activeIndex ? 'ss-search-suggestion--active' : ''} ${option.kind === 'all' ? 'ss-search-suggestion--all' : ''}`}
                            // Keep focus in the input until the tap lands, so the list doesn't vanish first.
                            onPointerDown={event => event.preventDefault()}
                            onClick={() => choose(option, document.activeElement)}>
                            {option.kind === 'venue' ? <>
                                <span className="ss-search-suggestion-icon"><VenueIcon icon={venueIcon(option.venue)} size={26} /></span>
                                <span className="ss-search-suggestion-text"><strong>{option.name}</strong>{option.detail ? <small>{option.detail}</small> : null}</span>
                            </> : option.kind === 'place' ? <>
                                <span className="ss-search-suggestion-icon"><MapPin size={18} aria-hidden="true" /></span>
                                <span className="ss-search-suggestion-text"><strong>{option.label}</strong><small>{option.count.toLocaleString('en-AU')} {option.count === 1 ? 'venue' : 'venues'}</small></span>
                            </> : <>
                                <span className="ss-search-suggestion-text"><strong>Show all results</strong></span>
                                <ChevronRight size={16} aria-hidden="true" />
                            </>}
                        </li>
                    ))}
                </ul>
            ) : null}
            {weatherOpen ? (
                <dl ref={weatherPanel} id={detailsId} className="ss-explore-weather-details ss-map-first-weather-details">
                    {summary.details.map(item => <div key={item.label} className="ss-explore-weather-detail">
                        <dt className="text-caption font-semibold text-slate-500">{item.label}</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-slate-800">{item.value}</dd>
                        {item.note ? <dd className="text-caption text-slate-500">{item.note}</dd> : null}
                    </div>)}
                </dl>
            ) : null}
            {!showSuggestions && !weatherOpen ? sharedVenueNotice : null}
        </motion.header>
    );
};

export default TopBar;
