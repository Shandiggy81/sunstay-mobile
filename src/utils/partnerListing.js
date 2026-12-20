import { areaRuleLines, menuView, outdoorChips, upcomingPartnerEvents } from './partnerTools.js';
import { tagLabel } from './partnerVenueControls.js';
import { serviceHoursSummary } from './partnerToday.js';

/** The partner preview's three tabs, the same for every partner type. */
export const PARTNER_TABS = Object.freeze([
    Object.freeze({ key: 'today', label: 'Today' }),
    Object.freeze({ key: 'sun', label: 'Sun' }),
    Object.freeze({ key: 'listing', label: 'Listing' }),
]);
const ROOMS_TAB = Object.freeze({ key: 'sun', label: 'Rooms' });

/** The tabs for one partner: a hotel's second tab holds its rooms and balconies, so it says Rooms. */
export function partnerTabs(profile) {
    return profile?.lead === 'rooms' ? PARTNER_TABS.map(tab => (tab.key === 'sun' ? ROOMS_TAB : tab)) : PARTNER_TABS;
}

/** Most tags a venue shows, as the tags editor allows. */
export const PARTNER_TAG_LIMIT = 8;

/**
 * Editors that open in a sheet over the tabs, titled and iconed as their
 * sections are today. The special's icon depends on the partner type
 * (SPECIAL_ICON in OwnerDashboard.jsx), so it has none here.
 */
export const PARTNER_SHEETS = Object.freeze({
    special: Object.freeze({ title: 'Special', icon: null }),
    events: Object.freeze({ title: 'Tonight & events', icon: 'live-music' }),
    hours: Object.freeze({ title: 'Service hours', icon: 'clock' }),
    access: Object.freeze({ title: 'Access facts', icon: 'wheelchair' }),
    areas: Object.freeze({ title: 'Areas', icon: 'courtyard-terrace' }),
    outdoor: Object.freeze({ title: 'Outdoor setup', icon: 'garden-table' }),
    menu: Object.freeze({ title: 'Menu and allergies', icon: 'dining' }),
    tags: Object.freeze({ title: 'Your venue’s tags', icon: 'sparkles' }),
    heating: Object.freeze({ title: 'Your heating info doesn’t match', icon: 'heater' }),
});

/** A stay's room types, pool and garden are edited on the Sun tab, beside the sun they change. */
const SUN_TAB_TASKS = new Set(['rooms', 'pool', 'garden']);

const HOURS_SOURCE = {
    set: null,
    listing: 'From your listing',
    'listing-unconfirmed': 'From your listing, not yet confirmed',
};

const EMPTY = {
    special: 'None set',
    events: 'None added yet',
    hours: 'Not set yet',
    access: 'Not filled in yet',
    outdoor: 'Not filled in yet',
    areas: 'Not set up yet',
    menu: 'Not filled in yet',
    tags: 'None yet',
};

/** One sheet's key, title and icon, or null when nothing opens in a sheet. */
export function partnerSheet(key) {
    return Object.hasOwn(PARTNER_SHEETS, key) ? { key, ...PARTNER_SHEETS[key] } : null;
}

/**
 * Where a Today task row leads: the guest view, the Sun tab with one editor
 * focused (a stay's room types, pool or garden), or a sheet over the tabs.
 *
 * @param {string} target a partnerTodayTasks() or partnerStayTasks() target
 * @returns {null | { view: 'guest' } | { tab: 'sun', focus: string } | { sheet: string }}
 */
export function partnerTaskDestination(target) {
    if (target === 'guest') return { view: 'guest' };
    if (SUN_TAB_TASKS.has(target)) return { tab: 'sun', focus: target };
    return partnerSheet(target) ? { sheet: target } : null;
}

