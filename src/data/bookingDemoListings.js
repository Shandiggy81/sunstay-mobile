/**
 * The booking demo's six fictional Melbourne listings (BookingPreview, opened
 * with ?bookingPreview=1). Invented examples: not inventory, partners, real
 * listings or measured conditions. Every geometry and wind input below is
 * illustrative, and the page says so beside the results it produces.
 *
 * Geometry is the sun engine's (calculateBalconySunDay): `facing` is the
 * compass bearing the space opens to (null: open to the sky), `overhang` a
 * roof in metres, `obstructions` the walls or buildings that hide low sun.
 * `minLitShare: 1` means seats against the back wall: sun only counts once it
 * reaches them, not just the outer edge.
 */

export const BOOKING_DEMO_KINDS = Object.freeze([
  { key: 'hotel', label: 'Hotels', icon: 'hotel-views' },
  { key: 'stay', label: 'Short stays', icon: 'balcony-coffee' },
  { key: 'property', label: 'Properties', icon: 'courtyard-terrace' },
]);

// Every example is modelled at one point in central Melbourne.
export const BOOKING_DEMO_POINT = Object.freeze({ lat: -37.8136, lng: 144.9631 });

const balconyRoof = Object.freeze({ depth: 1.6, height: 2.4, balconyDepth: 2 });

export const BOOKING_DEMO_LISTINGS = Object.freeze([
  {
    id: 'first-light', kind: 'hotel', title: 'First Light Hotel', area: 'Melbourne CBD', space: 'East-facing balcony room',
    outdoor: 'East-facing covered balcony', icon: 'balcony-coffee', facing: 90, overhang: balconyRoof,
    pitch: 'Morning coffee outside', comfort: 'Illustrative: a covered balcony with seating near the rail.', rate: 245,
    inputs: ['Balcony faces east', 'Roof 1.6 m deep, 2.4 m above a 2 m deep floor'],
  },
  {
    id: 'amber-roof', kind: 'hotel', title: 'Amber Roof Hotel', area: 'Southbank', space: 'West-facing balcony suite',
    outdoor: 'West-facing open balcony', icon: 'hotel-views', facing: 270,
    pitch: 'Late afternoon on the balcony', comfort: 'Illustrative: an open balcony with less shelter from the wind.', rate: 310,
    inputs: ['Balcony faces west', 'No roof over the balcony'],
  },
  {
    id: 'garden-loft', kind: 'stay', title: 'Garden Loft Stay', area: 'Carlton', space: 'North-facing courtyard stay',
    outdoor: 'North-facing open patio', icon: 'courtyard-terrace', facing: 0,
    pitch: 'Lunch in the courtyard', comfort: 'Illustrative: a shaded dining area as well as an open patio.', rate: 185,
    inputs: ['Patio faces north', 'No roof over the patio (the shaded dining area isn’t modelled)'],
  },
  {
    id: 'bayside-studio', kind: 'stay', title: 'Bayside Studio Stay', area: 'St Kilda', space: 'West-facing terrace stay',
    outdoor: 'West-facing covered terrace', icon: 'sheltered-balcony', facing: 270, overhang: balconyRoof,
    pitch: 'Afternoon on the terrace', comfort: 'Illustrative: a roof gives shade, with sun toward the outer edge.', rate: 220,
    inputs: ['Terrace faces west', 'Roof 1.6 m deep, 2.4 m above a 2 m deep floor'],
  },
  {
    id: 'corner-lease', kind: 'property', title: 'The Corner Lease', area: 'Windsor', space: 'Commercial lease example',
    icon: 'windsock', pitch: 'Exposed street-side tables',
    seats: [
      {
        id: 'street', name: 'Street-side tables', count: 8, facing: 270,
        obstructions: [{ start: 200, end: 340, minAltitude: 30 }],
        wind: 'exposed', windNote: 'Open to the south and west on the corner',
      },
      {
        id: 'bench', name: 'Window bench under the awning', count: 4, facing: 0,
        overhang: { depth: 2, height: 2.6, minLitShare: 1 },
        wind: 'partly', windNote: 'The awning and shopfront break wind from the north',
      },
    ],
    inputs: [
      'Buildings opposite about 3 storeys high, across the street to the west',
      'Awning 2 m deep, 2.6 m above the footpath, over a bench against the window',
      'Corner open to the south and west',
    ],
  },
  {
    id: 'courtyard-lease', kind: 'property', title: 'The Courtyard Lease', area: 'Prahran', space: 'Commercial lease example',
    icon: 'courtyard-terrace', pitch: 'Sheltered courtyard tables',
    seats: [
      {
        id: 'courtyard', name: 'Courtyard tables', count: 12, facing: null,
        obstructions: [{ start: 0, end: 360, minAltitude: 30 }],
        wind: 'sheltered', windNote: 'Walls on all four sides',
      },
      {
        id: 'verandah', name: 'Covered verandah', count: 6, facing: 0,
        overhang: { depth: 2.4, height: 2.8, minLitShare: 1 },
        obstructions: [{ start: 0, end: 360, minAltitude: 30 }],
        wind: 'sheltered', windNote: 'Walls, with a roof overhead',
      },
    ],
    inputs: [
      'Courtyard walls about 2 storeys high on every side',
      'Verandah roof 2.4 m deep, 2.8 m above tables against the back wall',
    ],
  },
]);
