const { test, expect } = require("@playwright/test");
const fs = require("node:fs/promises");
const JSZip = require("jszip");
const crypto = require("node:crypto");
async function download(page, selector) {
  const pending = page.waitForEvent("download");
  await page.locator(selector).click();
  const d = await pending;
  return { name: d.suggestedFilename(), bytes: await fs.readFile(await d.path()) };
}
const fixture = (name, text, mimeType = "text/plain") => ({ name, mimeType, buffer: Buffer.from(text) });
test("HTML conversion preserves headings, nested lists and code, and never fetches or executes embedded content", async ({ page, context }) => {
  const requests = [];
  context.on("request", (req) => requests.push(req.url()));
  await page.goto("/ai-tools/html-to-markdown/");
  await page.locator("#aiText").fill('<nav>Ignore nav</nav><main><h1>Title</h1><p>Hello <strong>world</strong></p><p><strong>Spaced </strong>text <a href="https://example.invalid">link </a>next</p><ul><li>Item<ul><li>Nested</li></ul></li></ul><pre>line 1\n\nline 3</pre><script>window.aiInjected=true<\/script><img src="https://example.invalid/private-resource.png" alt="Image description"><a href="javascript:alert(1)">Unsafe link</a></main>');
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  const text = await page.locator("#aiPreview").textContent();
  expect(text).toContain("# Title");
  expect(text).toContain("**world**");
  expect(text).toContain("**Spaced** text [link](https://example.invalid) next");
  expect(text).toContain("  - Nested");
  expect(text).toContain("line 1\n\nline 3");
  expect(text).not.toContain("Ignore nav");
  expect(text).not.toContain("javascript:");
  expect(await page.evaluate(() => window.aiInjected)).toBeUndefined();
  expect(requests.some((url) => url.includes("example.invalid"))).toBe(false);
  const d = await download(page, "#aiDownload");
  expect(d.bytes.toString()).toBe(text);
});
test("PDF extraction uses local sample, selected pages and password errors", async ({ page }) => {
  await page.goto("/ai-tools/pdf-to-markdown/");
  await page.locator("#aiFile").setInputFiles("test-files/pdf/multipage.pdf");
  await page.locator("#pdfRange").fill("2");
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  await expect(page.locator("#aiPreview")).toContainText("## Page 2");
  await expect(page.locator("#aiPreview")).not.toContainText("## Page 1");
  await expect(page.locator("#aiWarnings")).toContainText("columns");
  const output = await download(page, "#aiDownload");
  expect(output.name).toBe("multipage.md");
  expect(output.bytes.toString()).toContain("## Page 2");
  await page.locator("#pdfRange").fill("99");
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiStatus")).toContainText("Page range");
  await expect(page.locator("#aiResults")).toBeHidden();
  await page.locator("#aiFile").setInputFiles("test-files/pdf/password-protected.pdf");
  await page.locator("#pdfRange").fill("");
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiStatus")).toContainText("Password-protected");
});
test("extract combined documents and verify ZIP contents", async ({ page }) => {
  await page.goto("/ai-tools/document-text-extractor/");
  await page.locator("#aiFile").setInputFiles([fixture("note.md", "# Hello", "text/markdown"), fixture("data.json", '{"value":42}', "application/json")]);
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  await expect(page.locator("#aiPreview")).toContainText("note.md");
  await expect(page.locator("#aiPreview")).toContainText('{"value":42}');
  const d = await download(page, "#aiZip");
  const zip = await JSZip.loadAsync(d.bytes);
  expect(await zip.file("01-note.md.md").async("string")).toBe("# Hello");
  expect(await zip.file("02-data.json.md").async("string")).toBe('{"value":42}');
});
test("token estimate updates context limit, splitter exports bounded chunks", async ({ page }) => {
  await page.goto("/ai-tools/token-counter/");
  await page.locator("#aiText").fill("abc \u{1F600}");
  await page.locator("#aiRun").click();
  await expect(page.locator("#tokenMetrics")).toContainText("Estimated tokens");
  await page.locator("#tokenLimit").fill("1");
  await expect(page.locator("#tokenSummary")).toContainText("Estimated limit exceeded");
  const estimate = JSON.parse((await download(page, "#aiDownload")).bytes);
  expect(estimate.contextLimit).toBe(1);
  expect(estimate.estimator).toContain("heuristic");
  await page.goto("/ai-tools/text-splitter/");
  const text = "abcdefghijklmnopqrstuvwxyz";
  await page.locator("#aiText").fill(text);
  await page.locator("#splitMax").fill("10");
  await page.locator("#splitOverlap").fill("3");
  await page.locator("#aiRun").click();
  await expect(page.locator("#chunkSelect option")).toHaveCount(4);
  const zip = await JSZip.loadAsync((await download(page, "#aiZip")).bytes);
  const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
  for (const chunk of manifest.chunks) {
    expect(await zip.file(chunk.id + ".md").async("string")).toBe(text.slice(chunk.start, chunk.end));
    expect(chunk.characters).toBeLessThanOrEqual(10);
  }
  await page.locator("#chunkSelect").selectOption("1");
  await expect(page.locator("#aiPreview")).toHaveText("hijklmnopq");
});
test("context builder excludes sensitive files, deselects duplicate and flagged text, exports only reviewed sources", async ({ page, context }) => {
  const requests = [];
  context.on("request", (r) => requests.push([r.method(), r.url(), r.postData()]));
  await page.goto("/ai-tools/context-builder/");
  const source = "# Private synthetic QA source";
  await page.locator("#aiFile").setInputFiles([fixture("readme.md", source), fixture("copy.md", source), fixture(".env", "SECRET=private-secret"), fixture("flagged.js", 'const apiKey="sk-abcdefghijklmnopqrstuv";')]);
  await expect(page.locator("#sourceSummary")).toContainText("1 of 3 sources selected");
  await expect(page.locator("#sourceSummary")).toContainText("1 sensitive/dependency files excluded");
  await expect(page.locator("#contextSources")).toContainText("Duplicate extracted text");
  await expect(page.locator("#contextSources")).toContainText("Possible API token");
  await page.locator("#contextProject").fill("Example");
  await page.locator("#contextInstructions").fill("Review the provided text");
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  await page.locator("#contextFormat").selectOption("json");
  const d = JSON.parse((await download(page, "#aiDownload")).bytes);
  expect(d.sources.length).toBe(1);
  expect(d.sources[0].text).toBe(source);
  expect(d.sources[0].sha256).toBe(crypto.createHash("sha256").update(source).digest("hex"));
  expect(JSON.stringify(d)).not.toContain("private-secret");
  const zip = await JSZip.loadAsync((await download(page, "#aiZip")).bytes);
  expect(Object.keys(zip.files).filter((name) => name.startsWith("sources/") && !zip.files[name].dir)).toHaveLength(1);
  expect(JSON.stringify(requests)).not.toMatch(/Private synthetic QA source|private-secret|sk-abcdefghijklmnopqrstuv/);
  expect(requests.every(([m]) => m === "GET")).toBe(true);
});
test("local handoff sends extracted Markdown to Context Builder", async ({ page }) => {
  await page.goto("/ai-tools/html-to-markdown/");
  await page.locator("#aiText").fill("<h1>Handoff test</h1>");
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  const popup = page.waitForEvent("popup");
  await page.locator(".next-tools").getByRole("button", { name: "AI Context Builder" }).click();
  const child = await popup;
  await expect(child.locator("#sourceSummary")).toContainText("1 of 1 sources selected");
  await child.locator("#aiRun").click();
  await expect(child.locator("#aiPreview")).toContainText("# Handoff test");
});
test("AI tools discoverability and mobile layouts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator('main a[href="/ai-tools/"]')).toBeVisible();
  await page.goto("/tools/");
  await page.locator("#toolDirectorySearch").fill("AI Context Builder");
  await expect(page.locator('.tool-card[href="/ai-tools/context-builder/"]')).toBeVisible();
  for (const path of ["/ai-tools/", "/ai-tools/html-to-markdown/", "/ai-tools/pdf-to-markdown/", "/ai-tools/document-text-extractor/", "/ai-tools/token-counter/", "/ai-tools/text-splitter/", "/ai-tools/context-builder/"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.locator("h1")).toBeVisible();
  }
});

