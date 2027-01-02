/**
 * Demo controls that have no working outcome yet. Each stays in the code so it
 * can come back once it does something real.
 */

/** "Your filters" in the filter sheet saved text but filtered nothing. */
export const SHOW_CUSTOM_FILTERS = false;

/**
 * Where the venue card's "Xh direct sun" number came from:
 * - 'forecast': today's hourly forecast (same as the Sun Forecast tab)
 * - 'curve': the venue's sun curve from the database
 * - 'estimate': neither was available, so the number is a placeholder
 */
export function sunHoursSource({ hasForecast = false, hasCurve = false } = {}) {
    if (hasForecast) return 'forecast';
    if (hasCurve) return 'curve';
    return 'estimate';
}
