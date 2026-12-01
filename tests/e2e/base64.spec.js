const { test, expect } = require('@playwright/test');

test('encodes, decodes, rejects invalid input and downloads text', async ({ page }) => {
  await page.goto('/file/base64/');
  await page.locator('#base64Input').fill('Hello 🌍');
  await page.getByRole('button', { name: 'Encode to Base64' }).click();
  await expect(page.locator('#base64Output')).toHaveValue('SGVsbG8g8J+MjQ==');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download result' }).click();
  expect((await download).suggestedFilename()).toBe('encoded-base64.txt');
  await page.locator('#base64Input').fill('SGVsbG8g8J+MjQ==');
  await page.getByRole('button', { name: 'Decode to text' }).click();
  await expect(page.locator('#base64Output')).toHaveValue('Hello 🌍');
  await page.locator('#base64Input').fill('/w==');
  await page.getByRole('button', { name: 'Decode to text' }).click();
  await expect(page.locator('#base64Status')).toContainText('not valid UTF-8');
  await expect(page.locator('#base64Output')).toHaveValue('');
});

test('mobile layout and both themes pass accessibility checks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/file/base64/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(require('node:fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    await page.waitForTimeout(500);
    const violations = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })));
    expect(violations, theme).toEqual([]);
  }
});
