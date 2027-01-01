const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const JSZip = require("jszip");
const context = import("../../ai-tools/context-tools.mjs");
const engine = import("../../ai-tools/engine.mjs");
const docx = import("../../ai-tools/docx.mjs");

test("DOCX reads a real Word archive, deflate and stored entries", async () => {
  const { readDocxXml } = await docx;
  assert.match(await readDocxXml(await fs.readFile("test-files/documents/basic.docx")), /<w:document/);
  const zip = new JSZip();
  zip.file("word/document.xml", "<document>example</document>");
  for (const compression of ["STORE", "DEFLATE"]) {
    assert.equal(await readDocxXml(await zip.generateAsync({ type: "uint8array", compression })), "<document>example</document>");
  }
});

test("DOCX rejects missing member, invalid XML declarations, bombs, corrupted sizes and CRC", async () => {
  const { readDocxXml } = await docx;
  const make = async value => {
    const z = new JSZip(); z.file("word/document.xml", value);
    return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  };
  await assert.rejects(readDocxXml(Uint8Array.of(1,2,3)), /Invalid/);
  const empty = new JSZip(); empty.file("word/other.xml", "other");
  await assert.rejects(readDocxXml(await empty.generateAsync({ type: "uint8array" })), /no readable/);
  await assert.rejects(readDocxXml(await make('<!DOCTYPE x [<!ENTITY e SYSTEM "https://example.invalid/x">]><x>&e;</x>')), /entities/);
  const huge = await make("a".repeat(4 * 1024 * 1024 + 1));
  await assert.rejects(readDocxXml(huge), /limit/);
  const altered = Uint8Array.from(huge), dv = new DataView(altered.buffer);
  const start = dv.getUint32(altered.length - 22 + 16, true);
  let p = start;
  while (dv.getUint32(p, true) === 0x02014b50) {
    const name = new TextDecoder().decode(altered.slice(p + 46, p + 46 + dv.getUint16(p+28,true)));
    if (name === "word/document.xml") { dv.setUint32(p+24, 20, true); break; }
    p += 46 + dv.getUint16(p+28,true) + dv.getUint16(p+30,true) + dv.getUint16(p+32,true);
  }
  await assert.rejects(readDocxXml(altered), /decompressed size/);
  const corrupt = await make("a little document");
  const c = new DataView(corrupt.buffer);
  p = c.getUint32(corrupt.length - 22 + 16, true);
  while (c.getUint32(p, true) === 0x02014b50) {
    const name = new TextDecoder().decode(corrupt.slice(p+46,p+46+c.getUint16(p+28,true)));
    if (name === "word/document.xml") { c.setUint32(p+16, 0, true); break; }
    p += 46 + c.getUint16(p+28,true) + c.getUint16(p+30,true) + c.getUint16(p+32,true);
  }
  await assert.rejects(readDocxXml(corrupt), /checksum/);
});

test("custom exclusions match case-insensitive path segments, literal metacharacters and bounded wildcards", async () => {
  const { parseExclusions, customExcluded } = await context;
  const rules = parseExclusions("*.lock\nDOCS/internal\nconfig[prod].json\nsecret*");
  for (const path of ["repo/package.lock", "repo/docs/internal/abc.md", "repo/config[prod].json", "secret123.txt"]) assert.equal(customExcluded(path, rules), true, path);
  for (const path of ["repo/docs/internal-notes.md", "repo/configp.json", "repo/src/file.js"]) assert.equal(customExcluded(path, rules), false, path);
  assert.throws(() => parseExclusions("**/file"), /no '\*\*'/);
});

test("redaction replaces detected and custom text consistently, including overlapping values", async () => {
  const { createRedactor } = await context;
  const r = createRedactor({ enabled: true, emails: true, ips: true, phones: true, secrets: true, literals: "person@example.test\nVery Private" });
  const a = r.replace('person@example.test / 10.1.2.3 / +40 721 123 456 / Very Private / {"password":"synthetic password"}');
  const b = r.replace("person@example.test / Very Private");
  assert.doesNotMatch(a + b, /person@example\.test|10\.1\.2\.3|721 123 456|Very Private|synthetic password/);
  assert.match(a, /\[EMAIL_1\]/);
  assert.match(b, /\[EMAIL_1\]/);
  assert.equal(r.summary().total, 7);
  assert.equal(createRedactor({ enabled: false, literals: "private" }).replace("private"), "private");
});

test("prepared context redacts task fields, paths, source notes and content; hashes exported text only", async () => {
  const { prepareContext } = await context;
  const { sha256, buildContext } = await engine;
  const original = 'Email demo@example.test and password="another secret"';
  const options = { project: "demo@example.test", notes: "Acme", entries: [{ path: "demo@example.test.txt", text: original, sha256: await sha256(original), notes: ["Acme"] }], redaction: { enabled: true, emails: true, secrets: true, literals: "Acme", hidePaths: true } };
  const { prepared, report } = await prepareContext(options);
  const result = await buildContext(prepared);
  assert.doesNotMatch(JSON.stringify(result), /demo@example\.test|another secret|Acme/);
  assert.equal(result.manifest.sources[0].path, "source-01.txt");
  assert.equal(result.manifest.sources[0].sha256, await sha256(prepared.entries[0].text));
  assert.notEqual(result.manifest.sources[0].sha256, options.entries[0].sha256);
  assert.equal(report.pathsHidden, true);
  assert.equal(report.total, 5);
});

test("budget fitting keeps ordered prefix and counts exact generated Markdown estimate", async () => {
  const { contextBudget, fitContext, prepareContext } = await context;
  const { buildContext, textMetrics } = await engine;
  const { prepared } = await prepareContext({ project: "Testing", entries: [{ path: "a.md", text: "a".repeat(400) }, { path: "b.md", text: "b".repeat(1500) }] });
  const budget = contextBudget({ limit: 500, reserve: 100 });
  const fit = fitContext(prepared, budget);
  assert.equal(fit.count, 1);
  const result = await buildContext({ ...prepared, entries: prepared.entries.slice(0, fit.count) });
  assert.equal(fit.estimatedTokens, textMetrics(result.markdown).estimatedTokens);
  assert.throws(() => contextBudget({ limit: 300, reserve: 300 }), /reserve/);
});

test("portable templates validate schema and never retain source files or private literal rules", async () => {
  const { validateTemplate } = await context;
  const good = { type: "kreativ-context-template", version: 1, fields: { project: "Project" }, redaction: { enabled: true, emails: true, phones: true, ips: true, secrets: true, hidePaths: true, literals: "do not save" }, entries: [{ text: "do not save" }], exclusions: "*.lock", profile: "codex" };
  const template = validateTemplate(good);
  assert.doesNotMatch(JSON.stringify(template), /do not save|entries/);
  assert.equal(template.profile, "codex");
  assert.equal(template.fields.project, "Project");
  assert.throws(() => validateTemplate({ type: "other", version: 1 }), /template/);
  assert.throws(() => validateTemplate({ ...good, fields: { project: 5 } }), /Text exceeds/);
});
