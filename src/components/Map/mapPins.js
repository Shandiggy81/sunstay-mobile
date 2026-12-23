/**
 * The map's pins and clusters as DOM elements for mapboxgl.Marker. What a pin
 * shows is decided in utils/sunPin.js and utils/pinFeatures.js; this file only
 * draws it, and mapPins.css styles it. No infinite CSS animation, filter or
 * backdrop blur, so a map full of pins stays cheap for the iOS compositor.
 */
import coffeeBadgeUrl from '../../assets/clay/coffee.webp';
import lunchBadgeUrl from '../../assets/clay/dining.webp';
import sunsetBadgeUrl from '../../assets/clay/cocktail.webp';
import { clayPinUrls } from '../../utils/clayVenuePins.js';
import { clusterSize, pinAccessibleName } from '../../utils/sunPin.js';
import { clayIconUrl } from '../common/ClayIcon.jsx';
import '../common/featureGlow.css';
import './mapPins.css';

/** 96px clay pin icons (utils/clayVenuePins), hashed or inlined by Vite. */
export const CLAY_PIN_URLS = clayPinUrls(import.meta.glob('../../assets/clay/pins/*.webp', { eager: true, import: 'default' }));
const MOMENT_BADGE_URLS = { coffee: coffeeBadgeUrl, dining: lunchBadgeUrl, cocktail: sunsetBadgeUrl };

const PIN_TAIL_SVG = (fill, stroke) =>
    `<svg width="18" height="11" viewBox="0 0 18 11" aria-hidden="true"><path d="M1 0 L9 10 L17 0" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/></svg>`;

function clayImage(url, size, className) {
    const img = document.createElement('img');
    img.width = size;
    img.height = size;
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    if (className) img.className = className;
    if (url) img.src = url;
    return img;
}

function paintMomentBadge(bubble, badge) {
    const url = badge && MOMENT_BADGE_URLS[badge.icon];
    let img = bubble.querySelector('.ss-pin-moment-badge');
    if (!url) {
        img?.remove();
        return;
    }
    if (!img) {
        // Absolute decoration: the marker's size and Mapbox's positioning stay as they were.
        img = clayImage(null, 20, 'ss-pin-moment-badge');
        img.setAttribute('aria-hidden', 'true');
        bubble.append(img);
    }
    if (img.getAttribute('src') !== url) img.src = url;
}

// One <img> per plain pin, reused across repaints. A failed URL is remembered on
// the element so later repaints keep the emoji instead of retrying it.
function paintPinIcon(icon, view) {
    const url = view.iconUrl && icon.dataset.failedSrc !== view.iconUrl ? view.iconUrl : null;
    if (!url) {
        if (icon.firstElementChild || icon.textContent !== view.icon) icon.textContent = view.icon;
        return;
    }
    let img = icon.firstElementChild;
    if (!img || img.tagName !== 'IMG') {
        icon.textContent = '';
        img = clayImage(null, 32);
        icon.append(img);
    }
    img.onerror = () => {
        icon.dataset.failedSrc = url;
        icon.textContent = view.icon;
    };
    if (img.getAttribute('src') !== url) img.src = url;
}

/** The medallions of a pin with something on, rebuilt only when what they show changes. */
function paintFeatures(bubble, view) {
    const key = `${view.features.map(feature => `${feature.key}:${feature.icon}`).join(' ')}+${view.more}`;
    if (bubble.dataset.painted === key) return;
    bubble.dataset.painted = key;
    bubble.querySelectorAll('.ss-pin-face, .ss-pin-more').forEach(part => part.remove());
    const parts = view.features.map(({ key: feature, icon }) => {
        const face = document.createElement('span');
        face.className = 'ss-pin-face';
        face.dataset.feature = feature;
        face.append(clayImage(clayIconUrl(icon), 48));
        return face;
    });
    if (view.more) {
        const more = document.createElement('span');
        more.className = 'ss-pin-more';
        more.textContent = `+${view.more}`;
        parts.push(more);
    }
    bubble.prepend(...parts);
}

