const { test, expect } = require('@playwright/test');

async function openSuggestion(page, name) {
  const popup = page.waitForEvent('popup');
  await page.locator('#fileSuggestions').getByRole('button', { name, exact: true }).click();
  return popup;
}

test('drop JSON, pick a validator and pass file contents only in memory', async ({page, context}) => {
  const requests = [];
  context.on('request', request => requests.push([request.method(), request.url(), request.postData()]));
  await page.goto('/');
  await page.locator('#fileTarget').evaluate(target => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['{"privateSample":77}'], 'secret-name.json', {type: 'application/json'}));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  });
  await expect(page.locator('#fileSuggestions button')).toHaveCount(2);
  const child = await openSuggestion(page, 'JSON Validator and Formatter');
  await expect(child.locator('#jsonEditor')).toHaveValue('{"privateSample":77}');
  await expect(child).toHaveURL(/\/file\/json-validator\/$/);
  await expect(page.locator('#fileSuggestions button')).toHaveCount(0);
  expect(await child.evaluate(() => window.opener === null)).toBe(true);
  expect(JSON.stringify(requests)).not.toMatch(/secret-name|privateSample/);
  expect(requests.every(([method]) => method === 'GET')).toBe(true);
  await child.reload();
  await expect(child.locator('#jsonEditor')).toHaveValue('');
});

test('multiple PDFs go straight to the merge queue', async ({page}) => {
  await page.goto('/');
  await page.setInputFiles('#homeFiles', ['tests/fixtures/merge-a.pdf','tests/fixtures/merge-b.pdf']);
  await expect(page.locator('#fileSuggestions button')).toHaveCount(1);
  const child = await openSuggestion(page, 'PDF Merge');
  await expect(child.locator('#mergePdfActionButton')).toBeEnabled();
  await expect(child.locator('.pdf-queue-thumbnail[src]')).toHaveCount(2);
});

test('phone picker supports resetting, rejects mixed files, and routes images', async ({page}) => {
  await page.setViewportSize({width:375,height:720});
  await page.goto('/');
  await expect(page.locator('#fileTarget')).toBeInViewport();
  const file = 'test-files/images/transparent.png';
  await page.setInputFiles('#homeFiles', [file, 'tests/fixtures/merge-a.pdf']);
  await expect(page.locator('#fileSummary')).toContainText('one file type');
  await expect(page.locator('#fileSuggestions button')).toHaveCount(0);
  await page.setInputFiles('#homeFiles', file);
  await page.click('#forgetFiles');
  await expect(page.locator('#fileSuggestions button')).toHaveCount(0);
  await page.setInputFiles('#homeFiles', file);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const child = await openSuggestion(page, 'Image Compress');
  await expect(child.locator('#compressApplyButton')).toBeEnabled();
});

test('search understands tasks and header links clear conflicting filters', async ({page}) => {
  await page.goto('/tools/');
  const search = page.locator('#toolDirectorySearch');
  for (const [phrase, href] of Object.entries({
    'merge PDF': '/pdf/merge/', 'combine PDFs': '/pdf/merge/', 'shrink pdf': '/pdf/compress/',
    'compress PDF': '/pdf/compress/', 'sign PDF': '/pdf/fill-sign/', 'split PDF': '/pdf/split/',
    'remove metadata': '/pdf/compress/', 'validate JSON': '/file/json-validator/',
    'jpg to pdf': '/pdf/image-to-pdf/', 'png to webp': '/image/to-webp/',
  })) {
    await search.fill(phrase);
    await expect(page.locator('.tool-card[href="' + href + '"]')).toBeVisible();
  }
  await search.fill('sample files');
  await expect(page.locator('#sampleResult a')).toBeVisible();
  await expect(page.locator('#toolsEmptyState')).toBeHidden();
  await page.click('[data-tool-filter="data"]');
  await search.fill('json');
  await page.click('.tools-nav-trigger a[href="/tools/#imagePdfTools"]');
  await expect(page.locator('#imagePdfTools')).toBeInViewport();
  await expect(search).toHaveValue('');
  await expect(page.locator('[data-tool-filter="all"]')).toHaveAttribute('aria-pressed','true');
});

test('phone users reach tools before explanations in all six categories', async ({page}) => {
  await page.setViewportSize({width:375,height:720});
  for (const type of ['audio','pdf','fonts','video','image','file']) {
    await page.goto('/' + type + '/');
    await expect(page.locator('.tools-grid .tool-card').first()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
  await page.goto('/');
  await page.fill('#homeSearch','validate json');
  await page.locator('#homeMatches a').first().click();
  await expect(page).toHaveURL(/json-validator\/$/);
});
