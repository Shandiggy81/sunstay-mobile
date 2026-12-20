import { venueKind } from './venueKind.js';
import { propertyTypeCategory } from './propertyTypes.js';
import { normaliseTag, venueOfferings } from './venueOfferings.js';
import { updateKindsForArea } from './areaUpdates.js';

const FOOD_KINDS = new Set(['cafe', 'bakery', 'bar', 'pub', 'restaurant', 'takeaway']);
const tagsFor = venue => new Set((Array.isArray(venue?.tags) ? venue.tags : []).map(normaliseTag));
const hasTag = (tags, values) => values.some(value => tags.has(value));
// Device-local "Preview tags" replace the venue's own tags for the controls. Nothing is saved.
const withPreviewTags = (venue, previewTags) => Array.isArray(previewTags) ? { ...venue, tags: previewTags } : venue;

export const PARTNER_AREA_HINT = 'Got a beer garden, terrace or courtyard? Add it under Areas on the Listing tab to post updates for it.';

/** Outdoor access must be explicit. Facade-only room estimates are not balconies. */
export function partnerOutdoorSpace(baseVenue, previewTags) {
    const venue = withPreviewTags(baseVenue, previewTags);
    const kind = venueKind(venue), tags = tagsFor(venue);
    if (kind === 'stay') {
        const rooms = Array.isArray(venue.roomTypes) ? venue.roomTypes : [];
        const room = rooms.find(room => room?.hasBalcony === true || room?.hasOutdoorArea === true);
        if (venue.hasPool === true || hasTag(tags, ['pool', 'outdoor pool'])) return { label: 'pool area', icon: 'umbrella', communal: true };
        if (venue.hasTerrace === true || hasTag(tags, ['terrace', 'outdoor terrace'])) return { label: 'terrace', icon: 'deck', communal: true };
        if (room || venue.hasBalcony === true || hasTag(tags, ['balcony', 'private balcony'])) {
            const balcony = room?.hasBalcony === true || venue.hasBalcony === true || hasTag(tags, ['balcony', 'private balcony']);
            return { label: balcony ? 'balcony' : 'outdoor area', icon: balcony ? 'sunny-balcony' : 'deck', room };
        }
        return null;
    }
    if (!FOOD_KINDS.has(kind)) return null;
    if (venue.hasBeerGarden === true || hasTag(tags, ['beer garden']) || /beer garden/i.test(venue.typeLabel ?? '')) return { label: 'beer garden', icon: 'beer-garden' };
    if (venue.hasOutdoorArea === true || venue.hasOutdoorSeating === true || hasTag(tags, ['outdoor seating', 'outdoor tables', 'sunny terrace', 'terrace', 'deck', 'rooftop', 'garden', 'courtyard', 'beer garden'])) return { label: 'terrace', icon: 'courtyard-terrace' };
    return null;
}

const capitalise = text => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const COVERED_TAGS = ['covered', 'undercover', 'covered terrace', 'covered outdoor'];

/**
 * The areas a manager posts right-now updates for: their own list once saved
 * (partner tools' areas), else the main room plus the listing's outdoor space.
 * A stay has only a shared outdoor space (pool area, terrace); a private
 * balcony is the guest's, not somewhere staff report on.
 *
 * @returns {Array<{ id: string, name: string, kind: 'inside'|'covered'|'open' }>}
 */
export function partnerAreas(baseVenue, { previewTags, saved } = {}) {
    if (Array.isArray(saved) && saved.length) return saved.map(({ id, name, kind }) => ({ id, name, kind }));
    const venue = withPreviewTags(baseVenue, previewTags);
    const kind = venueKind(venue);
    const space = partnerOutdoorSpace(venue);
    if (kind === 'stay') return space?.communal ? [{ id: 'outside', name: capitalise(space.label), kind: 'open' }] : [];
    if (!FOOD_KINDS.has(kind)) return [];
    const areas = [{ id: 'inside', name: 'Main room', kind: 'inside' }];
    if (space) areas.push({ id: 'outside', name: capitalise(space.label), kind: hasTag(tagsFor(venue), COVERED_TAGS) ? 'covered' : 'open' });
    return areas;
}

