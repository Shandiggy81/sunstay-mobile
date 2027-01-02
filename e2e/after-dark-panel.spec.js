import { test, expect } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';
import { weather } from './fixtures/weather.js';

const DAY = '2026-10-19';
const NOW = new Date(`${DAY}T04:00:00Z`); // 3pm Melbourne (AEDT)
const titles = ['The Clockmaker', 'An Evening on Stage', 'Laneway Jazz'];
const show = (id, name, hour, music, venue, latitude, longitude, min) => ({
  id, name, url: `https://www.ticketmaster.com.au/event/${id}`,
  dates: { start: { localDate: DAY, localTime: `${hour}:00:00` },
    timezone: 'Australia/Melbourne', status: { code: 'onsale' } },
  classifications: [{ primary: true, segment: { name: music ? 'Music' : 'Arts & Theatre' },
    genre: { name: music ? 'Jazz' : 'Theatre' } }],
  priceRanges: [{ type: 'standard', currency: 'AUD', min, max: min }],
  _embedded: { venues: [{ name: venue, location: { latitude, longitude } }] },
});
const access = 'Wheelchair spaces in the stalls. Call the box office to book.';
const withVenue = (event, details) => { Object.assign(event._embedded.venues[0], details); return event; };
const events = [
  // The same show listed first as a package: still one row, named and priced as the show ("From $45").
  show('fixture-theatre-1-vip', `${titles[0]} (VIP Package)`, 19, false, 'Athenaeum Theatre One', '-37.8152', '144.9677', 250),
  withVenue(show('fixture-theatre-1', titles[0], 19, false, 'Athenaeum Theatre One', '-37.8152', '144.9677', 45),
    { city: { name: 'Melbourne' }, accessibleSeatingDetail: `<p>${access}</p>` }),
  withVenue(show('fixture-theatre-2', titles[1], 19, false, 'Melbourne Town Hall', '-37.8149', '144.9663', 55),
    { city: { name: 'Melbourne' } }),
  show('fixture-music-1', `${titles[2]} (18+ Event)`, 21, true, 'Sample Jazz Room', '-37.8161', '144.9680', 35),
];
// About 6 km north of Flinders St Station: listed only in the wider reach.
const farTitle = 'Northside Songbook';
const farShow = show('fixture-music-far', farTitle, 20, true, 'Sample Hall North', '-37.7643', '144.9671', 25);
farShow.dates.start.localTime = '22:30:00'; // "10:30pm" overruns a 56px time column into the icon

// A show time's text never runs into its row's category icon (the <time> box is the column, so measure the text).
const timesClearOfIcons = rows => rows.evaluateAll(list => list.filter(row => {
  const range = document.createRange();
  range.selectNodeContents(row.querySelector('time'));
  return range.getBoundingClientRect().right > row.querySelector('.ss-after-dark-category > :first-child').getBoundingClientRect().left;
}).map(row => row.querySelector('time').textContent));
const forecast = structuredClone(weather);
forecast.current.time = `${DAY}T15:00`;
forecast.hourly.temperature_2m[19] = 15;
forecast.hourly.temperature_2m[21] = 13;
forecast.hourly.precipitation_probability[21] = 60;

async function openPanel(page, baseURL, respond = route => route.fulfill({ json: { _embedded: { events } } })) {
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') return route.fulfill({ json: forecast });
    if (url.origin === FAKE_SUPABASE_URL && url.pathname === '/functions/v1/events-tonight') return respond(route);
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  const mode = page.getByRole('group', { name: 'Home sheet mode', exact: true });
  await mode.getByRole('button', { name: 'After Dark', exact: true }).click();
  return page.locator('section.ss-after-dark-panel');
}

async function capture(page, testInfo, name) {
  await page.waitForFunction(() => {
    const sheet = document.querySelector('.ss-mobile-sheet--after-dark');
    return !sheet || Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight) <= 1;
  });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: 'disabled' });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}

