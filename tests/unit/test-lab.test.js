const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const JSZip = require("jszip");
const { PDFDocument } = require("pdf-lib");
const zlib = require("node:zlib");
const engine = import("../../test-lab/engine.mjs");
test("seeded dataset is reproducible and exports valid synthetic records", async () => {
  const { generateDataset, templateFields } = await engine;
  const options = { fields: templateFields("customers"), count: 8, seed: "repeatable", format: "json" };
  const a = generateDataset(options), b = generateDataset(options);
  assert.deepEqual(a.bytes, b.bytes);
  const rows = JSON.parse(new TextDecoder().decode(a.bytes));
  assert.equal(rows.length, 8);
  assert.equal(rows[0].id, 1);
  assert.match(rows[0].email, /@example\.invalid$/);
  assert.notDeepEqual(a.bytes, generateDataset({ ...options, seed: "different" }).bytes);
});
test("field constraints, nulls, escaping, validation and uniqueness", async () => {
  const { generateDataset } = await engine;
  const options = { fields: [{ name: "a", type: "integer", min: "4", max: "4", nullRate: 0 }, { name: "b", type: "string", min: "2", max: "2", nullRate: 0 }, { name: "c", type: "enum", choices: "=1+1", nullRate: 0 }, { name: "d", type: "date", min: "2024-02-29", max: "2024-02-29", nullRate: 0 }, { name: "e", type: "null", nullRate: 100 }], count: 2, seed: "s", format: "json" };
  const a = JSON.parse(new TextDecoder().decode(generateDataset(options).bytes));
  assert.equal(a[0].a, 4);
  assert.equal(a[0].b.length, 2);
  assert.equal(a[0].d, "2024-02-29");
  assert.equal(a[0].e, null);
  assert.match(new TextDecoder().decode(generateDataset({ ...options, format: "csv" }).bytes), /"'=1\+1"/);
  assert.match(new TextDecoder().decode(generateDataset({ ...options, format: "xml" }).bytes), /<field name="e" null="true"\/>/);
  assert.equal(new TextDecoder().decode(generateDataset({ ...options, format: "jsonl" }).bytes).trim().split("\n").length, 2);
  assert.throws(() => generateDataset({ ...options, fields: [{ name: "a", type: "boolean", unique: true }], count: 3 }), /unique/);
  assert.throws(() => generateDataset({ ...options, fields: [{ name: "__proto__", type: "string" }] }), /safe/);
  assert.throws(() => generateDataset({ ...options, count: 5001 }), /count/i);
});
test("all 11 file formats, exact bytes, deterministic copies and safe names", async () => {
  const { generateFiles, FORMATS } = await engine;
  const adapters = { zip: async (files) => {
    const z = new JSZip();
    for (const f of files) z.file(f.name, f.bytes);
    return z.generateAsync({ type: "uint8array" });
  }, pdf: async (label) => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText(label);
    return doc.save();
  } };
  for (const format of Object.keys(FORMATS)) {
    const p2 = { format, name: "../unsafe", size: 1024, count: 1, pattern: "random", seed: "s" };
    const { files: [f] } = await generateFiles(p2, adapters);
    assert.ok(f.size > 0, format);
    assert.doesNotMatch(f.name, /[\\/]/);
    assert.equal(f.sha256, crypto.createHash("sha256").update(f.bytes).digest("hex"));
    if (["txt", "bin"].includes(format)) assert.equal(f.size, 1024);
    if (format === "json") assert.equal(JSON.parse(new TextDecoder().decode(f.bytes)).synthetic, true);
    if (format === "pdf") assert.equal((await PDFDocument.load(f.bytes)).getPageCount(), 1);
    if (format === "zip") assert.ok((await JSZip.loadAsync(f.bytes)).files["fixture.txt"]);
    if (format === "png") {
      const raw = Buffer.from(f.bytes);
      const idat = raw.indexOf("IDAT");
      const len = raw.readUInt32BE(idat - 4);
      assert.equal(zlib.inflateSync(raw.subarray(idat + 4, idat + 4 + len)).length, 32 * (1 + 32 * 3));
    }
  }
  const p = { format: "txt", name: "test", size: 1024, count: 2, seed: "s", pattern: "random" };
  const a = await generateFiles(p), b = await generateFiles(p);
  assert.deepEqual(a.manifest, b.manifest);
  assert.notEqual(a.files[0].sha256, a.files[1].sha256);
  assert.deepEqual((await generateFiles({ ...p, identical: true })).files.map((f) => f.sha256), [a.files[0].sha256, a.files[0].sha256]);
  assert.equal((await generateFiles({ ...p, count: 1, size: 0 })).files[0].size, 0);
  await assert.rejects(generateFiles({ ...p, size: 25 * 1024 * 1024, count: 3 }), /Combined/);
});
test("inspector recognizes signatures, mismatch, metadata and unknown content", async () => {
  const { generateFiles, inspectHeader, inspectFile } = await engine;
  const { files: [png] } = await generateFiles({ format: "png", name: "sample", seed: "s", count: 1 });
  const result = inspectHeader(png.bytes, "photo.pdf");
  assert.equal(result.format, "PNG");
  assert.equal(result.details.width, 32);
  assert.equal(result.mismatch, true);
  const data = new File(['{"answer":42}'], "sample.json", { type: "application/json", lastModified: 1 });
  const r = await inspectFile(data);
  assert.equal(r.format, "JSON");
  assert.equal(r.mismatch, false);
  assert.equal(r.sha256, crypto.createHash("sha256").update('{"answer":42}').digest("hex"));
  assert.equal(inspectHeader(Uint8Array.of(0, 255, 1), "x.bin").format, "Unknown");
  assert.equal(inspectHeader(new Uint8Array(), "empty.txt").format, "Empty file");
});
