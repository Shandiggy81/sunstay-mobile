/**
 * Map pins show the venue's own clay icon, large and on its own: the pin's
 * colour carries the sun level (a sunflower fill for full sun, a gold edge for
 * part sun, a grey edge for low). A venue condition (heaters on, cozy, rain,
 * cold, windy) still shows its marker beside the icon, which the partner
 * preview relies on to show a status change, and night shows a moon. Guests
 * never get the number: the accessible label says the same level in words
 * ("In the sun", "Part sun", "Little direct sun", "After dark").
 *
 * Pure, so the look of every pin state is testable without a map.
 */

export const SUN_PIN_TIERS = Object.freeze({
    full:     { bg: '#FFE7A3', border: '#fbbf24', text: '#0f172a' },
    part:     { bg: '#ffffff', border: '#fbbf24', text: '#0f172a' },
    low:      { bg: '#ffffff', border: '#d6d3ce', text: '#475569' },
    unknown:  { bg: '#ffffff', border: '#d6d3ce', text: '#475569' },
    selected: { bg: '#ffffff', border: '#fbbf24', text: '#0f172a' },
});

// Conditions show their marker beside the icon, for idle and selected pins.
const CONDITION_GLYPHS = Object.freeze({
    heater: '🔥',
    cozy: '🛋️',
    rain: '🌧',
    cold: '🥶',
    windy: '💨',
});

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

/**
 * @param {{ pinKey?: string, score?: number|null, emoji?: string|null, iconUrl?: string|null, selected?: boolean, highlighted?: boolean, night?: boolean, nightMode?: boolean }} input
 *   night: the sun is down at the map's time; the pin shows a moon, not 0.
 *   iconUrl: the venue's clay pin image (utils/clayVenuePins); the pin shows
 *   it in place of the emoji, which stays as the fallback if it fails to load.
 *   highlighted: the list row for this venue is hovered or focused (list ↔ map
 *   pairing). It raises the pin above every other, the selected one included.
 */
export function sunPinView({ pinKey = 'default', score = null, emoji = null, iconUrl = null, selected = false, highlighted = false, night = false, nightMode = false, skyKind, rainKind } = {}) {
    const skyLabel = rainKind === 'raining' ? 'Raining' : skyKind === 'rain' ? 'Rain likely' : skyKind === 'cloud' ? 'Cloudy' : null;
    const n = Number.isFinite(score) ? (skyLabel || night ? 0 : Math.round(score)) : null;
    const tier = selected ? 'selected' : sunTier(n);
    const style = SUN_PIN_TIERS[tier];
    const icon = typeof emoji === 'string' && emoji.trim() ? emoji.trim() : '📍';
    // No number on the pin: only a condition marker, or a moon after dark (every score is 0 then).
    const scoreText = n == null ? '' : CONDITION_GLYPHS[pinKey] ?? (night || nightMode ? '🌙' : '');
    return {
        tier,
        icon,
        iconUrl: typeof iconUrl === 'string' && iconUrl ? iconUrl : null,
        scoreText,
        bg: style.bg,
        border: style.border,
        text: style.text,
        label: nightMode || (night && n != null) ? 'After dark' : skyLabel ?? (n == null ? UNKNOWN_WORDS : TIER_WORDS[sunTier(n)]),
        // A selected or highlighted pin also gets a ring, so the cue is a
        // shape and not colour alone; highlighted also grows a little.
        ring: Boolean(selected || highlighted),
        raised: Boolean(highlighted),
        zIndex: highlighted ? 4 : tier === 'selected' ? 3 : tier === 'full' ? 2 : 1,
    };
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

/** Cluster bubbles grow a little with the count so busy areas read as busy. */
export function clusterSize(count) {
    const n = Number.isFinite(count) && count > 0 ? count : 1;
    if (n < 5) return 36;
    if (n < 15) return 42;
    return 48;
}

/**
 * A venue pin's accessible name: the venue, any sun-moment badge, then the
 * pin's sun label ("In the sun", or "After dark" at night). With the venue
 * first, a screen reader can tell the pins apart.
 */
export function pinAccessibleName({ venueName = null, momentBadge = null, label = null, liveNote = null } = {}) {
    return [venueName, momentBadge?.label, label, liveNote]
        .map(value => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
        .join(', ');
}