async function expectNoSidewaysScroll(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
}

for (const [width, height] of [[390, 844], [320, 568], [1440, 900]]) {
  test.describe(`After Dark panel at ${width}x${height}`, () => {
    const phone = width < 1024;
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone });

    test('shares the evening forecast and only shows a different forecast on a later row', async ({ page, baseURL }, testInfo) => {
      const panel = await openPanel(page, baseURL);
      await expect(panel).toHaveAccessibleName("Tonight's events");
      await expect(panel.getByText('City forecast at 7pm: 15°, dry, light wind', { exact: true })).toBeVisible();
      await expect(panel.getByRole('status').filter({ hasText: 'Walk times from Flinders St Station' })).toBeVisible();
      await expect(panel.getByText('Tonight nearby', { exact: true })).toHaveCount(0);
      await expect(panel.getByText(/Monday night/)).toHaveCount(0);
      const rows = panel.getByRole('article');
      await expect(rows).toHaveCount(3);
      if (phone) await expect(page.getByRole('heading', { name: "Tonight's events", level: 2, exact: true })).toBeVisible();
      else await expect(page.getByRole('complementary').filter({ has: panel })).toBeVisible();

      for (const [index, title] of titles.entries()) {
        const row = rows.filter({ has: page.getByRole('heading', { name: title, level: 3, exact: true }) });
        await expect(row.locator('h3')).toHaveText(title);
        await expect(row.locator('time')).toHaveText(index === 2 ? '9pm' : '7pm');
        if (index === 2) await expect(row.getByText('At 9pm: 13°, 60% chance of rain, light wind')).toBeVisible();
        else await expect(row.locator('.ss-after-dark-forecast')).toHaveCount(0);
        const tickets = row.getByRole('link', { name: `Tickets for ${title}, on Ticketmaster`, exact: true });
        await expect(tickets).toHaveText('Tickets');
        await expect(row.locator('.ss-after-dark-category')).toHaveText(
          ['Theatre · Athenaeum Theatre One, Melbourne', 'Theatre · Melbourne Town Hall', 'Live music · Sample Jazz Room'][index]);
        await expect(row.locator('.ss-after-dark-when')).toHaveText(/^\d+\smin walk$/);
      }
      const clockmaker = rows.filter({ has: page.getByRole('heading', { name: titles[0], level: 3, exact: true }) });
      await expect(clockmaker.locator('.ss-after-dark-price')).toHaveText('From $45');
      await expect(clockmaker.locator('.ss-after-dark-access')).toHaveText(`Access: ${access}`);
      await expect(rows.locator('.ss-after-dark-access')).toHaveCount(1);
      expect(await timesClearOfIcons(rows)).toEqual([]);
      await expect(panel.locator('.ss-after-dark-source')).toContainText('Events from Ticketmaster for Monday 19 October');
      await expect(panel.locator('.ss-after-dark-source')).toContainText('Many pub gigs and comedy nights sell tickets elsewhere');
      const reach = panel.getByRole('group', { name: 'How far', exact: true });
      await expect(reach.getByRole('button', { name: 'Nearby', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(reach.getByRole('button', { name: 'Wider Melbourne', exact: true })).toHaveAttribute('aria-pressed', 'false');
      for (const control of await panel.getByRole('button').or(panel.getByRole('link')).all()) {
        const target = await control.boundingBox();
        expect(target.height).toBeGreaterThanOrEqual(44);
        expect(target.width).toBeGreaterThanOrEqual(44);
      }
      await expectNoSidewaysScroll(page);
      await capture(page, testInfo, `events-${width}`);

      if (phone) {
        await panel.locator('.ss-after-dark-results').evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
        await capture(page, testInfo, `events-${width}-scrolled`);
        const categories = panel.getByRole('group', { name: 'Event category', exact: true });
        await categories.getByRole('button', { name: 'Theatre', exact: true }).tap();
        await expect(rows).toHaveCount(2);
        await expect(rows.filter({ hasText: titles[2] })).toHaveCount(0);
        await expectNoSidewaysScroll(page);
        await categories.getByRole('button', { name: 'Live music', exact: true }).tap();
        await expect(panel.getByText('City forecast at 9pm: 13°, 60% chance of rain, light wind')).toBeVisible();
        await expect(rows.locator('.ss-after-dark-forecast')).toHaveCount(0);
      }
    });
  });
}

// 340px is what Safari leaves on an iPhone 14 on its side. The rows above the events fill that, so the panel has to scroll.
test.describe('with the phone on its side', () => {
  test.use({ viewport: { width: 844, height: 340 }, isMobile: true, hasTouch: true });

  test('a swipe that starts on the words or on the categories reaches the events', async ({ page, baseURL }) => {
    const panel = await openPanel(page, baseURL);
    const tickets = panel.getByRole('article').first().getByRole('link', { name: /^Tickets for / });
    await expect(tickets).toBeVisible();
    const finger = await page.context().newCDPSession(page);
    for (const start of [panel.locator('.ss-after-dark-origin'), panel.getByRole('button', { name: 'Comedy', exact: true })]) {
      await panel.evaluate(element => element.scrollTo({ top: 0, behavior: 'instant' }));
      await expect(tickets).not.toBeInViewport();
      const { x, y, height } = await start.boundingBox();
      const at = up => [{ x: x + 20, y: y + height / 2 - up }];
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      for (let up = 10; up <= 150; up += 10) {
        await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(up) });
        await page.waitForTimeout(16);
      }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(tickets).toBeInViewport({ ratio: 1 });
    }
  });
});