function listWords(words) {
    return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

const capitalise = text => (text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : text);

/**
 * Access facts in one line: what is known, then what isn't yet
 * ("Step-free entry · Lift and toilet not sure yet"). Null when nothing is.
 */
export function accessSummary(access) {
    if (!access || typeof access !== 'object') return null;
    const known = [];
    const unsure = [];
    const steps = Number.isInteger(access.access_entry_steps) && access.access_entry_steps > 0 ? access.access_entry_steps : null;
    if (access.access_step_free_entry === true) known.push('Step-free entry');
    else if (access.access_step_free_entry === false || steps) known.push(steps ? `${steps} ${steps === 1 ? 'step' : 'steps'} at the entry` : 'Steps at the entry');
    else unsure.push('entry');
    if (access.access_lift === true) known.push('Lift');
    else if (access.access_lift === false) known.push('No lift');
    else unsure.push('lift');
    if (access.access_accessible_toilet === true) known.push('Accessible toilet');
    else if (access.access_accessible_toilet === false) known.push('No accessible toilet');
    else unsure.push('toilet');
    if (!known.length) return null;
    return [...known, unsure.length ? `${capitalise(listWords(unsure))} not sure yet` : null].filter(Boolean).join(' · ');
}

/** Outdoor setup as its guest-card chips in one line, or null. */
export function outdoorSetupSummary(outdoor) {
    const chips = outdoorChips(outdoor);
    return chips.length ? chips.map(chip => chip.label).join(' · ') : null;
}

/** "Main room · Covered terrace · rules for 1", or null before the manager names any. */
export function areasSummary(areas) {
    if (!Array.isArray(areas) || !areas.length) return null;
    const ruled = areaRuleLines(areas).length;
    return [...areas.map(area => area.name), ruled ? `rules for ${ruled}` : null].filter(Boolean).join(' · ');
}

/** "Vegan, Gluten-free options · allergy answer set", or null. */
export function menuSummary(menu) {
    const view = menuView(menu);
    if (!view) return null;
    return [view.options.join(', ') || null, view.allergens ? 'allergy answer set' : null].filter(Boolean).join(' · ');
}

/** "5 of 8 · Beer garden, Live music, Dog friendly and 2 more", or null without tags. */
export function tagsSummary(tags) {
    const list = (Array.isArray(tags) ? tags : []).filter(tag => typeof tag === 'string' && tag.trim()).map(tag => tag.trim());
    if (!list.length) return null;
    const shown = list.slice(0, 3);
    const more = list.length - shown.length;
    return `${list.length} of ${PARTNER_TAG_LIMIT} · ${shown.map(tagLabel).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

/** The next event, and how many are coming up, or null when none is. */
export function eventsSummary(events, clock) {
    const upcoming = upcomingPartnerEvents(events, { ...clock, limit: Infinity });
    if (!upcoming.length) return null;
    const [next] = upcoming;
    const line = `${next.title} · ${next.when}`;
    return upcoming.length === 1 ? line : `${upcoming.length} coming up · next ${line}`;
}

/** The deal saved on this device, or null. */
function specialSummary(tools) {
    const deal = typeof tools?.happyHour?.deal === 'string' ? tools.happyHour.deal.trim() : '';
    return deal ? `“${deal}”` : null;
}

/**
 * The Listing tab: one row per editor, each with what it holds now. Rows open
 * their editor in a sheet (partnerSheet). Pubs set today's special from
 * Today's list; stays have no special task, so theirs is listed here.
 *
 * @param {object} input
 * @param {{ lead: string, specials: boolean, events: boolean }} input.profile partnerProfile()
 * @param {object|null} [input.tools] usePartnerTools()'s tools
 * @param {{ hours: object, source: string }|null} [input.serviceHours] partnerServiceHours()
 * @param {string[]} [input.tags] the tags editor's tags
 * @param {{ today: string, nowMinutes: number }} [input.clock] partnerClock()
 * @returns {Array<{ key: string, title: string, icon: string|null, value: string, empty: boolean, note: string|null }>}
 */
export function partnerListingRows({ profile, tools = null, serviceHours = null, tags = [], clock = {} } = {}) {
    const rows = [];
    const row = (key, value, note = null) => rows.push({ key, ...PARTNER_SHEETS[key], value: value ?? EMPTY[key], empty: value == null, note: value == null ? null : note });
    const service = profile?.lead === 'service';
    if (!service && profile?.specials) row('special', specialSummary(tools));
    if (profile?.events) row('events', eventsSummary(tools?.events, clock));
    if (service) row('hours', serviceHoursSummary(serviceHours?.hours), HOURS_SOURCE[serviceHours?.source] ?? null);
    row('access', accessSummary(tools?.access));
    if (service) row('areas', areasSummary(tools?.areas));
    if (service) row('outdoor', outdoorSetupSummary(tools?.outdoor));
    if (service) row('menu', menuSummary(tools?.menu));
    row('tags', tagsSummary(tags));
    return rows;
}
