import { textMetrics, splitText, buildContext, assertText, MAX_OUTPUT } from "./engine.mjs";
import { prepareContext, fitContext, contextBudget } from "./context-tools.mjs";
async function zipFiles(files) {
  await import("../vendor/jszip.min.js");
  const zip = new self.JSZip();
  for (const f of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(f.name) || f.name.split("/").some((s) => s === "." || s === ".." || !s)) throw new Error("Unsafe export filename.");
    zip.file(f.name, f.text, { date: new Date("2020-01-01T00:00:00Z") });
  }
  return zip.generateAsync({ type: "uint8array", compression: "STORE" });
}
self.onmessage = async ({ data: { kind, options } }) => {
  try {
    let result;
    if (kind === "metrics") {
      assertText(options.text);
      result = textMetrics(options.text);
    } else if (kind === "split") {
      const chunks = splitText(options.text, options.settings);
      const manifest = { source: options.source || "Pasted text", settings: options.settings, chunks: chunks.map(({ text, ...meta }) => meta) };
      const ext = options.format === "txt" ? "txt" : "md";
      const source = JSON.stringify(manifest, null, 2);
      const archive = await zipFiles([...chunks.map((c) => ({ name: `${c.id}.${ext}`, text: c.text })), { name: "manifest.json", text: source }]);
      result = { chunks, manifest, archive };
    } else if (kind === "context-fit") {
      const { prepared } = await prepareContext(options);
      result = fitContext(prepared, contextBudget(options.budget));
    } else if (kind === "context") {
      const { prepared, report } = await prepareContext(options);
      const budget = contextBudget(options.budget);
      result = await buildContext(prepared);
      result.redaction = report;
      result.budget = budget;
      result.manifest.redaction = report;
      result.manifest.budget = budget;
      const structured = JSON.parse(result.structured);
      structured.redaction = report;
      structured.budget = budget;
      result.structured = assertText(JSON.stringify(structured, null, 2), MAX_OUTPUT);
      const sources = prepared.entries.map((entry, i) => ({ name: `sources/${String(i + 1).padStart(2, "0")}-${entry.path.split("/").at(-1).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 80) || "source"}.txt`, text: entry.text }));
      result.manifest.sources.forEach((source, i) => {
        source.archivePath = sources[i].name;
      });
      result.archive = await zipFiles([{ name: "context.md", text: result.markdown }, { name: "manifest.json", text: JSON.stringify(result.manifest, null, 2) }, ...sources]);
    } else if (kind === "documents") {
      const files = options.results.map((r, i) => ({ name: `${String(i + 1).padStart(2, "0")}-${r.path.split("/").at(-1).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 80) || "source"}.${options.format === "txt" ? "txt" : "md"}`, text: r.text }));
      result = await zipFiles(files);
    } else throw new Error("Unknown processing job.");
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message || "Processing failed." });
  }
};