for (const [width, height] of [[390, 844], [320, 568]]) {
  test(`Wider Melbourne is opt-in at ${width}px: one request at 10 km, and Nearby comes back from memory`, async ({ page, baseURL }, testInfo) => {
    await page.setViewportSize({ width, height });
    const radii = [];
    const panel = await openPanel(page, baseURL, route => {
      radii.push(new URL(route.request().url()).searchParams.get('radius'));
      return route.fulfill({ json: { _embedded: { events: [...events, farShow] } } });
    });
    const rows = panel.getByRole('article');
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: farTitle })).toHaveCount(0);
    const reach = panel.getByRole('group', { name: 'How far', exact: true });
    await reach.getByRole('button', { name: 'Wider Melbourne', exact: true }).click();
    await expect(reach.getByRole('button', { name: 'Wider Melbourne', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(4);
    await expect(panel.getByRole('status').filter({ hasText: 'Within 10 km of Flinders St Station' })).toBeVisible();
    const far = rows.filter({ has: page.getByRole('heading', { name: farTitle, level: 3, exact: true }) });
    await expect(far.locator('.ss-after-dark-when')).toHaveText(/^\d+\.\d\skm away$/);
    await expect(far.locator('time')).toHaveText('10:30pm');
    expect(await timesClearOfIcons(rows)).toEqual([]);
    expect(radii).toEqual(['3', '10']);
    for (const control of await reach.getByRole('button').all()) {
      const target = await control.boundingBox();
      expect(target.height).toBeGreaterThanOrEqual(44);
      expect(target.width).toBeGreaterThanOrEqual(44);
    }
    await expectNoSidewaysScroll(page);
    await panel.locator('.ss-after-dark-results').evaluate(el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
    await capture(page, testInfo, `wider-${width}`);
    await reach.getByRole('button', { name: 'Nearby', exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(panel.getByRole('status').filter({ hasText: 'Walk times from Flinders St Station' })).toBeVisible();
    expect(radii).toEqual(['3', '10']);
  });
}

test('shows three loading rows, then the unchanged empty state', async ({ page, baseURL }, testInfo) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  try {
    const panel = await openPanel(page, baseURL, async route => {
      await pending;
      await route.fulfill({ json: { _embedded: { events: [] } } });
    });
    await expect(panel.getByText("Loading tonight's events", { exact: true })).toBeAttached();
    await expect(panel.locator('.ss-after-dark-skeleton')).toHaveCount(3);
    await capture(page, testInfo, 'loading-390');
    release();
    await expect(panel.getByText('No shows listed near here tonight.')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Cosy spots', exact: true })).toBeVisible();
    await expect(panel.getByText(/City forecast at/)).toHaveCount(0);
    await capture(page, testInfo, 'empty-390');
    await panel.getByRole('group', { name: 'How far', exact: true }).getByRole('button', { name: 'Wider Melbourne', exact: true }).click();
    await expect(panel.getByText('No shows listed within 10 km tonight.')).toBeVisible();
  } finally {
    release();
  }
});

test('independent music source keeps Ticketmaster, deduplicates and credits Live Music Locator', async ({page,baseURL}) => {
  await page.setViewportSize({width:320,height:568});
  const local = {id:'e9afb140-b15e-4937-ae35-78ab0cf17557', name:'Neighbourhood Jazz', status:'confirmed',
    start_timestamp:`${DAY}T19:30:00+11:00`, information_tags:['Free entry'], prices:[],
    venue:{name:'Sample Music Bar',latitude:-37.8152,longitude:144.9677}};
  const twin = {...local, id:'e9afb140-b15e-4937-ae35-78ab0cf17558', name:'Laneway Jazz (18+ Event)', start_timestamp:`${DAY}T21:00:00+11:00`,
    venue:{name:'Sample Jazz Room',latitude:-37.8161,longitude:144.9680}};
  const panel = await openPanel(page, baseURL, route=>route.fulfill({json:{_embedded:{events},
    liveMusicLocator:{status:'ready',events:[local,twin],fetchedAt:NOW.toISOString()}}}));
  await expect(panel.getByRole('article')).toHaveCount(4);
  const row=panel.getByRole('article',{name:'Neighbourhood Jazz'});
  await expect(row.getByText('Free',{exact:true})).toBeVisible();
  await expect(row.getByRole('link',{name:'Event details for Neighbourhood Jazz, on Live Music Locator'})).toHaveAttribute('href','https://lml.live/gigs/'+local.id);
  await expect(panel.locator('.ss-after-dark-source')).toContainText('Data courtesy of Live Music Locator');
  await expect(panel.getByRole('link',{name:'Live Music Locator',exact:true})).toHaveAttribute('href','https://lml.live');
  await expectNoSidewaysScroll(page);
});

test('One Ticket comedy appears with an original booking link and scoped credit',async({page,baseURL})=>{
  await page.setViewportSize({width:320,height:568});
  const event={slug:'sample-comedy',name:'Basement Comedy',start_timestamp:`${DAY}T19:30:00+11:00`,venue:{name:'Reviewed Bar',latitude:-37.815,longitude:144.96},bookUrl:'https://oneticket.com.au/e/sample-comedy',priceFrom:null,isFree:false};
  const panel=await openPanel(page,baseURL,route=>route.fulfill({json:{_embedded:{events},oneTicket:{status:'ready',events:[event],fetchedAt:NOW.toISOString()}}}));
  await expect(panel.getByRole('article')).toHaveCount(4);
  await panel.getByRole('button',{name:'Comedy',exact:true}).click();
  const row=panel.getByRole('article',{name:'Basement Comedy'});
  await expect(row).toBeVisible();
  await expect(row.getByRole('link',{name:'Tickets for Basement Comedy, on One Ticket'})).toHaveAttribute('href',event.bookUrl);
  await expect(row.locator('.ss-after-dark-price')).toHaveCount(0);
  await expect(panel.locator('.ss-after-dark-source')).toContainText('One Ticket');
  await expect(panel.locator('.ss-after-dark-source')).toContainText('City of Melbourne');
  await expectNoSidewaysScroll(page);
});
