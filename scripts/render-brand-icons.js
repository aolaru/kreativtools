// Render the committed SVG into the browser and home-screen icon sizes.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [file, source, width, height] of [
      ['favicon-16x16.png', 'favicon.svg', 16, 16],
      ['favicon-32x32.png', 'favicon.svg', 32, 32],
      ['apple-touch-icon.png', 'favicon.svg', 180, 180],
      ['og-image.png', 'og-image.svg', 1200, 630],
    ]) {
      const src = `data:image/svg+xml;base64,${fs.readFileSync(path.join(root, source)).toString('base64')}`;
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${width}px;height:${height}px}</style><img src="${src}" alt="">`);
      await page.locator('img').evaluate(image => image.decode());
      await page.screenshot({ path: path.join(root, file), omitBackground: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
