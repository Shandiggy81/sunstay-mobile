import { test, expect } from '@playwright/test';
import { NOW, weather } from './fixtures/weather.js';
import { FAKE_SUPABASE_URL } from './fixtures/supabase.js';

test.use({ viewport: { width: 390, height: 844 } });

async function openReport(page, baseURL) {
  const errors = [];
  let realSupabaseRequests = 0;
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.context().routeWebSocket('**', socket => socket.close());
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    if (url.origin === 'https://api.open-meteo.com' && url.pathname === '/v1/forecast') {
      return route.fulfill({ json: weather });
    }
    if (url.origin !== FAKE_SUPABASE_URL && url.hostname.endsWith('.supabase.co')) realSupabaseRequests += 1;
    // The smoke build uses the fake Supabase client; its failed reads retain
    // the real repository fallback venues. No other requests leave the browser.
    return route.abort('blockedbyclient');
  });

  await page.goto('/?report=dv-melb-stay-01');
  const report = page.getByRole('dialog', { name: 'Pullman Melbourne City Centre', exact: true });
  await expect(report.getByRole('heading', { level: 1, name: 'Pullman Melbourne City Centre', exact: true })).toBeVisible();
  return { report, errors, realSupabaseRequests: () => realSupabaseRequests };
}

async function expectReportPhoneReady(page, report) {
  const smallText = await report.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const failures = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!range.getClientRects().length) continue;
      const fontSize = parseFloat(getComputedStyle(node.parentElement).fontSize);
      if (fontSize < 12) failures.push({ text: node.textContent.trim(), fontSize });
    }
    return failures;
  });
  expect(smallText, 'Rendered report text must be at least 12px').toEqual([]);
  const { width } = page.viewportSize();
  expect(await report.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

async function attachReportScreenshot(page, report, testInfo) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await report.evaluate(element => {
    const toolbar = element.querySelector('.ss-sun-report__toolbar');
    const sides = element.querySelector('.ss-sun-report__sides');
    const top = sides.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop;
    element.scrollTo({ top: top - toolbar.offsetHeight - 12, behavior: 'instant' });
  });
  const shot = testInfo.outputPath('sun-report-side-open-390.png');
  await page.screenshot({ path: shot, animations: 'disabled' });
  await testInfo.attach('Sun report with one side open, 390×844', { path: shot, contentType: 'image/png' });
}

