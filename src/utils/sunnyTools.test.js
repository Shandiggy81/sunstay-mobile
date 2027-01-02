import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    parseChatSunnyResponse,
    validateToolCall,
    applySunnyToolCalls,
    buildSunnyContext,
    filtersForNow,
    toLlmMessages,
    postChatSunny,
    friendlyChatError,
} from './sunnyTools.js';
import { sunMomentsByVenue } from './sunMomentFilters.js';
import { APP_FILTER_IDS } from './filterIds.js';

describe('validateToolCall', () => {
    it('accepts setTimeOfDay minutes in 0–1439 and rounds', () => {
        const call = validateToolCall('setTimeOfDay', { todMinutes: 1080.4 });
        assert.deepEqual(call, { name: 'setTimeOfDay', args: { todMinutes: 1080 } });
    });

    it('clamps setTimeOfDay outside the day and rejects non-numbers', () => {
        assert.equal(validateToolCall('setTimeOfDay', { todMinutes: 2000 }).args.todMinutes, 1439);
        assert.equal(validateToolCall('setTimeOfDay', { todMinutes: -12 }).args.todMinutes, 0);
        assert.equal(validateToolCall('setTimeOfDay', { todMinutes: 'noon' }), null);
        assert.equal(validateToolCall('setTimeOfDay', {}), null);
    });

    it('accepts setFilters string arrays and drops junk', () => {
        const call = validateToolCall('setFilters', {
            tags: ['Rooftop', '  ', 7, 'Pet Friendly', 'x'.repeat(80)],
        });
        assert.equal(call.name, 'setFilters');
        assert.deepEqual(call.args.tags, ['Rooftop', 'Pet Friendly']);
    });

    it('keeps only filter ids the app has, in order and in the app\'s spelling', () => {
        const tags = (input) => validateToolCall('setFilters', { tags: input })?.args.tags;
        assert.deepEqual(tags(['moment-sunset', 'Pet Friendly', 'all-cafes', 'sunny-mode', 'all-stays']),
            ['moment-sunset', 'Pet Friendly', 'all-cafes', 'sunny-mode', 'all-stays']);
        assert.deepEqual(tags(['Hidden gem', 'Dog friendly']), ['Hidden gem', 'Dog friendly']);
        assert.deepEqual(tags([' rooftop ', 'wheelchair accessible']), ['Rooftop', 'Wheelchair Accessible']);
    });

    it('drops unknown, made-up, empty, too long and duplicate ids', () => {
        const call = validateToolCall('setFilters', {
            tags: ['Rooftop', 'all-bars', 'Rooftop Bars', '', '   ', 7, null, 'x'.repeat(80), 'rooftop', 'Shaded', 'Shaded'],
        });
        assert.deepEqual(call, { name: 'setFilters', args: { tags: ['Rooftop', 'Shaded'] } });
    });

    it('changes nothing when every id is unknown, but an empty list still clears', () => {
        assert.equal(validateToolCall('setFilters', { tags: ['all-bars'] }), null);
        assert.equal(validateToolCall('setFilters', { tags: ['Speakeasy vibes', '', 42] }), null);
        assert.deepEqual(validateToolCall('setFilters', { tags: [] }), { name: 'setFilters', args: { tags: [] } });
        const parsed = parseChatSunnyResponse({ reply: 'Here you go', toolCalls: [{ name: 'setFilters', args: { tags: ['all-bars'] } }] });
        assert.deepEqual(parsed.toolCalls, []);
    });

    it('still caps setFilters at 12 ids, counting only the kept ones', () => {
        const many = ['made-up', ...APP_FILTER_IDS];
        assert.ok(APP_FILTER_IDS.length > 12);
        assert.deepEqual(validateToolCall('setFilters', { tags: many }).args.tags, APP_FILTER_IDS.slice(0, 12));
    });

    it('rejects setFilters when tags is not an array', () => {
        assert.equal(validateToolCall('setFilters', { tags: 'Rooftop' }), null);
        assert.equal(validateToolCall('setFilters', null), null);
    });

    it('accepts panToVenue with a non-empty id', () => {
        assert.deepEqual(
            validateToolCall('panToVenue', { venueId: 'dv-13' }),
            { name: 'panToVenue', args: { venueId: 'dv-13' } },
        );
        assert.equal(validateToolCall('panToVenue', { venueId: '  ' }), null);
        assert.equal(validateToolCall('panToVenue', { venueId: 13 }), null);
    });

    it('ignores unknown tool names', () => {
        assert.equal(validateToolCall('dropDatabase', {}), null);
    });
});