test("AI tools are accessible in light and dark themes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const axe = await fs.readFile(require.resolve("axe-core/axe.min.js"), "utf8");
  for (const route of ["/ai-tools/", "/ai-tools/html-to-markdown/", "/ai-tools/pdf-to-markdown/", "/ai-tools/document-text-extractor/", "/ai-tools/token-counter/", "/ai-tools/text-splitter/", "/ai-tools/context-builder/"]) {
    await page.goto(route);
    await page.evaluate(axe);
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
      await page.waitForTimeout(350);
      const violations = await page.evaluate(async () => (await axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })));
      expect(violations, route + " " + theme).toEqual([]);
    }
  }
});

test("DOCX extraction handles real Word files and ignores linked relationships", async ({ page, context }) => {
  const requests = [];
  context.on("request", r => requests.push(r.url()));
  const zip = new JSZip();
  zip.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Report</w:t></w:r></w:p><w:p><w:r><w:t>Sample content</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Cell B</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>');
  zip.file("word/_rels/document.xml.rels", '<Relationships><Relationship Target="https://example.invalid/external-docx" TargetMode="External"/></Relationships>');
  await page.goto("/ai-tools/document-text-extractor/");
  const mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const basic = { name: "basic.docx", mimeType, buffer: await fs.readFile("test-files/documents/basic.docx") };
  const heading = { name: "heading.docx", mimeType, buffer: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }) };
  await page.locator("#aiFile").setInputFiles([basic, heading]);
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  expect(await page.locator("#aiPreview").textContent()).toContain("Synthetic test document");
  expect(await page.locator("#aiPreview").textContent()).toContain("# Report");
  expect(await page.locator("#aiPreview").textContent()).toContain("Cell A\tCell B");
  expect(requests.some(r => r.includes("external-docx"))).toBe(false);
});

