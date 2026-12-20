const { test, expect } = require('@playwright/test');

test('keyboard search uses inline fields or a dismissible tool picker', async ({page}) => {
  for (const [path, selector] of [['/', '#homeSearch'], ['/tools/', '#toolDirectorySearch']]) {
    await page.goto(path);
    await page.keyboard.press('Control+k');
    await expect(page.locator(selector)).toBeFocused();
  }
  await page.goto('/file/json-validator/');
  const editor = page.locator('#jsonEditor');
  await editor.fill('{"untouched":true}');
  await page.keyboard.press('Control+k');
  const picker = page.getByRole('dialog', { name: 'Find a tool' });
  await expect(picker.locator('input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue('{"untouched":true}');
  await page.click('#quickSearch');
  await picker.locator('input').fill('merge pdf');
  await page.keyboard.press('ArrowDown');
  await expect(picker.getByRole('link', {name:'PDF Merge', exact:true})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/pdf\/merge\/$/);
});

test('directory keeps layout and favorites and filters from the sticky toolbar', async ({page}) => {
  await page.setViewportSize({width:390,height:700});
  await page.goto('/tools/');
  await page.click('[data-view="list"]');
  await page.click('[data-tool-filter="pdf"]');
  const star = page.locator('.starred-card:has([href="/pdf/merge/"]) .tool-star');
  await star.click();
  await page.reload();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-view="list"]')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(page.locator('#toolDirectorySearch')).toBeInViewport();
  await page.click('[data-tool-filter="data"]');
  await expect(page.locator('.category-grid .tool-card:visible').first()).toBeInViewport();
  await expect(star).toBeHidden();
  await page.click('[data-view="grid"]');
  await expect(page.locator('.tools-directory')).toHaveAttribute('data-layout', 'grid');
});

test('compact menu closes with Escape without wrapping the header', async ({page}) => {
  await page.goto('/');
  for (const width of [320, 390, 1090, 1160]) {
    await page.setViewportSize({width,height:720});
    const toggle = page.locator('#navToggle');
    await toggle.click();
    await expect(page.locator('#primaryNav')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(page.locator('#primaryNav')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({width:1161,height:800});
  await expect(page.locator('#primaryNav')).toBeVisible();
  const items = await page.locator('#primaryNav > *').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
  expect(Math.max(...items) - Math.min(...items)).toBeLessThan(12);
});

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
