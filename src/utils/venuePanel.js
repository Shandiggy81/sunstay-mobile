/**
 * Where an open venue card goes. On a phone it covers the screen. On a computer it is a panel
 * beside the list, or over the list in a narrower window so the map keeps its room.
 * The widths match .ss-venue-dock in VenueCard.css and .ss-sidebar in MapFirstHome.css.
 */
export const COMPUTER_FROM = 1024;
export const PANEL_BESIDE_FROM = 1200;
const LIST = 390;
const PANEL = 452;
const GAP = 16;

/** @returns {'sheet'|'over-list'|'beside'} */
export function venueCardLayout(windowWidth) {
    if (!(windowWidth >= COMPUTER_FROM)) return 'sheet';
    return windowWidth >= PANEL_BESIDE_FROM ? 'beside' : 'over-list';
}

/** How much of the map's left side the open panel hides, in px. The map starts where the list ends. */
export function mapCoveredLeft(layout) {
    if (layout === 'beside') return GAP + PANEL;
    return layout === 'over-list' ? PANEL - LIST : 0;
}

/**
 * Moves a camera's centre into the part of the map that shows. An offset belongs to one move;
 * Mapbox keeps padding for every later one, which would leave the map off centre once the card closes.
 * With reduced motion Mapbox swaps a non-essential move for a jump that ignores the offset, so there
 * the move is essential but takes no time: still no animation. Spread it last, over the move's own options.
 */
export function panelOffset(coveredLeft, reducedMotion = false) {
    if (!(coveredLeft > 0)) return {};
    return { offset: [coveredLeft / 2, 0], ...(reducedMotion ? { essential: true, duration: 0 } : {}) };
}

/** fitBounds padding that keeps the venues clear of the panel. */
export const panelFitPadding = (coveredLeft, edge = 50) => (coveredLeft > 0
    ? { top: edge, right: edge, bottom: edge, left: edge + coveredLeft } : edge);
