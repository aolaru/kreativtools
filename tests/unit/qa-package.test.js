const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const JSZip = require("jszip");
const engine = import("../../test-lab/package-engine.mjs");
const options = { minName: 2, maxName: 7, minAge: 18, maxAge: 80, count: 15, seed: "repeatable", formats: ["json", "png", "txt"], includeInvalid: true };
const adapters = { async zip(files) { const zip = new JSZip(); for (const f of files) zip.file(f.name, f.bytes, { date: new Date("2020-01-01T00:00:00Z"), createFolders: false }); return zip.generateAsync({ type: "uint8array", compression: "STORE", platform: "DOS" }); } };

function validate(value, schema) {
  return typeof value.name === "string" && Array.from(value.name).length >= schema.properties.name.minLength && Array.from(value.name).length <= schema.properties.name.maxLength &&
    Number.isInteger(value.age) && value.age >= schema.properties.age.minimum && value.age <= schema.properties.age.maximum &&
    typeof value.email === "string" && new RegExp(schema.properties.email.pattern).test(value.email);
}

test("package fixtures, declared classifications and checksums match the actual ZIP members", async () => {
  const { buildPackage } = await engine;
  const result = await buildPackage(options, adapters);
  const zip = await JSZip.loadAsync(result.archive, { checkCRC32: true });
  const schema = JSON.parse(await zip.file("schema.json").async("string"));
  const cases = JSON.parse(await zip.file("cases/index.json").async("string"));
  assert.equal(cases.length, 11);
  for (const item of cases) assert.equal(validate(JSON.parse(await zip.file(item.path).async("string")), schema), item.expected === "valid", item.id);
  const records = JSON.parse(await zip.file("data/registrations.json").async("string"));
  assert.equal(records.length, options.count);
  assert.ok(records.every(record => validate(record, schema)));
  assert.ok((await zip.file("data/registrations.csv").async("string")).includes("example.invalid"));
  assert.deepEqual(Array.from((await zip.file("files/sample.png").async("uint8array")).slice(0, 8)), [137,80,78,71,13,10,26,10]);
  const manifest = JSON.parse(await zip.file("manifest.json").async("string"));
  assert.equal(manifest.files.length, Object.values(zip.files).filter(f => !f.dir).length - 1);
  for (const item of manifest.files) {
    const bytes = await zip.file(item.path).async("nodebuffer");
    assert.equal(item.bytes, bytes.length);
    assert.equal(item.sha256, crypto.createHash("sha256").update(bytes).digest("hex"));
  }
});

test("seeded packages are reproducible and exclusions remove invalid cases", async () => {
  const { buildPackage } = await engine;
  const a = await buildPackage(options, adapters), b = await buildPackage(options, adapters);
  assert.deepEqual(a.archive, b.archive);
  const noInvalid = await buildPackage({ ...options, includeInvalid: false }, adapters);
  assert.equal(noInvalid.cases.length, 3);
  assert.ok(noInvalid.cases.every(c => c.expected === "valid"));
  assert.notDeepEqual((await buildPackage({ ...options, seed: "another" }, adapters)).archive, a.archive);
});

test("package rejects invalid settings, filenames and impossible rules", async () => {
  const { buildPackage } = await engine;
  for (const input of [
    { ...options, minName: 9, maxName: 3 },
    { ...options, minAge: -1 }, { ...options, maxAge: 1000 },
    { ...options, count: 0 }, { ...options, count: 1001 },
    { ...options, seed: "" }, { ...options, formats: [] }, { ...options, formats: ["../../secret"] }
  ]) await assert.rejects(buildPackage(input, adapters));
});
