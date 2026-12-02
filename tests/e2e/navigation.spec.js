const { test, expect } = require('@playwright/test');

const pages = [
  '/',
  '/image',
  '/pdf',
  '/image/resize',
  '/image/compress',
  '/pdf/image-to-pdf',
  '/pdf/split',
  '/pdf/merge',
  '/video/convert-webm',
  '/fonts/webfont-convert',
  '/audio/to-wav',
  '/file/xml-to-csv',
  '/changes',
  '/learn',
  '/workflows',
  '/workflows/audio-delivery',
  '/tools',
  '/about',
  '/privacy',
  '/terms',
  '/contact',
];

test('main pages load and keep primary navigation in the expected order', async ({ page }) => {
  for (const route of pages) {
    await page.goto(route);
    await expect(page.locator('nav.top-nav')).toBeVisible();
    const labels = await page.locator('nav.top-nav > a, nav.top-nav .tools-nav-trigger > a').allTextContents();
    const normalized = labels.map((label) => label.trim());
    expect(normalized).toEqual(['PDF & Documents', 'Images & Media', 'Developer & QA', 'QA', 'Learn']);
    expect(normalized[normalized.length - 1]).toBe('Learn');
    expect(normalized).toContain('Learn');
    expect(normalized.indexOf('QA')).toBe(normalized.indexOf('Learn') - 1);
  }
});

test('updates remain available from the footer, not primary navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Updates', exact: true })).toHaveCount(0);
  await page.locator('footer').getByRole('link', { name: 'Updates', exact: true }).click();
  await expect(page).toHaveURL(/\/changes\/$/);
  await expect(page.getByRole('heading', { name: 'Latest Updates' })).toBeVisible();
  await expect(page.locator('.changelog-list').first()).toContainText('Base64 Encoder and Decoder');
});

test('QA navigation opens the sample library and remains active on its pages', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'QA', exact: true }).click();
  await expect(page).toHaveURL(/\/resources\/sample-files\/$/);
  await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'QA', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.goto('/resources/sample-files/pdf/');
  await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'QA', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('category links point to directory sections and indicate the active tool category', async ({ page }) => {
  await page.goto('/');
  const categoryLink = page.locator('nav.top-nav .tools-nav-trigger a[href="/tools/#imagePdfTools"]');
  await expect(categoryLink).toBeVisible();
  await categoryLink.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/tools/');
  await expect(page).toHaveURL(/#imagePdfTools$/);
  for (const [route, name] of [['/pdf/merge/', 'PDF & Documents'], ['/image/resize/', 'Images & Media'], ['/file/base64/', 'Developer & QA']]) {
    await page.goto(route);
    await expect(page.locator('.tools-nav-trigger').getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
  }
});

test('theme toggle switches data-theme attribute', async ({ page }) => {
  await page.goto('/');
  const root = page.locator('html');
  const before = await root.getAttribute('data-theme');
  await page.click('#themeToggle');
  const after = await root.getAttribute('data-theme');
  expect(after).not.toBe(before);
});

test('brand link points to homepage from content pages', async ({ page }) => {
  await page.goto('/pdf/image-to-pdf');
  await expect(page.locator('a.brand[href="/"]')).toBeVisible();
  await page.goto('/video/convert-webm');
  await expect(page.locator('a.brand[href="/"]')).toBeVisible();
});

test('clean routes resolve without breaking tool pages', async ({ page }) => {
  await page.goto('/image/resize');
  await expect(page.getByRole('heading', { level: 1, name: /Resize an Image, Convert, or Export PDF/i })).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/image\/resize\/?$/);

  await page.goto('/tools');
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/tools\/?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tools', exact: true })).toBeVisible();
});

test('legacy alias routes redirect to canonical clean routes', async ({ page }) => {
  await page.goto('/learn/use-kreativ-studio-image-prep-for-web-ready-images/');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/learn/use-kreativ-workflows-image-prep-for-web-ready-images/');
  await expect(page.getByRole('heading', { level: 1, name: /Web-Ready Images/i })).toBeVisible();

  await page.goto('/learn/prepare-a-sendable-pdf-in-kreativ-studio/');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/learn/prepare-a-sendable-pdf-in-kreativ-workflows/');
  await expect(page.getByRole('heading', { level: 1, name: /Prepare a Sendable PDF/i })).toBeVisible();

  await page.goto('/learn.html');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/learn/');
  await expect(page.getByRole('heading', { level: 1, name: 'Practical guides for choosing and using Kreativ Tools' })).toBeVisible();

  await page.goto('/audio-to-mp3.html');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/audio/to-mp3/');
  await expect(page.getByRole('heading', { level: 1, name: 'Audio to MP3' })).toBeVisible();
});