describe('parseChatSunnyResponse', () => {
    it('reads the stable { reply, toolCalls } contract', () => {
        const parsed = parseChatSunnyResponse({
            reply: 'Golden hour it is.',
            toolCalls: [
                { name: 'setTimeOfDay', args: { todMinutes: 1080 } },
                { name: 'panToVenue', args: { venueId: 'dv-13' } },
            ],
        });
        assert.equal(parsed.reply, 'Golden hour it is.');
        assert.equal(parsed.toolCalls.length, 2);
        assert.equal(parsed.toolCalls[0].name, 'setTimeOfDay');
        assert.equal(parsed.toolCalls[1].args.venueId, 'dv-13');
    });

    it('maps Gemini generateContent functionCall parts into the contract', () => {
        const parsed = parseChatSunnyResponse({
            candidates: [{
                content: {
                    parts: [
                        { text: 'Golden hour — sliding you over.' },
                        { functionCall: { name: 'setTimeOfDay', args: { todMinutes: 1080 } } },
                        { function_call: { name: 'panToVenue', args: { venueId: 'dv-13' } } },
                    ],
                },
            }],
        });
        assert.equal(parsed.reply, 'Golden hour — sliding you over.');
        assert.equal(parsed.toolCalls.length, 2);
        assert.deepEqual(parsed.toolCalls[0], { name: 'setTimeOfDay', args: { todMinutes: 1080 } });
        assert.deepEqual(parsed.toolCalls[1], { name: 'panToVenue', args: { venueId: 'dv-13' } });
    });

    it('parses chat-completions-style tool_calls and stringified arguments', () => {
        const parsed = parseChatSunnyResponse({
            choices: [{
                message: {
                    content: 'Pulling up Chin Chin.',
                    tool_calls: [
                        {
                            function: {
                                name: 'panToVenue',
                                arguments: '{"venueId":"dv-13"}',
                            },
                        },
                    ],
                },
            }],
        });
        assert.equal(parsed.reply, 'Pulling up Chin Chin.');
        assert.deepEqual(parsed.toolCalls, [
            { name: 'panToVenue', args: { venueId: 'dv-13' } },
        ]);
    });

    it('drops invalid tool calls and never throws on garbage', () => {
        assert.deepEqual(parseChatSunnyResponse(null), { reply: '', toolCalls: [] });
        assert.deepEqual(parseChatSunnyResponse('nope'), { reply: '', toolCalls: [] });
        const parsed = parseChatSunnyResponse({
            reply: 'Trying.',
            toolCalls: [
                { name: 'setTimeOfDay', args: { todMinutes: 'later' } },
                { name: 'setFilters', args: { tags: ['Shaded'] } },
            ],
        });
        assert.equal(parsed.toolCalls.length, 1);
        assert.equal(parsed.toolCalls[0].name, 'setFilters');
    });
});

