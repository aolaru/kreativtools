const { test, expect } = require('@playwright/test');
const { PDFDocument, degrees } = require('pdf-lib');
const fs = require('node:fs/promises');
const Papa = require('papaparse');

async function download(page, selector) {
  const pending = page.waitForEvent('download');
  await page.click(selector);
  return fs.readFile(await (await pending).path());
}

test('filled text stays in the clicked position on cropped and rotated pages', async ({ page }) => {
  const doc = await PDFDocument.create();
  for (const angle of [0, 90, 180, 270]) {
    const sheet = doc.addPage([600, 800]);
    sheet.setCropBox(42, 84, 480, 640);
    sheet.setRotation(degrees(angle));
  }
  await page.goto('/pdf/fill-sign/');
  await page.setInputFiles('#pdfFillInput', { name: 'rotated.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await page.click('#pdfFillToolText');
  await page.fill('#pdfFillText', 'TEST');
  const stages = page.locator('.pdf-fill-page-stage');
  await expect(stages).toHaveCount(4);
  for (const stage of await stages.all()) {
    const box = await stage.boundingBox();
    await stage.click({ position: { x: box.width * 0.2, y: box.height * 0.3 } });
  }
  await page.click('#pdfFillExportButton');
  const bytes = await download(page, '#pdfFillDownloadButton');
  const positions = await page.evaluate(async data => {
    const reader = await import('/vendor/pdfjs/pdf.min.mjs');
    const pdf = await reader.getDocument({data: new Uint8Array(data)}).promise;
    const points = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const sheet = await pdf.getPage(i);
      const viewport = sheet.getViewport({ scale: 1 });
      const item = (await sheet.getTextContent()).items.find(t => t.str === 'TEST');
      const [x, y] = viewport.convertToViewportPoint(...item.transform.slice(4));
      points.push([x / viewport.width, (y - 16) / viewport.height]);
    }
    return points;
  }, [...bytes]);
  expect(positions).toHaveLength(4);
  for (const [x, y] of positions) {
    expect(Math.abs(x - 0.2)).toBeLessThan(0.01);
    expect(Math.abs(y - 0.3)).toBeLessThan(0.01);
  }
});

test('JSON arrays are selectable, nested values survive and invalid records cannot disappear', async ({ page }) => {
  await page.goto('/file/json-to-csv/');
  const data = { users: [{user:{name:'Ada'}, tags:['a,b','c']}], mixed: [{id:1},null] };
  await page.setInputFiles('#jsonInput', {name:'test.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(data))});
  await page.click('#jsonConvertButton');
  const csv = await download(page, '#jsonDownloadButton');
  expect(Papa.parse(csv.toString()).data[1].map(cell => JSON.parse(cell))).toEqual(Object.values(data.users[0]));
  await page.selectOption('#jsonArray', 'mixed');
  await expect(page.locator('#jsonStatus')).toContainText('Row 2');
  await expect(page.locator('#jsonDownloadButton')).toBeDisabled();
  await expect(page.locator('#jsonConvertButton')).toBeDisabled();
});

test('CSV preserves single columns, blank records, custom delimiters and headerless IDs', async ({ page }) => {
  await page.goto('/file/csv-to-json/');
  const load = text => page.setInputFiles('#csvInput', { name:'test.csv', mimeType:'text/csv', buffer:Buffer.from(text) });
  const result = async () => {
    await page.click('#csvConvertButton');
    return JSON.parse((await download(page, '#csvDownloadButton')).toString());
  };
  await load('id\n001\n002\n');
  expect(await result()).toEqual([{id:'001'},{id:'002'}]);
  await load('id,name\n1,A\n,\n3,C\n');
  expect(await result()).toEqual([{id:'1',name:'A'},{id:'',name:''},{id:'3',name:'C'}]);
  await page.check('#csvSkipEmpty');
  await expect(page.locator('#csvDownloadButton')).toBeDisabled();
  expect(await result()).toHaveLength(2);
  await load('007;A\n008;B');
  await page.uncheck('#csvHeaders');
  await page.selectOption('#csvDelimiter',';');
  expect((await result())[0]).toEqual({column1:'007',column2:'A'});
});

test('transparent images keep alpha unless white-background JPEG is selected', async ({page}) => {
  await page.goto('/image/compress/');
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]);
  await page.setInputFiles('#compressImageInput', {name:'alpha.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  async function pixel() {
    await page.click('#compressApplyButton');
    const bytes = await download(page, '#compressDownloadButton');
    return page.evaluate(async data => {
      const image = await createImageBitmap(new Blob([new Uint8Array(data)]));
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(image, 0, 0);
      return Array.from(ctx.getImageData(0,0,1,1).data);
    }, [...bytes]);
  }
  expect((await pixel())[3]).toBe(0);
  await page.selectOption('#compressFormatInput','image/jpeg');
  expect(await pixel()).toEqual([255,255,255,255]);
});
