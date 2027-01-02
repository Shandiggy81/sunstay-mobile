import { venueShareUrl } from './venueLink.js';

export const SUNSTAY_EMAIL = 'sunstayglobal@gmail.com';

/** A mailto: link about one venue's listing, with its name and link filled in so we know which one it is. */
export function listingProblemEmail(venue, href) {
    const name = String(venue?.venueName ?? venue?.name ?? '').trim() || 'A venue';
    const lines = ["What's wrong?", '', '', ...(venue?.id == null ? [] : [venueShareUrl(href, venue.id)])];
    return `mailto:${SUNSTAY_EMAIL}?subject=${encodeURIComponent(`${name} on SunStay`)}&body=${encodeURIComponent(lines.join('\r\n'))}`;
}