test('sun report puts best sides first and keeps year and season details accessible', async ({ page, baseURL }, testInfo) => {
  const { report, errors, realSupabaseRequests } = await openReport(page, baseURL);
  const back = report.getByRole('button', { name: 'Back', exact: true });
  await expect(back).toBeFocused();
  await expect(page.locator('#root')).toHaveJSProperty('inert', true);

  const summary = report.locator('.ss-sun-report__summary');
  await expect(summary.getByRole('heading', { name: 'Best side on a clear day', exact: true })).toBeVisible();
  const moments = summary.getByRole('listitem');
  await expect(moments).toHaveCount(4);
  for (const [index, title] of ['Morning coffee', 'Long lunch', 'Afternoon', 'Sunset drinks'].entries()) {
    await expect(moments.nth(index)).toContainText(title);
    // Each moment says when its best side's sun comes, or that no side gets any.
    await expect(moments.nth(index)).toContainText(/Sun \d|No direct sun/);
  }
  // 19 Oct: the north side has lunch sun throughout; the east side's 85 minutes
  // of morning sun cover less than half of 6 to 10am, so they read "only".
  await expect(moments.nth(1)).toContainText('North side');
  await expect(moments.nth(1)).toContainText('Sun 12 to 2:30pm');
  await expect(moments.nth(0)).toContainText('East side');
  await expect(moments.nth(0)).toContainText(/Sun \d.* only/);
  await expect(report.locator('.ss-sun-report__footer')).toContainText('less than half of that time of day');

  const sides = report.locator('.ss-sun-report__side-toggle');
  await expect(report.getByText(/^Direct sun today, modelled at level 8\./)).toBeVisible();
  const expectedSides = [
    ['North side', '9:52am to 5:19pm and 6:34 to 7:11pm'],
    ['East side', '8:35am to 1:48pm'],
    ['West side', '1:47 to 2:45pm'],
    ['South side', 'No direct sun on a clear day'],
  ];
  await expect(sides).toHaveCount(expectedSides.length);
  const plan = report.locator('[data-building-sun]');
  const time = report.getByRole('slider', { name: 'Time of day' });
  await expect(plan).toHaveAccessibleName(/^Building from above at 11am/);
  await time.fill('14');
  await expect(plan).toHaveAccessibleName(/^Building from above at 2pm/);
  await expect(sides.nth(2)).toHaveAttribute('data-lit', 'true');
  for (const [index, [name, times]] of expectedSides.entries()) {
    const toggle = sides.nth(index);
    await expect(toggle.locator('.ss-sun-report__side-times')).toHaveText(times);
    await expect(toggle).toHaveAccessibleName(new RegExp(`^${name} `));
    await expect(toggle.locator('[data-facing-dial]')).toBeVisible();
    await expect(toggle.locator('[data-sun-rating]')).toHaveText(['Lots of sun', 'Good sun', 'A little sun', 'No direct sun'][index]);
  }
  await expect(sides.first()).toHaveAttribute('aria-expanded', 'true');
  const firstPanelId = await sides.first().getAttribute('aria-controls');
  const firstPanel = report.locator(`[id="${firstPanelId}"]`);
  const year = firstPanel.locator('.ss-year-chart');
  await expect(year.locator('.ss-year-chart__sun')).toHaveCount(0);
  await expect(year.locator('.ss-year-chart__now-label')).toHaveText('Now · 7.9h');
  const months = year.locator('.ss-year-chart__month');
  await expect(months).toHaveText('J F M A M J J A S O N D'.split(' '));
  await expect(months.nth(9)).toHaveAttribute('aria-label', /^October:/);
  const table = firstPanel.getByRole('table');
  await expect(table.getByRole('columnheader', { name: 'Summer · 15 Jan', exact: true })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'Winter · 15 Jul', exact: true })).toBeVisible();
  for (const [status, label, background] of [
    ['sun', 'Sun', 'rgb(245, 158, 11)'],
    ['some', 'Some sun', 'rgb(253, 230, 138)'],
    ['shade', 'Shade', 'rgb(226, 232, 240)'],
  ]) {
    const capsule = table.locator(`td .ss-sun-report__season-status--${status}`).first();
    await expect(capsule).toHaveText(label);
    await expect(capsule).toHaveCSS('height', '28px');
    await expect(capsule).toHaveCSS('background-color', background);
    await expect(capsule.locator('img')).toHaveCount(0);
  }

  const second = sides.nth(1);
  await expect(second).toHaveAttribute('aria-expanded', 'false');
  const secondPanelId = await second.getAttribute('aria-controls');
  const secondPanel = report.locator(`[id="${secondPanelId}"]`);
  await expect(secondPanel).toBeHidden();
  await second.tap();
  await expect(second).toHaveAttribute('aria-expanded', 'true');
  await expect(secondPanel).toBeVisible();

  await expectReportPhoneReady(page, report);
  await sides.first().tap();
  await expect(sides.locator('xpath=self::*[@aria-expanded="true"]')).toHaveCount(1);
  await attachReportScreenshot(page, report, testInfo);

  // Closed disclosures must still be present in a printed report.
  const panels = report.locator('.ss-sun-report__side-panel');
  await page.emulateMedia({ media: 'print' });
  for (const panel of await panels.all()) await expect(panel).toBeVisible();
  await expect(report.locator('.ss-sun-report__toolbar')).toBeHidden();
  await expect(time).toBeHidden();
  await expect(plan).toHaveAccessibleName(/^Building from above at 2pm/);
  await page.emulateMedia({ media: 'screen' });

  await back.focus();
  await page.keyboard.press('Escape');
  await expect(report).toBeHidden();
  await expect(page.locator('#root')).toHaveJSProperty('inert', false);
  expect(realSupabaseRequests(), 'No request to a real Supabase project').toBe(0);
  expect(errors, 'Unhandled browser errors').toEqual([]);
});

test.describe('sun report at 320×568', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('report text is readable and the layout fits with a side open', async ({ page, baseURL }) => {
    const { report, errors } = await openReport(page, baseURL);
    await expect(report.locator('[data-building-sun]')).toBeVisible();
    await expect(report.locator('.ss-year-chart__now-label').first()).toBeVisible();
    await expectReportPhoneReady(page, report);
    expect(errors, 'Unhandled browser errors').toEqual([]);
  });
});

test('date picker changes the clear-day report without inventing a forecast', async ({ page, baseURL }) => {
  const { report, errors } = await openReport(page, baseURL);
  const date = report.getByLabel('Explore a date');
  const forecast = report.getByRole('status').filter({ hasText: 'Local forecast' });
  await expect(forecast).toContainText('Clear · 15–24°C');
  await expect(report.getByRole('link', { name: /Melbourne monthly climate averages/ })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Typical weather in October' })).toBeVisible();
  // Four days out a forecast exists but isn't loaded: that isn't "too early".
  await date.fill('2026-10-23');
  await expect(forecast).toContainText('No forecast shown yet');
  await expect(forecast).not.toContainText('Too early');
  await report.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(forecast).toContainText('Clear · 15–24°C');

  const original = await report.locator('.ss-sun-report__side-times').first().innerText();
  await date.fill('2027-07-15');
  await expect(page).toHaveURL(/report=dv-melb-stay-01&reportDate=2027-07-15/);
  await expect(forecast).toContainText('Too early for a forecast');
  await expect(report.locator('.ss-sun-report__side-times').first()).not.toHaveText(original);
  await expect(report.locator('[data-building-sun]')).toBeVisible();
  await expectReportPhoneReady(page, report);

  await page.reload();
  await expect(date).toHaveValue('2027-07-15');
  await expect(forecast).toContainText('Too early for a forecast');
  await report.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(date).toHaveValue('2026-10-19');
  await expect(forecast).toContainText('Clear · 15–24°C');
  expect(errors).toEqual([]);
});
