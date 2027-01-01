const { test, expect } = require("@playwright/test");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
const JSZip = require("jszip");
const { PDFDocument } = require("pdf-lib");
async function downloaded(page, locator) {
  const pending = page.waitForEvent("download");
  await locator.click();
  const d = await pending;
  return { name: d.suggestedFilename(), bytes: await fs.readFile(await d.path()) };
}
test("file generator exports real reproducible files and ZIP manifest", async ({ page }) => {
  await page.goto("/test-lab/file-generator/");
  await page.locator("#fileSeed").fill("qa-seed");
  await page.locator("#fileCount").fill("2");
  await page.locator("#fileGenerate").click();
  await expect(page.locator("#fileResults")).toBeVisible();
  const a = await downloaded(page, page.getByRole("button", { name: "Download ZIP + manifest" }));
  const zip = await JSZip.loadAsync(a.bytes);
  const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
  expect(manifest.seed).toBe("qa-seed");
  for (const f of manifest.files) {
    const bytes = await zip.file(f.name).async("nodebuffer");
    expect(bytes.length).toBe(1024);
    expect(crypto.createHash("sha256").update(bytes).digest("hex")).toBe(f.sha256);
  }
  expect(manifest.files[0].sha256).not.toBe(manifest.files[1].sha256);
  await page.locator("#fileGenerate").click();
  await expect(page.locator("#fileResults")).toBeVisible();
  const b = await downloaded(page, page.locator("#fileManifest"));
  expect(JSON.parse(b.bytes)).toEqual(manifest);
  await page.locator("#fileSize").fill("40");
  await expect(page.locator("#fileResults")).toBeHidden();
});
test("PDF and PNG generation produce actual files", async ({ page }) => {
  await page.goto("/test-lab/file-generator/");
  for (const format of ["pdf", "png", "zip", "svg"]) {
    await page.locator("#fileFormat").selectOption(format);
    await page.locator("#fileGenerate").click();
    await expect(page.locator("#fileResults")).toBeVisible();
    const d = await downloaded(page, page.getByRole("button", { name: `Download test-file.${format}`, exact: true }));
    if (format === "pdf") expect((await PDFDocument.load(d.bytes)).getPageCount()).toBe(1);
    if (format === "png") expect(d.bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (format === "zip") expect((await JSZip.loadAsync(d.bytes)).files["fixture.txt"]).toBeTruthy();
    if (format === "svg") expect(d.bytes.toString()).toContain("<svg");
  }
});
test("data generator schema, seeded download and handoff to inspector", async ({ page }) => {
  await page.goto("/test-lab/test-data-generator/");
  await page.locator("#dataCount").fill("3");
  await page.locator("#dataSeed").fill("sample");
  await page.locator("#addField").click();
  const field = page.locator(".lab-field").last();
  await field.getByLabel("Field name").fill("example");
  await field.getByLabel("Type", { exact: true }).selectOption("integer");
  await field.getByLabel("Minimum value").fill("7");
  await field.getByLabel("Maximum value").fill("7");
  await page.locator("#dataGenerate").click();
  await expect(page.locator("#dataResults")).toBeVisible();
  const d = await downloaded(page, page.locator("#dataDownload"));
  const rows = JSON.parse(d.bytes);
  expect(rows.length).toBe(3);
  expect(rows.every((r) => r.example === 7 && r.email.endsWith("@example.invalid"))).toBe(true);
  const popup = page.waitForEvent("popup");
  await page.locator(".next-tools").getByRole("button", { name: "File Inspector" }).click();
  const child = await popup;
  await expect(child.locator("#inspectResults")).toBeVisible();
  await expect(child.locator("#inspectFacts")).toContainText("test-data.json");
  await expect(child.locator("#inspectFacts")).toContainText("JSON");
});
test("inspector uses local bytes only, warns on mismatch and exports report", async ({ page, context }) => {
  const requests = [];
  context.on("request", (req) => requests.push([req.method(), req.url(), req.postData()]));
  await page.goto("/test-lab/file-inspector/");
  const buffer = Buffer.from("%PDF-1.7\nPrivate-QA-contents");
  await page.locator("#inspectInput").setInputFiles({ name: "secret-qa.txt", mimeType: "text/plain", buffer });
  await expect(page.locator("#inspectResults")).toBeVisible();
  await expect(page.locator("#inspectWarning")).toBeVisible();
  const d = await downloaded(page, page.locator("#inspectDownload"));
  const r = JSON.parse(d.bytes);
  expect(r.format).toBe("PDF");
  expect(r.sha256).toBe(crypto.createHash("sha256").update(buffer).digest("hex"));
  expect(JSON.stringify(requests)).not.toMatch(/secret-qa|Private-QA-contents/);
  expect(requests.every(([m]) => m === "GET")).toBe(true);
  await page.locator("#inspectClear").click();
  await expect(page.locator("#inspectResults")).toBeHidden();
});
test("discovery and mobile layouts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator('main a[href="/test-lab/"]')).toBeVisible();
  await page.goto("/tools/");
  await page.locator("#toolDirectorySearch").fill("test data generator");
  await expect(page.locator('.tool-card[href="/test-lab/test-data-generator/"]')).toBeVisible();
  for (const path of ["/test-lab/", "/test-lab/file-generator/", "/test-lab/test-data-generator/", "/test-lab/file-inspector/", "/test-lab/qa-package/"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.locator("h1")).toBeVisible();
  }
});