const FIREPLACE_TAGS = ['fireplace', 'open fire', 'log fire'];
const FIRE_PIT_TAGS = ['fire pit', 'firepit', 'fire pits'];

/**
 * The updates one area offers. Air con, umbrellas and café blinds go with the
 * kind of area; a fireplace or fire pit only when the listing has one; a stay's
 * shared space has umbrellas, and heaters only when its listing says so.
 */
export function partnerAreaUpdateKinds(area, baseVenue, previewTags) {
    const venue = withPreviewTags(baseVenue, previewTags);
    const tags = tagsFor(venue);
    const heating = String(venue.heating ?? '');
    const stay = venueKind(venue) === 'stay';
    const has = {
        fireplace: venue.hasFireplace === true || /fireplace/i.test(heating) || hasTag(tags, FIREPLACE_TAGS),
        firepit: /fire ?pit/i.test(heating) || hasTag(tags, FIRE_PIT_TAGS),
        heaters: !stay || venue.hasHeaters === true || hasTag(tags, ['heaters', 'heated outdoor']),
    };
    return updateKindsForArea(area?.kind).filter(kind => (Object.hasOwn(has, kind) ? has[kind] : !stay || kind === 'umbrellas'));
}

/** The prompt shown under a food or drink venue's areas when none of them is outdoors. */
export function partnerAreaHint(areas, baseVenue, previewTags) {
    const venue = withPreviewTags(baseVenue, previewTags);
    return FOOD_KINDS.has(venueKind(venue)) && !areas.some(area => area.kind !== 'inside') ? PARTNER_AREA_HINT : null;
}

/** What a person reads for a tag. Stored tags and filter ids keep "Cozy", so nothing has to be renamed to match. */
export const tagLabel = tag => tag.replace(/\b([Cc])ozy\b/g, '$1osy');

const TAGS = {
    stay: ['Balcony', 'Pool', 'Terrace', 'Family Friendly', 'Dog Friendly', 'Pram Friendly', 'Accessible', 'Views'],
    food: ['Sunny Terrace', 'Dog Friendly', 'Pram Friendly', 'Family Friendly', 'Covered', 'Heaters', 'Cosy Inside', 'Garden'],
    pub: ['Beer Garden', 'Live Music', 'Sports Screens', 'Firepit', 'Cocktails', 'Late Night'],
};
export function partnerTagSuggestions(venue) {
    const kind = venueKind(venue);
    if (kind === 'stay') return TAGS.stay;
    if (!FOOD_KINDS.has(kind)) return ['Accessible', 'Family Friendly', 'Dog Friendly'];
    return [...TAGS.food, ...(['pub', 'bar'].includes(kind) ? TAGS.pub : [])];
}
export function partnerTagIcon(tag) {
    const known = venueOfferings({ tags: [tag] })[0]?.icon;
    if (known) return known;
    return ({ balcony: 'deck', terrace: 'deck', 'sunny terrace': 'sun', pool: 'umbrella', 'family friendly': 'family', firepit: 'fireplace', 'cosy inside': 'indoor-warmth', 'late night': 'night', 'sports screens': 'house', accessible: 'wheelchair' })[normaliseTag(tag)] ?? 'sparkles';
}
export function partnerType(venue) {
    const kind = venueKind(venue);
    if (kind === 'stay') return { label: propertyTypeCategory(venue.typeCategory), icon: propertyTypeCategory(venue.typeCategory) === 'Hotel' ? 'hotel-views' : 'house' };
    return { label: venue.typeLabel || 'Venue', icon: ({ cafe: 'coffee', bakery: 'coffee', bar: 'cocktail', pub: 'pint', restaurant: 'dining', takeaway: 'food-truck', other: 'house' })[kind] };
}
