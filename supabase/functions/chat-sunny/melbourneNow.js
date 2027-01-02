// The time in Melbourne for Sunny's hidden context, from the server's own clock. Without it Sunny
// only had the hour lines to go by, and offered "a morning brew" at half past three.
const clock = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Melbourne', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true,
});

/** e.g. "3:28pm, Saturday 2 January" */
export function melbourneNow(now = new Date()) {
    const p = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]));
    return `${p.hour}:${p.minute}${p.dayPeriod.toLowerCase().replace(/[^apm]/g, '')}, ${p.weekday} ${p.day} ${p.month}`;
}