export function paintMarkerEl(el, view) {
    const bubble = el.querySelector('.ss-pin-bubble');
    const icon = el.querySelector('.ss-pin-icon');
    const marker = el.querySelector('.ss-pin-marker');
    const tail = el.querySelector('.ss-pin-tail');
    if (!bubble || !icon || !marker || !tail) return;
    const lead = view.features[0]?.key ?? '';
    el.dataset.lead = lead;
    el.dataset.features = view.features.map(feature => feature.key).join(' ');
    bubble.style.setProperty('--pin-face', view.bg);
    bubble.style.setProperty('--pin-edge', view.border);
    paintFeatures(bubble, view);
    // A pin with a reason to go shows that reason; the venue's own icon is for plain pins.
    icon.hidden = Boolean(lead);
    if (!lead) paintPinIcon(icon, view);
    const markerUrl = view.marker ? CLAY_PIN_URLS[view.marker] : null;
    marker.hidden = !markerUrl;
    if (markerUrl && marker.getAttribute('src') !== markerUrl) marker.src = markerUrl;
    paintMomentBadge(bubble, view.momentBadge);
    if (tail.dataset.painted !== `${lead}${view.bg}${view.border}`) {
        tail.dataset.painted = `${lead}${view.bg}${view.border}`;
        // The tail takes the lead medallion's own colours (mapPins.css).
        tail.innerHTML = lead ? PIN_TAIL_SVG('var(--pin-foot)', 'var(--pin-rim)') : PIN_TAIL_SVG(view.bg, view.border);
    }
    // The venue first, so pins can be told apart ("Mr Tulk, After dark", not "After dark").
    el.setAttribute('aria-label', pinAccessibleName(view));
    el.dataset.activeKinds = view.activeKinds ?? '';
    el.dataset.updateSource = view.updateSource ?? '';
    el.title = view.liveNote ?? '';
    el.dataset.sunTier = view.tier;
    el.dataset.ring = view.ring ? 'true' : 'false';
    el.dataset.highlighted = view.raised ? 'true' : 'false';
    el.style.zIndex = String(view.zIndex ?? 1);
}

export function createMarkerEl(view) {
    const el = document.createElement('div');
    el.className = 'ss-sun-pin';
    el.setAttribute('role', 'button');
    const stand = document.createElement('div');
    stand.className = 'ss-pin-stand';
    const bubble = document.createElement('div');
    bubble.className = 'ss-pin-bubble';
    const icon = document.createElement('span');
    icon.className = 'ss-pin-icon';
    const marker = clayImage(null, 20, 'ss-pin-marker');
    bubble.append(icon, marker);
    const tail = document.createElement('div');
    tail.className = 'ss-pin-tail';
    stand.append(bubble, tail);
    el.append(stand);
    paintMarkerEl(el, view);
    return el;
}

export function createClusterMarkerEl(count, momentView) {
    const el = document.createElement('div');
    el.className = 'ss-cluster-pin';
    const inner = document.createElement('div');
    inner.className = 'ss-cluster-inner';
    el.appendChild(inner);
    updateClusterMarkerEl(el, count, momentView);
    return el;
}

export function updateClusterMarkerEl(el, count, { badge = null, matchCount = 0 } = {}) {
    const inner = el.querySelector('.ss-cluster-inner');
    if (!inner) return;
    const size = clusterSize(count);
    inner.style.width = `${size}px`;
    inner.style.height = `${size}px`;
    if (inner.firstChild?.nodeType === Node.TEXT_NODE) inner.firstChild.nodeValue = String(count);
    else inner.prepend(document.createTextNode(String(count)));
    paintMomentBadge(inner, badge);
    el.setAttribute('aria-label', badge ? `${count} venues, ${matchCount} with ${badge.label}` : `${count} venues`);
}
