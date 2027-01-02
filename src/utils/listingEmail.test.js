import test from 'node:test';
import assert from 'node:assert/strict';
import { listingProblemEmail, SUNSTAY_EMAIL } from './listingEmail.js';

const read = (href) => {
    const url = new URL(href);
    return { to: url.pathname, subject: url.searchParams.get('subject'), body: url.searchParams.get('body') };
};

test('the email names the venue and links to it, without the rest of the address bar', () => {
    const mail = read(listingProblemEmail({ id: 'dv 1', venueName: 'Bar & Grill + Co?' }, 'https://example.com/?venue=old&q=mine#x'));
    assert.deepEqual(mail, {
        to: SUNSTAY_EMAIL,
        subject: 'Bar & Grill + Co? on SunStay',
        body: "What's wrong?\r\n\r\n\r\nhttps://example.com/?venue=dv%201",
    });
});

test('a venue with no name or id still gets a usable email', () => {
    assert.deepEqual(read(listingProblemEmail({}, 'https://example.com/')), { to: SUNSTAY_EMAIL, subject: 'A venue on SunStay', body: "What's wrong?\r\n\r\n" });
});
