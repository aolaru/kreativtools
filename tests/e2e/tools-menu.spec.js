const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const categories = [
  { label: 'PDF & Documents', id: 'pdf', prefix: '/pdf/' },
  { label: 'Images & Media', id: 'media', prefix: /^\/(image|audio|video|fonts)\// },
  { label: 'Developer & QA', id: 'data', prefix: /^\/(file|test-lab|ai-tools)\// },
];

test('hover opens each category and contains the corresponding tools', async ({ page }) => {
  await page.goto('/tools/');
  const directory = await page.locator('a.tool-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  for (const category of categories) {
    await page.locator('.tools-nav-trigger').getByRole('link', { name: category.label, exact: true }).hover();
    const menu = page.locator(`#toolsMenu-${category.id}`);
    await expect(menu).toBeVisible();
    const actual = await menu.locator('.tools-menu-group ul a').evaluateAll((links) => links.map((link) => link.getAttribute('href')).sort());
    const expected = directory.filter((href) => typeof category.prefix === 'string' ? href.startsWith(category.prefix) : category.prefix.test(href)).sort();
    expect(actual).toEqual(expected);
    for (const other of categories.filter((item) => item.id !== category.id)) await expect(page.locator(`#toolsMenu-${other.id}`)).toBeHidden();
  }
  await expect(page.locator('#toolsMenu-data').getByRole('link', { name: 'Sample files' })).toHaveAttribute('href', '/resources/sample-files/');
  await page.mouse.move(1, 500);
  await expect(page.locator('#toolsMenu-data')).toBeHidden();
});

test('keyboard toggle, escape and outside click work independently', async ({ page }, testInfo) => {
  await page.goto('/');
  const button = page.locator('[aria-controls="toolsMenu-pdf"]');
  await button.focus(); await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  if (testInfo.project.name === 'chromium') await page.keyboard.press('Tab');
  else await page.locator('#toolsMenu-pdf a').first().focus();
  await expect(page.locator('#toolsMenu-pdf a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused(); await expect(button).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter'); await page.mouse.click(1, 1);
  await expect(page.locator('#toolsMenu-pdf')).toBeHidden();
});

test('touch opens a mobile category menu and navigates to a tool', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage(); await page.goto('http://127.0.0.1:4173/');
  await expect(page.locator('nav.top-nav')).toBeHidden();
  expect((await page.locator('.site-header').boundingBox()).height).toBeLessThanOrEqual(70);
  await page.getByRole('button', {name:'Open navigation'}).tap();
  await page.getByRole('button', { name: 'Show PDF & Documents menu' }).tap();
  const menu = page.locator('#toolsMenu-pdf'); await expect(menu).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await menu.getByRole('link', { name: 'PDF Merge', exact: true }).tap();
  await expect(page).toHaveURL(/\/pdf\/merge\/$/); await context.close();
});

test('category links remain usable without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }); const page = await context.newPage();
  await page.goto('http://127.0.0.1:4173/');
  await expect(page.locator('.tools-menu-toggle')).toHaveCount(3);
  for (const button of await page.locator('.tools-menu-toggle').all()) await expect(button).toBeHidden();
  await page.locator('.tools-nav-trigger').getByRole('link', { name: 'Developer & QA', exact: true }).click();
  await expect(page).toHaveURL(/\/tools\/#dataTools$/); await context.close();
});

test('open menus pass accessibility checks in both themes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Scan once; interaction is tested in every browser.');
  await page.goto('/'); await page.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    for (const category of categories) {
      const menu = page.locator(`#toolsMenu-${category.id}`);
      if (await menu.isHidden()) await page.getByRole('button', { name: `Show ${category.label} menu` }).click();
      await page.waitForTimeout(500);
      const violations = await page.evaluate(async () => (await axe.run(document.querySelector('nav.top-nav'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) })));
      expect(violations, `${theme} ${category.label}`).toEqual([]);
    }
  }
});