describe('applySunnyToolCalls', () => {
    it('runs known tools and returns a soft note for unknown venues', () => {
        const calls = [];
        const notes = applySunnyToolCalls(
            [
                { name: 'setTimeOfDay', args: { todMinutes: 720 } },
                { name: 'setFilters', args: { tags: ['Rooftop'] } },
                { name: 'panToVenue', args: { venueId: 'missing' } },
            ],
            {
                setTimeOfDay: (n) => calls.push(['tod', n]),
                setFilters: (tags) => calls.push(['filters', tags]),
                panToVenue: () => false,
            },
        );
        assert.deepEqual(calls, [
            ['tod', 720],
            ['filters', ['Rooftop']],
        ]);
        assert.equal(notes.length, 1);
        assert.match(notes[0], /can't see that venue/i);
    });

    it('swallows handler throws', () => {
        assert.doesNotThrow(() => applySunnyToolCalls(
            [{ name: 'setTimeOfDay', args: { todMinutes: 1 } }],
            { setTimeOfDay: () => { throw new Error('boom'); } },
        ));
    });
});

describe('buildSunnyContext', () => {
    it('packs slider time, selected venue, and viewport rows without transcript text', () => {
        const ctx = buildSunnyContext({
            timeOfDay: 1080,
            activeVenue: { id: 'dv-13', venueName: 'Chin Chin', lat: -37.8, lng: 144.97, notes: 'secret' },
            visibleById: {
                'dv-13': {
                    id: 'dv-13',
                    name: 'Chin Chin',
                    lat: -37.81561,
                    lng: 144.97038,
                    effective_sun: 0.8,
                    effective_wind: 0.3,
                    sun_now: 0.7,
                    wind_shelter_score: 0.5,
                    comfort_hint: 'sun',
                    canyon_aspect_hw: 1.2,
                },
            },
        });
        assert.equal(ctx.timeOfDay, 1080);
        assert.equal(ctx.activeVenue.id, 'dv-13');
        assert.equal(ctx.activeVenue.name, 'Chin Chin');
        assert.equal(ctx.activeVenue.notes, undefined);
        assert.equal(ctx.visibleVenues.length, 1);
        assert.equal(ctx.visibleVenues[0].effective_sun, 0.8);
        assert.equal(ctx.visibleVenues[0].comfort_hint, 'sun');
    });

    it('lists venues in sun for a moment first and names their moments', () => {
        // 50 viewport rows; only the last two have a horizon. Open sky gets
        // sunset drinks, a west wall does not.
        const rows = Array.from({ length: 50 }, (_, i) => ({ id: `v${i}`, name: `V${i}`, lat: -37.8136, lng: 144.9631 }));
        const westWall = Array.from({ length: 36 }, (_, s) => (s >= 21 && s <= 33 ? 60 : 0));
        const horizons = new Map([['v48', Array(36).fill(0)], ['v49', westWall]]);
        const now = new Date(Date.UTC(2026, 9, 14, 22, 0));   // 9am Melbourne
        const sunMomentsById = sunMomentsByVenue(rows, horizons, { now });
        const ctx = buildSunnyContext({ visibleById: rows, sunMomentsById, now });
        assert.equal(ctx.visibleVenues.length, 40);
        assert.deepEqual(ctx.visibleVenues.slice(0, 2).map((v) => v.id), ['v48', 'v49']);
        assert.ok(ctx.visibleVenues[0].sunMoments.includes('Sunset drinks'));
        assert.ok(ctx.visibleVenues[1].sunMoments.includes('Morning coffee'));
        assert.ok(!ctx.visibleVenues[1].sunMoments.includes('Sunset drinks'));
        assert.equal(ctx.visibleVenues[2].sunMoments, undefined);
    });

    it('drops each sun moment once it is over, so no morning coffee at 3pm', () => {
        const row = { id: 'v1', name: 'V1', lat: -37.8136, lng: 144.9631 };
        const sunMomentsById = new Map([['v1', ['coffee', 'lunch', 'afternoon', 'sunset']]]);
        const at = (hour, minute = 0) => {
            const now = new Date(Date.UTC(2026, 9, 14, hour - 11, minute));
            return buildSunnyContext({ visibleById: [row], sunMomentsById, now, forecast: { sunriseHour: 6.5, sunsetHour: 19.5, nowHour: hour } }).visibleVenues[0].sunMoments;
        };
        assert.deepEqual(at(9, 59), ['Morning coffee', 'Long lunch', 'Afternoon', 'Sunset drinks']);
        assert.deepEqual(at(10), ['Long lunch', 'Afternoon', 'Sunset drinks']);
        assert.deepEqual(at(15, 28), ['Afternoon', 'Sunset drinks']);
        assert.deepEqual(at(19, 29), ['Sunset drinks']);
        assert.equal(at(19, 30), undefined);
    });

    it('ignores a sun-moment filter once that part of the day is over', () => {
        const forecast = { sunsetHour: 19.5 };
        const at = (hour) => new Date(Date.UTC(2026, 9, 14, hour - 11));
        assert.deepEqual(filtersForNow(['moment-coffee', 'Rooftop'], forecast, at(9)), ['moment-coffee', 'Rooftop']);
        assert.deepEqual(filtersForNow(['moment-coffee', 'Rooftop'], forecast, at(17)), ['Rooftop']);
        assert.deepEqual(filtersForNow(['moment-sunset'], forecast, at(17)), ['moment-sunset']);
        assert.equal(filtersForNow(['moment-coffee'], forecast, at(17)), null, "the guest's own filters stay");
        assert.deepEqual(filtersForNow([], forecast, at(17)), [], 'an empty list on purpose still clears them');
    });

    it('works without sun moments', () => {
        const ctx = buildSunnyContext({ visibleById: [{ id: 'a', name: 'A' }], sunMomentsById: null });
        assert.equal(ctx.visibleVenues[0].sunMoments, undefined);
    });
});

describe('buildSunnyContext with a named place', () => {
    const near = { id: 'map-1', name: 'Map Cafe', lat: -37.81, lng: 144.96, sun_score_now: 80 };
    const sy = { id: 'sy-1', venueName: 'Matilda 159', suburb: 'South Yarra', lat: -37.834, lng: 144.98, tags: ['Outdoor Seating'] };
    const syOnMap = { id: 'sy-1', name: 'Matilda 159', lat: -37.834, lng: 144.98, sun_score_now: 65 };
    it('puts the place venues first, with their suburb, and says which place was asked', () => {
        const ctx = buildSunnyContext({ visibleById: [near], venues: [near, sy], place: { label: 'South Yarra', venues: [sy] } });
        assert.deepEqual(ctx.visibleVenues.map((v) => v.id), ['sy-1', 'map-1']);
        assert.equal(ctx.visibleVenues[0].suburb, 'South Yarra');
        assert.equal(ctx.placeAsked, 'South Yarra');
    });
    it('uses the map row for sun data and never lists a venue twice', () => {
        const ctx = buildSunnyContext({ visibleById: [near, syOnMap], venues: [near, sy], place: { label: '3141', venues: [sy] } });
        assert.deepEqual(ctx.visibleVenues.map((v) => v.id), ['sy-1', 'map-1']);
        assert.equal(ctx.visibleVenues[0].name, 'Matilda 159');
    });
    it('is unchanged without a place', () => {
        const ctx = buildSunnyContext({ visibleById: [near], venues: [near] });
        assert.deepEqual(ctx.visibleVenues.map((v) => v.id), ['map-1']);
        assert.equal('placeAsked' in ctx, false);
        const empty = buildSunnyContext({ visibleById: [near], venues: [near], place: { label: 'X', venues: [] } });
        assert.equal('placeAsked' in empty, false);
    });
});

describe('toLlmMessages', () => {
    it('maps chat bubbles to user/assistant turns and skips empty text', () => {
        const messages = toLlmMessages([
            { type: 'bot', text: "G'day" },
            { type: 'user', text: 'Show me Chin Chin' },
            { type: 'bot', text: '' },
        ]);
        assert.deepEqual(messages, [
            { role: 'assistant', content: "G'day" },
            { role: 'user', content: 'Show me Chin Chin' },
        ]);
    });
});

describe('postChatSunny', () => {
    it('POSTs messages + hidden sunnyContext with Authorization and apikey', async () => {
        const calls = [];
        const fetchImpl = async (url, init) => {
            calls.push({ url, init });
            return {
                ok: true,
                json: async () => ({ reply: 'On it.', toolCalls: [] }),
            };
        };
        const result = await postChatSunny({
            supabaseUrl: 'https://example.supabase.co/',
            anonKey: 'anon-key',
            accessToken: 'user-jwt',
            messages: [{ role: 'user', content: 'golden hour' }],
            sunnyContext: { timeOfDay: 1080, activeVenue: null, visibleVenues: [] },
            fetchImpl,
        });
        assert.equal(result.ok, true);
        assert.equal(calls[0].url, 'https://example.supabase.co/functions/v1/chat-sunny');
        assert.equal(calls[0].init.headers.Authorization, 'Bearer user-jwt');
        assert.equal(calls[0].init.headers.apikey, 'anon-key');
        const body = JSON.parse(calls[0].init.body);
        assert.equal(body.sunnyContext.timeOfDay, 1080);
        assert.equal(body.messages[0].content, 'golden hour');
    });

    it('returns ok:false on network failure without throwing', async () => {
        const result = await postChatSunny({
            supabaseUrl: 'https://example.supabase.co',
            anonKey: 'anon-key',
            fetchImpl: async () => { throw new Error('offline'); },
        });
        assert.equal(result.ok, false);
        assert.equal(result.error, 'offline');
    });
});

describe('friendlyChatError', () => {
    it('turns chat-sunny limit responses into a chat line', async () => {
        for (const [status, code, expected] of [
            [429, 'rate_limited', 'Sunny needs a breather — try again in a minute ☀️'],
            [429, 'daily_cap', "Sunny's had a big day — tap a suggestion below, or ask me again tomorrow ☀️"],
            [413, 'message_too_long', "That one's a bit long for me — try a shorter question?"],
        ]) {
            const result = await postChatSunny({
                supabaseUrl: 'https://example.supabase.co',
                anonKey: 'anon',
                messages: [{ role: 'user', content: 'hi' }],
                fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: code }) }),
            });
            assert.equal(result.ok, false);
            assert.equal(friendlyChatError(result.error, result.payload?.error), expected);
        }
    });

    it('keeps the breather line for a 429 without a readable body', () => {
        assert.equal(friendlyChatError('http_429'), 'Sunny needs a breather — try again in a minute ☀️');
        assert.equal(friendlyChatError('http_429', undefined), 'Sunny needs a breather — try again in a minute ☀️');
    });

    it('leaves other failures to the keyword fallback', () => {
        for (const error of ['http_500', 'http_502', 'offline', 'missing_supabase', null, undefined]) {
            assert.equal(friendlyChatError(error), null);
            assert.equal(friendlyChatError(error, 'daily_cap'), null);
        }
    });
});
