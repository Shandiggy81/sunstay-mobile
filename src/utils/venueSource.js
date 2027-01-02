/**
 * Where a venue's listing came from, for the venue card. Curated venues
 * (data_source null) show nothing. Imported City of Melbourne CLUE venues
 * must credit the council (CC BY 4.0) and OpenStreetMap, whose amenity tags
 * set most of their labels (ODbL). Venues added from OpenStreetMap itself
 * (data_source 'osm') must credit it too. Both say they aren't verified yet.
 */
export const CLUE_DATASET_URL = 'https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const OSM_LINK = { label: '© OpenStreetMap contributors', url: OSM_COPYRIGHT_URL };

/**
 * @param {object|null|undefined} venue
 * @returns {{ seats: string|null, credit: string, links: { label: string, url: string }[] }|null}
 */
export function venueSourceNote(venue) {
    if (venue?.data_source === 'osm') {
        return { seats: null, credit: 'Listing from OpenStreetMap contributors (ODbL). Not yet verified by SunStay.', links: [OSM_LINK] };
    }
    if (venue?.data_source !== 'clue') return null;
    const n = Number(venue.outdoor_seats);
    const seats = Number.isInteger(n) && n > 0 ? `${n} outdoor ${n === 1 ? 'seat' : 'seats'} (council count)` : null;
    return {
        seats,
        credit: 'Listing from City of Melbourne open data (CC BY 4.0), venue type from OpenStreetMap contributors (ODbL) where known. Not yet verified by SunStay.',
        links: [
            { label: 'City of Melbourne open data', url: CLUE_DATASET_URL },
            OSM_LINK,
        ],
    };
}
