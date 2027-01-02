import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import ClayIcon from './common/ClayIcon';
import VenueIcon from './common/VenueIcon';
import { venueIcon } from '../utils/clayIcons';
import { venueSunForecast } from '../utils/venueSun';
import { mapVenuePreview, previewSun, dismissPreviewSwipe } from '../utils/mapVenuePreview';
import { useVenueSunProfile } from '../hooks/useVenueSunProfile';
import { useMinuteNow } from '../hooks/useCafeRowSun.js';
import { useMicroclimateState } from '../context/MicroclimateContext';
import { lookupMicroclimateEntry } from '../utils/microclimate';
import { checkIsAccommodation } from '../utils/accommodation';
import './ExploreMapPresentation.css';

export default function MapVenuePreview({ venue, weather, onOpen, onClose, mapExpanded = false }) {
    const [photoFailed, setPhotoFailed] = useState(false);
    const reducedMotion = useReducedMotion();
    const dragged = useRef(false);
    const openButton = useRef(null);
    // The sun line reads the same buildings, reading, time control and minute as the
    // card it opens, so the two can't give different times.
    const stay = checkIsAccommodation(venue);
    const { horizon, loading } = useVenueSunProfile(stay ? null : venue?.id);
    const { byId, todMinutes } = useMicroclimateState();
    const microclimate = useMemo(() => lookupMicroclimateEntry(byId, venue?.id), [byId, venue?.id]);
    const minute = useMinuteNow();
    const view = useMemo(() => {
        const now = new Date(minute);
        const forecast = venueSunForecast({ venue, weather, now });
        return mapVenuePreview(venue, forecast, stay ? undefined : previewSun({
            venue, forecast, horizon, loading, microclimate, selectedMinutes: todMinutes, now,
        }));
    }, [venue, weather, stay, horizon, loading, microclimate, todMinutes, minute]);
    useEffect(() => { openButton.current?.focus({ preventScroll: true }); }, []);
    // The map's buttons, key and credits sit just above this (MapFirstHome.css), however tall the name makes it. The
    // last height stays set, so they don't jump between one venue's preview and the next.
    const card = useRef(null);
    useLayoutEffect(() => {
        const preview = card.current, home = preview.closest('.ss-map-first-home');
        if (!home) return undefined;
        const measure = () => home.style.setProperty('--home-preview-height', `${preview.offsetHeight}px`);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(preview);
        return () => observer.disconnect();
    }, []);

    return (
        <motion.div
            ref={card}
            role="region"
            aria-label={`${view.name} preview`}
            className={`ss-map-venue-preview absolute inset-x-3 z-[60] overflow-hidden lg:left-4 lg:right-auto lg:w-[400px] ${mapExpanded ? 'bottom-4' : 'bottom-[calc(env(safe-area-inset-bottom)+80px)] lg:bottom-4'}`}
            initial={reducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : 16 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.2}
            onPointerDownCapture={() => { dragged.current = false; }}
            onDragStart={() => { dragged.current = true; }}
            onDragEnd={(_, info) => {
                if (dismissPreviewSwipe({ offsetY: info.offset.y, velocityY: info.velocity.y })) onClose();
            }}
            onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
            style={{ touchAction: 'pan-x' }}
        >
            <button
                ref={openButton}
                type="button"
                onClick={event => { if (event.detail === 0 || !dragged.current) onOpen(venue); }}
                aria-label={`Open ${view.name} details.${view.subtitle ? ` ${view.subtitle}.` : ''}${view.sun ? ` ${view.sun.text}.` : ''}${view.amenities.length ? ` ${view.amenities.map(a => a.label).join(', ')}.` : ''}`}
                className="ss-map-venue-preview__open block min-h-11 w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600"
            >
                <span className="ss-map-venue-preview__main">
                    <span className="ss-map-venue-preview__image" aria-hidden="true">
                        {view.imageUrl && !photoFailed ? (
                            <img src={view.imageUrl} alt="" draggable={false} decoding="async" className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />
                        ) : <VenueIcon icon={venueIcon(venue)} size={52} />}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="ss-map-venue-preview__name line-clamp-2">{view.name}</span>
                        {view.subtitle ? <span className="ss-map-venue-preview__type"><VenueIcon icon={venueIcon(venue)} size={20} />{view.subtitle}</span> : null}
                        {view.sun ? (
                            <span className={`ss-map-venue-preview__sun ${view.sun.tone === 'sun' ? 'ss-map-venue-preview__sun--sunny' : ''}`}>
                                <ClayIcon name={view.sun.icon} size={20} />
                                <span>{view.sun.text}</span>
                            </span>
                        ) : null}
                    </span>
                </span>
                {view.amenities.length ? (
                    <span className="ss-map-venue-preview__amenities" aria-hidden="true">
                        {view.amenities.map(amenity => (
                            <span key={amenity.key} className="ss-map-venue-preview__amenity">
                                <ClayIcon name={amenity.icon} size={20} />
                                {amenity.short}
                            </span>
                        ))}
                    </span>
                ) : null}
            </button>
            <button
                type="button"
                aria-label="Close venue preview"
                onPointerDown={event => event.stopPropagation()}
                onClick={onClose}
                className="ss-map-venue-preview__close absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-pill active:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
                <X size={20} />
            </button>
        </motion.div>
    );
}
