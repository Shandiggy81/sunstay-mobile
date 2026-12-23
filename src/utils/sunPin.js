/**
 * What a map pin looks like. A pin with a reason to visit right now is a
 * glowing clay medallion of that reason: direct sun, a lit fireplace, heaters,
 * umbrellas, café blinds or air con (pinFeatures.js). Two stand side by side,
 * and a "+1" chip counts any more. A venue with none of them keeps a plain
 * white pin with its own clay icon: a gold edge for part sun, grey for low.
 *
 * Guests never get the number: the accessible label says the same level in
 * words ("In the sun", "Part sun", "Little direct sun", "After dark").
 *
 * Pure, so the look of every pin state is testable without a map.
 */
import { PIN_FEATURES_SHOWN } from './pinFeatures.js';

export const SUN_PIN_TIERS = Object.freeze({
    full:     { bg: '#FFE7A3', border: '#fbbf24', text: '#0f172a' },
    part:     { bg: '#ffffff', border: '#fbbf24', text: '#0f172a' },
    low:      { bg: '#ffffff', border: '#d6d3ce', text: '#475569' },
    unknown:  { bg: '#ffffff', border: '#d6d3ce', text: '#475569' },
    selected: { bg: '#ffffff', border: '#fbbf24', text: '#0f172a' },
});

// A small clay marker on a plain pin, for the weather or a cosy indoor spot.
const CONDITION_ICONS = Object.freeze({
    cozy: 'indoor-warmth',
    rain: 'rain',
    cold: 'cold-face',
    windy: 'windsock',
});

/** Clay pin images the markers need, for the asset test. */
export const PIN_MARKER_ICON_NAMES = Object.freeze([...Object.values(CONDITION_ICONS), 'night']);

// The pin's level in words, from the same tiers as its colour (sunTier), so the
// label never says more than the pin shows. The list and card say the hour's
// condition from the day model, with their own thresholds (outdoorVerdict.js).
const TIER_WORDS = Object.freeze({ full: 'In the sun', part: 'Part sun', low: 'Little direct sun' });
const UNKNOWN_WORDS = 'Forecast unavailable';

export function sunTier(score) {
    if (!Number.isFinite(score)) return 'unknown';
    if (score >= 75) return 'full';
    if (score >= 50) return 'part';
    return 'low';
}

/** What the sky says over a high reading: a pin never glows gold under rain or cloud. Null when it's clear or unknown. */
function pinSkyLabel({ skyKind, rainKind } = {}) {
    return rainKind === 'raining' ? 'Raining' : skyKind === 'rain' ? 'Rain likely' : skyKind === 'cloud' ? 'Cloudy' : null;
}

/**
 * @param {{ pinKey?: string, score?: number|null, emoji?: string|null, iconUrl?: string|null, selected?: boolean, highlighted?: boolean, night?: boolean, nightMode?: boolean, features?: Array<{ key: string, icon: string, label: string|null }> }} input
 *   night: the sun is down at the map's time; the pin shows a moon, not 0.
 *   iconUrl: the venue's clay pin image (utils/clayVenuePins); the pin shows
 *   it in place of the emoji, which stays as the fallback if it fails to load.
 *   highlighted: the list row for this venue is hovered or focused (list ↔ map
 *   pairing). It raises the pin above every other, the selected one included.
 *   features: pinFeatures() for this venue, in the order they lead the pin.
 */
export function sunPinView({ pinKey = 'default', score = null, emoji = null, iconUrl = null, selected = false, highlighted = false, night = false, nightMode = false, skyKind, rainKind, features = [] } = {}) {
    const skyLabel = pinSkyLabel({ skyKind, rainKind });
    const n = Number.isFinite(score) ? (skyLabel || night ? 0 : Math.round(score)) : null;
    const level = sunTier(n);
    // Selection adds a ring; the pin keeps saying why to go.
    const style = SUN_PIN_TIERS[selected && !features.length ? 'selected' : level];
    const icon = typeof emoji === 'string' && emoji.trim() ? emoji.trim() : '📍';
    return {
        tier: selected ? 'selected' : level,
        features: features.slice(0, PIN_FEATURES_SHOWN),
        more: Math.max(0, features.length - PIN_FEATURES_SHOWN),
        icon,
        iconUrl: typeof iconUrl === 'string' && iconUrl ? iconUrl : null,
        // Only on a plain pin, and never without a reading to base it on.
        marker: features.length || n == null ? null : CONDITION_ICONS[pinKey] ?? (night || nightMode ? 'night' : null),
        bg: style.bg,
        border: style.border,
        text: style.text,
        label: nightMode || (night && n != null) ? 'After dark' : skyLabel ?? (n == null ? UNKNOWN_WORDS : TIER_WORDS[level]),
        // A selected or highlighted pin also gets a ring, so the cue is a
        // shape and not colour alone; highlighted also grows a little.
        ring: Boolean(selected || highlighted),
        raised: Boolean(highlighted),
        zIndex: highlighted ? 4 : selected ? 3 : features.length ? 2 : 1,
    };
}

/** True when the reading says direct sun on the outdoor area, the sun is up and the sky isn't wet or cloudy. */
export function pinInSun({ score = null, pinKey = null, night = false, nightMode = false, skyKind, rainKind } = {}) {
    return !night && !nightMode && pinKey !== 'rain' && !pinSkyLabel({ skyKind, rainKind }) && sunTier(score) === 'full';
}

/**
 * Map pins lie on the tilted map plane (pitchAlignment 'map'), so a box
 * `h` px tall shows h·cos(pitch) px tall on screen: 44 px is ~31 px at the
 * default 45°. This is the box height that keeps 44 px on screen, capped for
 * steep pitches. The extra height is transparent space above the pin.
 */
export const PIN_TOUCH_PX = 44;
export function pinHitHeight(pitch, { max = 96 } = {}) {
    const degrees = Number.isFinite(pitch) ? Math.min(Math.max(pitch, 0), 89) : 0;
    return Math.min(max, Math.ceil(PIN_TOUCH_PX / Math.cos(degrees * Math.PI / 180) - 1e-9));
}

/**
 * How much to stretch a pin so it stands up on the tilted map. A pin lies on
 * the map plane, so at 45° a round one is drawn as a flat oval; stretching it
 * by 1/cos(pitch) from its foot makes it round again without moving it.
 */
export function pinStand(pitch, { max = 1.8 } = {}) {
    const degrees = Number.isFinite(pitch) ? Math.min(Math.max(pitch, 0), 89) : 0;
    return Math.min(max, Math.round(1000 / Math.cos(degrees * Math.PI / 180)) / 1000);
}

/** Cluster bubbles grow a little with the count so busy areas read as busy. */
export function clusterSize(count) {
    const n = Number.isFinite(count) && count > 0 ? count : 1;
    if (n < 5) return 36;
    if (n < 15) return 42;
    return 48;
}

/**
 * A venue pin's accessible name: the venue, any sun-moment badge, the pin's
 * sun label ("In the sun", or "After dark" at night), then what's switched on
 * and where ("Umbrellas up · Courtyard · preview"). With the venue first, a
 * screen reader can tell the pins apart.
 */
export function pinAccessibleName({ venueName = null, momentBadge = null, label = null, liveNote = null } = {}) {
    return [venueName, momentBadge?.label, label, liveNote]
        .map(value => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
        .join(', ');
}
