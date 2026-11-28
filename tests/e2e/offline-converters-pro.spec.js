const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

test('PRO information presents the price without a fake checkout', async ({ page }) => {
  await page.goto('/offline-converters-pro/');
  await expect(page.getByRole('heading', { level: 1, name: 'Offline Converters PRO' })).toBeVisible();
  await expect(page.getByText('Planned offline bundle')).toBeVisible();
  await expect(page.getByText('€24', { exact: true })).toBeVisible();
  await expect(page.getByText(/Payment and delivery are not yet available/)).toBeVisible();
  await expect(page.getByText(/do not retain audio/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /buy|checkout|purchase/i })).toHaveCount(0);
  const contact = page.getByRole('link', { name: 'Ask about availability' });
  await expect(contact).toHaveAttribute('href', /^mailto:info@kreativtools\.com\?/);
  const inquiryAddresses = await page.locator('main a[href^="mailto:"]').evaluateAll((links) => links.map((link) => link.getAttribute('href').split('?')[0]));
  expect(inquiryAddresses).toEqual(['mailto:info@kreativtools.com', 'mailto:info@kreativtools.com', 'mailto:info@kreativtools.com']);
  await expect(page.getByRole('link', { name: 'See the free toolkit' })).toHaveAttribute('href', '/tools/#offlineToolkitTitle');
  await expect(page.getByText(/not the free toolkit's PDF Merge/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Read about the app idea' })).toHaveAttribute('href', '/offline-app/');
});

test('converter pages link to the planned bundle', async ({ page }) => {
  for (const route of ['/image/to-webp/', '/audio/to-mp3/', '/video/convert-webm/', '/fonts/webfont-convert/']) {
    await page.goto(route);
    const link = page.getByRole('link', { name: 'Offline Converters PRO bundle' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/offline-converters-pro/');
    await expect(page.locator('[data-online-pro-link]')).toContainText('planned');
  }
});

test('contact page uses the same address', async ({ page }) => {
  await page.goto('/contact/');
  await expect(page.getByRole('link', { name: 'info@kreativtools.com' })).toHaveAttribute('href', 'mailto:info@kreativtools.com');
});

test('listed tools match the actual PRO bundle and disclose online links', async ({ page }) => {
  const builder = fs.readFileSync(path.join(__dirname, '../../scripts/build-offline-converters-pro.js'), 'utf8');
  const expected = [...builder.matchAll(/\['(\/(?:image|pdf|audio|video|fonts|file)\/[^']+\/)', '[^']+\.html', '[^']+'\]/g)].map((match) => match[1]).sort();
  expect(expected).toHaveLength(19);
  await page.goto('/offline-converters-pro/');
  await page.getByText('See all 19 included tools').click();
  const details = page.locator('.offline-pro-tool-details');
  await expect(details).toContainText('These links open the free online tools');
  const actual = await details.locator('.offline-pro-tool-groups a').evaluateAll((links) => links.map((link) => link.getAttribute('href')).sort());
  expect(actual).toEqual(expected);
});

test('PRO information fits a mobile viewport and works without scripts', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/offline-converters-pro/');
  await page.getByText('See all 19 included tools').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole('link', { name: 'Ask about availability' })).toBeVisible();
  await context.close();
});

test('expanded PRO tool list passes accessibility checks in both themes', async ({ page }) => {
  await page.goto('/offline-converters-pro/');
  await page.getByText('See all 19 included tools').click();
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