test("context workflow applies exclusions, presets, redaction and budget with safe ZIP and template roundtrip", async ({ page, context }) => {
  const requests = [];
  context.on("request", r => requests.push([r.method(), r.url(), r.postData()]));
  await page.goto("/ai-tools/context-builder/");
  await page.locator("#exclusionDetails summary").click();
  await page.locator("#contextExclusions").fill("*.lock");
  await page.locator("#applyExclusions").click();
  const original = 'Email demo@example.test and password="synthetic-secret" and AcmePhrase.';
  await page.locator("#aiFile").setInputFiles([fixture("source-demo@example.test.md", original), fixture("large.md", "x".repeat(3000)), fixture("package.lock", "exclude me"), fixture(".env", "exclude too")]);
  await expect(page.locator("#sourceSummary")).toContainText("1 of 2 sources selected");
  await expect(page.locator("#sourceSummary")).toContainText("1 file excluded by custom rules");
  await page.getByRole("checkbox", { name: "Include source-demo@example.test.md" }).check();
  await expect(page.locator("#contextSources article").filter({ hasText: "source-demo@example.test.md" }).getByRole("button", { name: "Move up" })).toBeDisabled();
  await page.locator("#contextProfile").selectOption("codex");
  await page.locator("#applyProfile").click();
  await expect(page.locator("#contextInstructions")).toHaveValue(/Inspect the supplied project files/);
  await page.locator("#contextDescription").fill("For demo@example.test");
  await page.locator("#contextRedact").check();
  await page.locator("#redactLiterals").fill("AcmePhrase");
  await page.locator("#contextHidePaths").check();
  await page.locator("#contextLimit").fill("700");
  await page.locator("#contextReserve").fill("100");
  await page.locator("#fitContext").click();
  await expect(page.locator("#aiStatus")).toContainText("Kept 1 of 2");
  await page.locator("#aiRun").click();
  await expect(page.locator("#aiResults")).toBeVisible();
  await expect(page.locator("#contextExportBudget")).toContainText("Within estimated budget");
  await expect(page.locator("#contextRedactionReport")).toContainText("Replaced");
  const downloadZip = await download(page, "#aiZip");
  const z = await JSZip.loadAsync(downloadZip.bytes);
  const manifest = JSON.parse(await z.file("manifest.json").async("string"));
  const text = await z.file(manifest.sources[0].archivePath).async("string");
  expect(manifest.sources[0].path).toBe("source-01.txt");
  expect(manifest.sources[0].sha256).toBe(crypto.createHash("sha256").update(text).digest("hex"));
  expect(manifest.sources[0].sha256).not.toBe(crypto.createHash("sha256").update(original).digest("hex"));
  for (const [name, entry] of Object.entries(z.files)) {
    if (!entry.dir) expect(name + await entry.async("string")).not.toMatch(/demo@example\.test|synthetic-secret|AcmePhrase|package\.lock/);
  }
  expect(text).toContain("[SECRET_1]");
  expect(text).toContain("[EMAIL_1]");
  expect(text).toContain("[CUSTOM_1]");
  const template = await download(page, "#saveTemplate");
  const settings = JSON.parse(template.bytes.toString());
  expect(settings.profile).toBe("codex");
  expect(settings.redaction.literals).toBeUndefined();
  expect(settings.entries).toBeUndefined();
  await page.locator("#aiClear").click();
  await expect(page.locator("#sourceSummary")).toContainText("0 of 0");
  await page.locator("#contextTemplate").setInputFiles({ name: template.name, mimeType: "application/json", buffer: template.bytes });
  await expect(page.locator("#templateStatus")).toContainText("Template loaded.");
  await expect(page.locator("#contextLimit")).toHaveValue("700");
  await expect(page.locator("#redactLiterals")).toHaveValue("");
  await expect(page.locator("#contextRedact")).toBeChecked();
  await expect(page.locator("#contextExclusions")).toHaveValue("*.lock");
  expect(JSON.stringify(requests)).not.toMatch(/demo@example\.test|synthetic-secret|AcmePhrase/);
  expect(requests.every(([m]) => m === "GET")).toBe(true);
});
