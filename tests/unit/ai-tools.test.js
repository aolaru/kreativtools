const { test } = require("node:test");
const assert = require("node:assert/strict");
const engine = import("../../ai-tools/engine.mjs");
test("metrics count Unicode code points, UTF-8 bytes and approximate tokens", async () => {
  const { textMetrics } = await engine;
  const m = textMetrics("Hello \u{1F600}\n\u65E5\u672C\u8A9E");
  assert.equal(m.characters, 11);
  assert.equal(m.words, 3);
  assert.equal(m.lines, 2);
  assert.equal(m.bytes, 20);
  assert.ok(m.estimatedTokens > 0);
  assert.deepEqual(textMetrics(""), { characters: 0, words: 0, lines: 0, bytes: 0, estimatedTokens: 0 });
});
test("splitter preserves exact source without overlap for character, word, token and semantic modes", async () => {
  const { splitText } = await engine;
  const text = "## First\nHello \u{1F600} world.\n\n## Second\nA second paragraph.\n---\nEnd";
  for (const mode of ["characters", "words", "tokens", "paragraphs", "headings", "delimiter"]) {
    const max = mode === "words" ? 4 : mode === "tokens" ? 9 : 20;
    const chunks = splitText(text, { mode, max, overlap: 0, delimiter: "---" });
    assert.equal(chunks.map((c) => c.text).join(""), text, mode);
    assert.ok(chunks.length > 1, mode);
    for (const chunk of chunks) {
      const actual = mode === "words" ? chunk.words : mode === "tokens" ? chunk.estimatedTokens : chunk.characters;
      assert.ok(actual <= max, `${mode}: ${actual} > ${max}`);
      assert.equal(chunk.text, text.slice(chunk.start, chunk.end));
    }
    assert.equal(chunks[0].previous, null);
    assert.equal(chunks.at(-1).next, null);
  }
});
test("splitter overlap uses the selected unit and terminates with limits", async () => {
  const { splitText } = await engine;
  const text = "abcdefghijklmnopqrstuvwxyz";
  const chunks = splitText(text, { mode: "characters", max: 10, overlap: 3 });
  assert.deepEqual(chunks.map((c) => c.text), ["abcdefghij", "hijklmnopq", "opqrstuvwx", "vwxyz"]);
  assert.throws(() => splitText(text, { mode: "characters", max: 5, overlap: 5 }), /Overlap/);
  assert.throws(() => splitText("a".repeat(501), { mode: "characters", max: 1, overlap: 0 }), /Too many chunks/);
  assert.throws(() => splitText("\u{1F600}", { mode: "tokens", max: 1, overlap: 0 }), /too small/);
  assert.throws(() => splitText(text, { mode: "delimiter", max: 5, overlap: 0, delimiter: "" }), /delimiter/);
});
test("page ranges are bounded, ordered and deduplicated", async () => {
  const { parsePageRange } = await engine;
  assert.deepEqual(parsePageRange("3,1-2,3", 5), [3, 1, 2]);
  assert.deepEqual(parsePageRange("", 2), [1, 2]);
  for (const input of ["0", "5-2", "1,,2", "7"]) assert.throws(() => parsePageRange(input, 5));
  assert.throws(() => parsePageRange("", 101), /100/);
  assert.throws(() => parsePageRange("1-101", 101), /100/);
});
test("repeated margin stripping is conservative for selected pages", async () => {
  const { removeRepeatedMargins } = await engine;
  const pages = [1, 2, 3].map((page) => ({ page, text: `Common header
Body ${page}
Common footer` }));
  assert.deepEqual(removeRepeatedMargins(pages).map((p) => p.text), ["Body 1", "Body 2", "Body 3"]);
  assert.deepEqual(removeRepeatedMargins(pages.slice(0, 2)), pages.slice(0, 2));
});
test("context path and secret detection are local, conservative heuristics", async () => {
  const { excludedPath, secretWarnings, safeSourcePath } = await engine;
  for (const p of ["repo/.env", "repo/node_modules/a.js", "repo/.git/config", "key.pem", "repo/.aws/credentials", "credentials.txt", "secrets.toml"]) assert.ok(excludedPath(p), p);
  assert.equal(excludedPath("repo/src/app.js"), "");
  assert.ok(secretWarnings('const apiKey = "sk-abcdefghijklmnopqrstuv";').length);
  assert.ok(secretWarnings('{"password": "synthetic-password"}').length);
  assert.deepEqual(secretWarnings('const word = "hello";'), []);
  assert.equal(safeSourcePath("../src/../../main.js"), "src/main.js");
});
test("context preserves exact source, uses safe fences and exports manifest checksums", async () => {
  const { buildContext, sha256 } = await engine;
  const text = "hello\n```js\nconsole.log(1)\n```";
  const r = await buildContext({ entries: [{ path: "../src/main.js", text }], project: "Test", instructions: "Review code" });
  const parsed = JSON.parse(r.structured);
  assert.equal(parsed.sources[0].text, text);
  assert.equal(parsed.sources[0].path, "src/main.js");
  assert.equal(parsed.sources[0].sha256, await sha256(text));
  assert.match(r.markdown, /````\nhello/);
  assert.ok(r.plain.includes(text));
  assert.equal(r.manifest.sources.length, 1);
  await assert.rejects(buildContext({ entries: [] }), /Select/);
});
test("text extraction rejects binary, unsupported and oversized text locally", async () => {
  const { readText, fileKind, extractBatch } = await import("../../ai-tools/extract.mjs");
  const text = new File(["Hello"], "test.md", { type: "text/markdown" });
  assert.equal(fileKind(text), "text");
  assert.equal(await readText(text), "Hello");
  await assert.rejects(readText(new File([Uint8Array.of(255, 0)], "bad.txt")), /UTF-8/);
  await assert.rejects(readText(new File(["abcd"], "big.txt"), 2), /exceeds/);
  const batch = await extractBatch([text, new File(["not a document"], "unsupported.doc")]);
  assert.equal(batch.results.length, 1);
  assert.ok(batch.warnings[0].includes("unsupported"));
});
