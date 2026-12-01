const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => { await page.goto('/file/xml-validator/'); });

test('validates, formats, and downloads XML', async ({ page }) => {
  await page.getByRole('button', { name: 'Load example' }).click();
  await page.getByRole('button', { name: 'Validate', exact: true }).click();
  await expect(page.locator('#xmlResult')).toContainText('well-formed');
  await page.getByRole('button', { name: 'Format', exact: true }).click();
  await expect(page.locator('#xmlEditor')).toHaveValue(/\n  <item/);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download XML' }).click();
  expect((await download).suggestedFilename()).toBe('example.xml');
});

test('rejects malformed, oversized, and DOCTYPE input without changing the source', async ({ page }) => {
  for (const [source, error] of [['<root><item></root>', /Could not validate/], ['<!DOCTYPE root><root/>', /DOCTYPE/], ['<root>' + 'a'.repeat(2 * 1024 * 1024) + '</root>', /2 MB/]]) {
    await page.locator('#xmlEditor').fill(source);
    await page.getByRole('button', { name: 'Validate', exact: true }).click();
    await expect(page.locator('#xmlResult')).toContainText(error);
    await expect(page.locator('#xmlEditor')).toHaveValue(source);
  }
});

test('preserves mixed content and xml:space content', async ({ page }) => {
  const source = '<root><p>Hello <b>world</b>!</p><keep xml:space="preserve"><b/> <i/></keep></root>';
  await page.locator('#xmlEditor').fill(source);
  await page.getByRole('button', { name: 'Format', exact: true }).click();
  const output = await page.locator('#xmlEditor').inputValue();
  expect(output).toContain('<p>Hello <b>world</b>!</p>');
  expect(output).toContain('<keep xml:space="preserve"><b/> <i/></keep>');
});

test('example does not replace existing text without confirmation', async ({ page }) => {
  await page.locator('#xmlEditor').fill('<root/>');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#xmlEditor')).toHaveValue('<root/>');
});

test('preserves the XML declaration and rejects unsupported encodings', async ({ page }) => {
  await page.locator('#xmlEditor').fill('<?xml version="1.0" encoding="UTF-8"?><root><child/></root>');
  await page.getByRole('button', { name: 'Format', exact: true }).click();
  const output = await page.locator('#xmlEditor').inputValue();
  expect(output.match(/<\?xml/g)).toHaveLength(1);
  await expect(page.locator('#xmlResult')).toContainText('formatted');
  await page.locator('#xmlEditor').fill('<?xml version="1.0" encoding="ISO-8859-1"?><root/>');
  await page.getByRole('button', { name: 'Validate', exact: true }).click();
  await expect(page.locator('#xmlResult')).toContainText('Only UTF-8');
});

test('fits a mobile viewport and passes accessibility checks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.evaluate(require('node:fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  const violations = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(({ id }) => id));
  expect(violations).toEqual([]);
});
