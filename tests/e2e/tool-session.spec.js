const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');

async function continueWith(page, label) {
  const action = page.locator('.next-tools').getByRole('button', { name: label, exact: true });
  await expect(action).toBeVisible();
  const next = page.waitForEvent('popup');
  await action.click();
  const child = await next;
  await expect(page.locator('.next-tools [role=status]')).toContainText('Sent to');
  return child;
}

async function compareDownload(page, label) {
  const download = page.waitForEvent('download');
  await page.locator('[data-export-download]').click();
  const file = await download;
  const bytes = await fs.readFile(await file.path());
  const child = await continueWith(page, label);
  await child.waitForFunction(() => !!window.receivedFile, undefined, {timeout: 10000});
  const received = await child.evaluate(async () => ({
    name: window.receivedFile.name,
    bytes: Array.from(new Uint8Array(await window.receivedFile.arrayBuffer())),
    detached: window.opener === null,
  }));
  expect(received.detached).toBe(true);
  expect(received.name).toBe(file.suggestedFilename());
  expect(Buffer.from(received.bytes).equals(bytes)).toBe(true);
  return child;
}

test.beforeEach(async ({ context }) => {
  // Capture before the destination clears its file input, even on a fast popup load.
  await context.route('**/tool-session.js', async route => {
    const response = await route.fetch();
    const capture = `window.addEventListener('message', event => {
      if (event.data?.type === 'kt-files') window.receivedFile = event.data.files[0];
    });`;
    await route.fulfill({response, body: capture + await response.text()});
  });
});

test('CSV to JSON to CSV uses the prepared result and validator edits invalidate it', async ({page,context}) => {
  const requests = [];
  context.on('request', request => requests.push([request.url(),request.postData()]));
  await page.goto('/file/csv-to-json/');
  await page.setInputFiles('#csvInput', {name:'private-name.csv', mimeType:'text/csv', buffer:Buffer.from('name,id\nprivate-value,07')});
  await page.click('#csvConvertButton');
  const validator = await compareDownload(page, 'JSON Validator and Formatter');
  await expect(validator.locator('#jsonEditor')).toHaveValue(/private-value/);
  await validator.click('#minifyJson');
  const converter = await continueWith(validator, 'JSON to CSV');
  await converter.click('#jsonConvertButton');
  await expect(converter.locator('#jsonPreview')).toContainText('private-value,07');
  await validator.bringToFront();
  await validator.fill('#jsonEditor', '{');
  await expect(validator.locator('#jsonEditor')).toHaveValue('{');
  await expect(validator.locator('.next-tools')).toHaveCount(0);
  await page.bringToFront();
  await page.check('#csvSkipEmpty');
  await expect(page.locator('.next-tools')).toHaveCount(0);
  expect(JSON.stringify(requests)).not.toMatch(/private-name|private-value/);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/private-name|private-value/);
});

test('XML handoff requires successful validation and clears on replacement', async ({page}) => {
  await page.goto('/file/xml-validator/');
  await page.fill('#xmlEditor','<root>');
  await page.click('#validateXml');
  await expect(page.locator('.next-tools')).toHaveCount(0);
  await page.fill('#xmlEditor','<root><item><name>Alpha</name></item><item><name>Beta</name></item></root>');
  await page.click('#formatXml');
  const child = await continueWith(page,'XML to CSV');
  await child.click('#xmlConvertButton');
  await expect(child.locator('#csvPreview')).toContainText('Beta');
  await page.bringToFront();
  await page.click('#clearXml');
  await expect(page.locator('.next-tools')).toHaveCount(0);
});

test('PDF Merge to Compress to Organizer to Fill and Sign retains the actual PDFs', async ({page}) => {
  test.slow();
  await page.goto('/pdf/merge/');
  await page.setInputFiles('#mergePdfInput',['tests/fixtures/merge-a.pdf','tests/fixtures/merge-b.pdf']);
  await page.click('#mergePdfActionButton');
  const compress = await compareDownload(page,'PDF Compress');
  await compress.click('#compressPdfActionButton');
  const organize = await compareDownload(compress,'PDF Page Organizer');
  await organize.click('#organizePdfActionButton');
  const organized = await compareDownload(organize,'PDF Compress');
  await organized.click('#compressPdfActionButton');
  const fill = await compareDownload(organized,'PDF Fill & Sign');
  await fill.click('#pdfFillToolText');
  await fill.fill('#pdfFillText','Test');
  await fill.locator('.pdf-fill-page-stage').first().click({ position:{x:50,y:50} });
  await fill.click('#pdfFillExportButton');
  const merge = await compareDownload(fill,'PDF Merge');
  await expect(merge.locator('#mergePdfList')).toContainText('filled.pdf', {timeout:15000});
  await page.bringToFront();
  await page.check('#mergePdfRemoveMetadata');
  await expect(page.locator('.next-tools')).toHaveCount(0);
});

test('crop to resize to compress preserves resized pixels and hides stale actions', async ({page}) => {
  await page.goto('/image/crop/');
  await page.setInputFiles('#cropImageInput','test-files/images/basic.png');
  await page.click('#cropApplyButton');
  const resize = await compareDownload(page,'Image Resize & Convert');
  await resize.fill('#widthInput','32');
  await resize.click('#applyButton');
  const compress = await compareDownload(resize,'Image Compress');
  await expect(compress.locator('#compressDimensions')).toContainText('32 x');
  await resize.bringToFront();
  await resize.fill('#widthInput','16');
  await expect(resize.locator('.next-tools')).toHaveCount(0);
  await resize.setInputFiles('#imageInput',['test-files/images/basic.png','test-files/images/basic.jpg']);
  await resize.click('#applyButton');
  await expect(resize.locator('#downloadButton')).toBeEnabled();
  await expect(resize.locator('.next-tools')).toHaveCount(0);
});

test('favorites sync across tabs, history is bounded, deduplicated and independently clearable', async ({page,context}) => {
  await page.goto('/');
  await expect(page.locator('.your-tools')).toBeHidden();
  const directory = await context.newPage();
  await directory.goto(new URL('/tools/', page.url()).href);
  await expect(directory.locator('.starred-card .tool-star')).toHaveCount(28);
  const star = directory.getByRole('button',{name:'Favorite PDF Merge',exact:true});
  await star.click();
  await expect(page.locator('.your-tools a')).toHaveText('PDF Merge');
  await directory.fill('#toolDirectorySearch','xml');
  await expect(star).toBeHidden();
  await expect(directory.locator('.your-tools')).toBeHidden();
  await directory.click('#toolDirectoryReset');
  const tool = await context.newPage();
  for (const id of ['pdf/merge','image/resize','image/crop','file/base64','audio/trim','pdf/split','file/xml-validator','image/crop']) {
    await tool.goto(new URL('/'+id+'/',page.url()).href);
  }
  await expect(page.locator('.saved-row').last().locator('a')).toHaveCount(6);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kt-recent')))).toEqual([
    'image/crop','file/xml-validator','pdf/split','audio/trim','file/base64','image/resize',
  ]);
  await page.reload();
  await page.getByRole('button',{name:'Clear history'}).click();
  await expect(directory.locator('.your-tools a')).toHaveText('PDF Merge');
  await tool.goto(new URL('/pdf/merge/',page.url()).href);
  await tool.getByRole('button',{name:'Favorite PDF Merge',pressed:true}).click();
  await expect(page.locator('.your-tools .tool-star')).toHaveCount(0);
  await page.getByRole('button',{name:'Clear history'}).click();
  await expect(directory.locator('.your-tools')).toBeHidden();
});
