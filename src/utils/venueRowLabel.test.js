import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { venueRowLabel } from './venueRowLabel.js';
import { nameContainsLabel } from './labelInName.js';

/** What the row's button shows, in screen order. */
const visible = ({ venueName, subtitle = null, sunLine = null, notes = [] }) =>
    [venueName, subtitle, sunLine, ...notes].filter(Boolean).join(' ');

describe('venueRowLabel', () => {
    it('says a café row as shown, then its clear-day sun, wind and feels-like in Celsius', () => {
        const row = {
            venueName: 'The Terrace',
            subtitle: 'Cafe · Melbourne',
            sunLine: 'In the sun until 2:14pm · Light wind',
            clearDay: 'Clear day: 14h 14m sun',
            windKmh: 10,
            condition: { state: 'sun', text: 'In the sun until 2:14pm', spoken: 'In the sun until 2:14pm' },
            feelsLike: 13,
        };
        const label = venueRowLabel(row);
        // The line already says the condition, so the name says it once.
        assert.equal(label, 'Venue: The Terrace. Cafe · Melbourne. In the sun until 2:14pm · Light wind. '
            + 'Clear day: 14h 14m sun. Wind 10 km/h. Feels like 13 degrees Celsius.');
        assert.equal(nameContainsLabel(label, visible(row)), true);
    });

    it('keeps reason lines in screen order and adds outdoor spaces and access after them', () => {
        const row = {
            venueName: 'Spleen Central',
            subtitle: 'Cocktail & wine bar · CBD',
            sunLine: 'Part sun until 8:20pm · Light wind',
            notes: ['Fireplace lit', 'Heated indoors'],
            windKmh: 7,
            outdoor: ['Rooftop'],
            condition: { state: 'part', text: 'Part sun until 8:20pm', spoken: 'Part sun until 8:20pm' },
            feelsLike: 14,
            amenities: ['Wheelchair accessible', 'Dog friendly'],
        };
        const label = venueRowLabel(row);
        assert.equal(label, 'Venue: Spleen Central. Cocktail & wine bar · CBD. Part sun until 8:20pm · Light wind. '
            + 'Fireplace lit. Heated indoors. Wind 7 km/h. Rooftop. Feels like 14 degrees Celsius. '
            + 'Wheelchair accessible, Dog friendly.');
        assert.equal(nameContainsLabel(label, visible(row)), true);
        // The rain test in e2e finds a reason between full stops.
        assert.ok(label.includes('. Heated indoors. '));
    });

    it('says the condition a Night or Rain badge shows, since screen readers skip the badge', () => {
        assert.equal(venueRowLabel({ venueName: 'Bar', sunLine: 'Calm', condition: { state: 'dark', text: 'After dark', spoken: 'After dark' } }),
            'Venue: Bar. Calm. After dark.');
        assert.equal(venueRowLabel({ venueName: 'Bar', condition: { state: 'rain', text: 'Raining', spoken: 'Raining' } }),
            'Venue: Bar. Raining.');
        assert.equal(venueRowLabel({ venueName: 'Bar', condition: { state: 'rain', text: 'Rain likely', spoken: 'Rain likely' } }),
            'Venue: Bar. Rain likely.');
        // Beside its badge the line keeps the time, so the name adds the state words alone.
        assert.equal(venueRowLabel({
            venueName: 'Bar', sunLine: 'Sun from 4pm · Calm',
            condition: { state: 'rain', text: 'Rain likely · sun from 4pm', spoken: 'Rain likely, sun from 4pm', short: 'Rain likely' },
        }), 'Venue: Bar. Sun from 4pm · Calm. Rain likely.');
        assert.equal(venueRowLabel({
            venueName: 'Bar', sunLine: 'Sunrise 6:02am · Calm',
            condition: { state: 'dawn', text: 'Before sunrise · sunrise 6:02am', spoken: 'Before sunrise, sunrise 6:02am', short: 'Before sunrise' },
        }), 'Venue: Bar. Sunrise 6:02am · Calm. Before sunrise.');
        assert.equal(venueRowLabel({ venueName: 'Bar', condition: { state: 'shade', text: 'In shade · sun from 2pm', spoken: 'In shade, sun from 2pm' } }),
            'Venue: Bar. In shade, sun from 2pm.');
    });

    it('never says a sun score or a number out of 100', () => {
        const label = venueRowLabel({
            venueName: 'Arbory Afloat', subtitle: 'Bar · Melbourne', sunLine: 'In the sun until 7:41pm · Calm', windKmh: 4,
            condition: { state: 'sun', text: 'In the sun until 7:41pm', spoken: 'In the sun until 7:41pm' }, feelsLike: 23, score: { state: 'score', value: 96 },
        });
        assert.doesNotMatch(label, /score|out of 100|\b96\b/i);
    });

    it('in rain, says the line without its rain word and the reason the venue leads', () => {
        const row = {
            venueName: 'Dick Whittington Tavern',
            subtitle: 'Tavern · St Kilda',
            sunLine: 'Calm',
            notes: [null, 'Fireplace', null],
            windKmh: 7,
            condition: { state: 'rain', text: 'Rain likely', spoken: 'Rain likely' },
            feelsLike: 22,
        };
        const label = venueRowLabel(row);
        assert.equal(label, 'Venue: Dick Whittington Tavern. Tavern · St Kilda. Calm. Fireplace. '
            + 'Wind 7 km/h. Rain likely. Feels like 22 degrees Celsius.');
        assert.equal(nameContainsLabel(label, visible(row)), true);
        assert.ok(label.includes('. Fireplace. '), 'the reason this venue leads in rain still reads');
    });

    it('gives a stay its sun moment without a sun condition or feels-like', () => {
        const row = {
            venueName: 'Quest St Kilda Bayside',
            subtitle: 'Serviced apartment · St Kilda',
            stayBadge: '☕ Morning 6:00am–10:00am · North-east side, Level 2 · Estimated',
        };
        const label = venueRowLabel(row);
        assert.equal(label, 'Venue: Quest St Kilda Bayside. Serviced apartment · St Kilda. '
            + '☕ Morning 6:00am–10:00am · North-east side, Level 2 · Estimated.');
        assert.equal(nameContainsLabel(label, visible(row)), true);
    });

    it('leaves out empty parts and never doubles a full stop', () => {
        assert.equal(venueRowLabel({ venueName: '  Rococo ', subtitle: '', sunLine: 'Sun has set.', notes: [null, ' '] }),
            'Venue: Rococo. Sun has set.');
        assert.equal(venueRowLabel({ venueName: '' }), 'Venue: Unnamed venue.');
        assert.equal(venueRowLabel({ venueName: 'Cafe', condition: { state: 'unknown', text: '' } }), 'Venue: Cafe.');
    });

    it('starts with "Venue:" so list rows stand apart from other buttons', () => {
        assert.match(venueRowLabel({ venueName: 'Mr Tulk' }), /^Venue: Mr Tulk\b/);
    });
});
