import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '../index.css';
import { CLAY_PIN_URLS, createClusterMarkerEl, createMarkerEl } from '../components/Map/mapPins.js';
import { PIN_FEATURES } from '../utils/pinFeatures.js';
import { UPDATE_KINDS } from '../utils/areaUpdates.js';
import { pinHitHeight, pinStand, sunPinView } from '../utils/sunPin.js';

// Standalone development entry; never imported by production HTML or the app.
// The real map needs a Mapbox token, so this lays the real pin elements on a
// drawn street plane, tilted the way mapboxgl.Marker tilts them (rotateX).
if (import.meta.env.DEV) {
  const PITCH = 45;
  const has = (...keys) => keys.map(key => {
    const { icon, kinds } = PIN_FEATURES.find(feature => feature.key === key);
    return { key, icon, label: kinds.length ? UPDATE_KINDS[kinds[0]].label : null };
  });
  const pins = [
    { name: 'Sunny courtyard', x: 22, y: 17, view: { score: 92, features: has('sun') } },
    { name: 'Fireplace lit', x: 74, y: 19, view: { score: 20, features: has('fireplace') } },
    { name: 'Heaters on', x: 18, y: 38, view: { score: 40, features: has('heaters') } },
    { name: 'Sun + umbrellas', x: 58, y: 37, view: { score: 88, features: has('sun', 'umbrellas') } },
    { name: 'Umbrellas up', x: 86, y: 45, view: { score: 60, features: has('umbrellas') } },
    { name: 'Air con on', x: 34, y: 57, view: { score: 55, features: has('aircon') } },
    { name: 'Selected', x: 72, y: 64, view: { score: 90, selected: true, features: has('sun') } },
    { name: 'Plain café', x: 14, y: 71, view: { score: 60, iconUrl: CLAY_PIN_URLS.coffee, emoji: '☕' } },
    { name: 'Shelter', x: 44, y: 22, view: { score: 40, features: has('shelter') } },
    { name: 'Sunny seat, raining', x: 42, y: 76, view: { score: 92, pinKey: 'rain', rainKind: 'raining', iconUrl: CLAY_PIN_URLS.pint, emoji: '🍺' } },
    { name: 'Fire + sun + heaters', x: 32, y: 92, view: { score: 90, features: has('fireplace', 'sun', 'heaters') } },
    { name: 'Night', x: 86, y: 84, view: { score: 0, nightMode: true, iconUrl: CLAY_PIN_URLS.cocktail, emoji: '🍸' } },
  ];
  const root = document.getElementById('root');
  root.style.cssText = `position:relative;width:390px;height:844px;overflow:hidden;background:#eef1ea;--ss-pin-hit-height:${pinHitHeight(PITCH)}px;--ss-pin-stand:${pinStand(PITCH)}`;
  root.innerHTML = `<svg width="390" height="844" style="position:absolute;inset:0" aria-hidden="true">
    <rect x="236" y="470" width="190" height="170" rx="10" fill="#cfe6c4"/><path d="M-20 700 C120 640 200 800 420 730" stroke="#b9dcf2" stroke-width="54" fill="none"/>
    <g stroke="#fff" stroke-width="16" fill="none"><path d="M0 130H390M0 300H390M0 460H390M0 620H390M70 0V844M210 0V844M330 0V844"/></g>
    <g fill="#e3ddcf"><rect x="88" y="150" width="104" height="60" rx="4"/><rect x="228" y="150" width="80" height="130" rx="4"/><rect x="88" y="322" width="100" height="118" rx="4"/><rect x="-10" y="150" width="62" height="130" rx="4"/><rect x="88" y="484" width="104" height="110" rx="4"/><rect x="350" y="322" width="60" height="118" rx="4"/><rect x="88" y="20" width="104" height="90" rx="4"/></g></svg>`;
  const place = (el, x, y, name) => {
    el.style.position = 'absolute';
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    // Anchor "bottom" and pitchAlignment "map", as in VenueMap.
    el.style.transform = `translate(-50%,-100%) rotateX(${PITCH}deg)`;
    el.style.transformOrigin = '50% 100%';
    root.append(el);
    const caption = document.createElement('span');
    caption.textContent = name;
    caption.style.cssText = `position:absolute;left:${x}%;top:calc(${y}% + 2px);transform:translateX(-50%);font:700 11px var(--font-sans);color:#334155;white-space:nowrap;background:#ffffffd9;border-radius:8px;padding:1px 5px`;
    root.append(caption);
  };
  pins.forEach(({ name, x, y, view }) => place(createMarkerEl({ ...sunPinView(view), venueName: name }), x, y, name));
  place(createClusterMarkerEl(12, {}), 58, 88, 'Cluster');
}
