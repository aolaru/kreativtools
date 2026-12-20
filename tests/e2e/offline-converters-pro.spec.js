const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { entries } = require('../../scripts/offline-catalog');

test('PRO information presents the price without a fake checkout', async ({ page }) => {
  await page.goto('/offline-converters-pro/');
  await expect(page.getByRole('heading', { level: 1, name: 'Offline PRO' })).toBeVisible();
  await expect(page.getByText(/Coming soon .* Desktop browsers/)).toBeVisible();
  await expect(page.getByText('$24.95', { exact: true })).toBeVisible();
  await expect(page.getByText(/Not yet for sale/)).toBeVisible();
  await expect(page.getByText(/Checkout and final pricing are pending VAT confirmation/)).toBeVisible();
  const purchaseDetails = page.locator('[aria-labelledby="purchase-details-title"]');
  await expect(purchaseDetails).toContainText('Andrei Olaru, Romania');
  await expect(purchaseDetails).toContainText('within one business day');
  await expect(purchaseDetails).toContainText('within 14 days of purchase');
  await expect(purchaseDetails).toContainText('does not limit any applicable statutory rights');
  await expect(page.locator('a[href*="paypal.com/ncp/payment/"]')).toHaveCount(0);
  await expect(page.getByText(/do not retain audio/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /buy|checkout|purchase/i })).toHaveCount(0);
  const contact = page.getByRole('link', { name: 'Email me at launch' });
  await expect(contact).toHaveAttribute('href', /^mailto:info@kreativtools\.com\?/);
  expect(new URL(await contact.getAttribute('href')).searchParams.get('subject')).toBe('Offline PRO launch');
  await expect(page.locator('.pro-preview')).toHaveJSProperty('naturalWidth', 1240);
  const inquiryAddresses = await page.locator('main a[href^="mailto:"]').evaluateAll((links) => links.map((link) => link.getAttribute('href').split('?')[0]));
  expect(inquiryAddresses.length).toBeGreaterThanOrEqual(3);
  expect(inquiryAddresses.every(address => address === 'mailto:info@kreativtools.com')).toBe(true);
  await expect(page.getByRole('link', { name: 'See the free toolkit' })).toHaveAttribute('href', '/tools/#offlineToolkitTitle');
  await expect(page.getByText(/Everything in Free, plus 17 more tools/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Read about the app idea' })).toHaveAttribute('href', '/offline-app/');
});

test('terms describe the proposed sale without enabling checkout', async ({page}) => {
  await page.goto('/terms/');
  await expect(page.getByText(/Offline PRO is not yet for sale/)).toContainText('one business day');
  await expect(page.getByText(/Offline PRO is not yet for sale/)).toContainText('14 days');
  await expect(page.locator('a[href*="paypal.com/ncp/payment/"]')).toHaveCount(0);
});

test('converter pages link to the planned bundle', async ({ page }) => {
  for (const route of ['/image/to-webp/', '/audio/to-mp3/', '/video/convert-webm/', '/fonts/webfont-convert/']) {
    await page.goto(route);
    const link = page.getByRole('link', { name: 'Offline PRO bundle' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/offline-converters-pro/');
    await expect(page.locator('[data-online-pro-link]')).toContainText('Coming soon');
  }
});

test('contact page uses the same address', async ({ page }) => {
  await page.goto('/contact/');
  await expect(page.getByRole('link', { name: 'info@kreativtools.com' })).toHaveAttribute('href', 'mailto:info@kreativtools.com');
});

test('listed tools match the actual PRO bundle and disclose online links', async ({ page }) => {
  const expected = entries.map(([path]) => path).sort();
  expect(expected).toHaveLength(24);
  await page.goto('/offline-converters-pro/');
  await page.getByText('See all 24 included tools').click();
  const details = page.locator('.offline-pro-tool-details');
  await expect(details).toContainText('These links open the free online tools');
  const actual = await details.locator('.offline-pro-tool-groups a').evaluateAll((links) => links.map((link) => link.getAttribute('href')).sort());
  expect(actual).toEqual(expected);
});

test('PRO information fits a mobile viewport and works without scripts', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/offline-converters-pro/');
  await page.getByText('See all 24 included tools').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole('link', { name: 'Email me at launch' })).toBeVisible();
  await context.close();
});

test('expanded PRO tool list passes accessibility checks in both themes', async ({ page }) => {
  await page.goto('/offline-converters-pro/');
  await page.getByText('See all 24 included tools').click();
  await page.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    await page.waitForTimeout(500);
    const violations = await page.evaluate(async () => (await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    })).violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) })));
    expect(violations, theme).toEqual([]);
  }
});
