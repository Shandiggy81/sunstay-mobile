/**
 * What the card says where a fact goes while the venue's full record is still
 * loading, or when it didn't load. "Not confirmed" is a statement about the
 * venue, so the card can only make it once the record is here.
 *
 * @param {{ loading?: boolean, error?: unknown }|null|undefined} details  from useVenueDetails; absent for a complete venue
 * @param {string} what  e.g. "opening hours"
 * @returns {string|null} null once the record is here
 */
export function detailsWaitLine(details, what) {
    if (details?.loading) return `Checking ${what}…`;
    if (details?.error) return `We couldn’t load ${what}.`;
    return null;
}