test('inspect published sample and generate a new file from the library', async ({page}) => {
  await page.goto('/resources/sample-files/pdf/');
  const first = page.locator('[data-sample-card]').first();
  await first.getByRole('link', {name:'Inspect sample'}).click();
  await expect(page.locator('#inspectResults')).toBeVisible();
  await expect(page.locator('#inspectFacts')).toContainText('Matches catalog');
  await expect(page.locator('#inspectFacts')).toContainText('5b0d18a756ba8f36240c5dd0ee2a8a74621a134af38c7c7310862555d0465579');
  await page.goto('/resources/sample-files/pdf/');
  await page.locator('[data-sample-card]').first().getByRole('link',{name:'Generate new PDF'}).click();
  await expect(page.locator('#fileFormat')).toHaveValue('pdf');
});

test("QA Package Builder downloads schema-aligned cases and validated upload fixtures", async ({ page }) => {
  await page.goto("/test-lab/qa-package/");
  await page.locator("#pkgCount").fill("12");
  await page.locator('input[name="pkgFormat"][value="pdf"]').check();
  await page.locator("#pkgGenerate").click();
  await expect(page.locator("#pkgResults")).toBeVisible();
  await expect(page.locator("#pkgSummary")).toContainText("12 synthetic records");
  await expect(page.locator(".qa-case")).toHaveCount(11);
  const bytes = (await downloaded(page, page.locator("#pkgDownload"))).bytes;
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
  const schema = JSON.parse(await zip.file("schema.json").async("string"));
  const records = JSON.parse(await zip.file("data/registrations.json").async("string"));
  const scenarios = JSON.parse(await zip.file("cases/index.json").async("string"));
  expect(records).toHaveLength(12);
  expect(schema.properties.age.minimum).toBe(18);
  expect(scenarios.find(c => c.id === "age-below").expected).toBe("invalid");
  expect(JSON.parse(await zip.file("cases/age-below.json").async("string")).age).toBe(17);
  expect(Buffer.from(await zip.file("files/sample.pdf").async("uint8array")).subarray(0, 5).toString()).toBe("%PDF-");
  for (const f of manifest.files) {
    const data = await zip.file(f.path).async("nodebuffer");
    expect(data.length).toBe(f.bytes);
    expect(require("node:crypto").createHash("sha256").update(data).digest("hex")).toBe(f.sha256);
  }
  await page.locator("#pkgMinName").fill("99");
  await expect(page.locator("#pkgResults")).toBeHidden();
  await page.locator("#pkgGenerate").click();
  await expect(page.locator("#pkgStatus")).toContainText("Maximum name length");
});
