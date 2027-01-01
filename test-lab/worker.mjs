import { generateFiles, generateDataset, inspectFile, checksum, VERSION } from "./engine.mjs";
import { buildPackage } from "./package-engine.mjs";
async function zip(files) {
  await import("../vendor/jszip.min.js");
  const archive = new self.JSZip();
  for (const f of files) archive.file(f.name, f.bytes, { date: new Date("2020-01-01T00:00:00Z"), createFolders: false });
  return archive.generateAsync({ type: "uint8array", compression: "STORE", platform: "DOS" });
}
async function pdf(label) {
  await import("../vendor/pdf-lib.min.js");
  const doc = await self.PDFLib.PDFDocument.create();
  doc.setCreationDate(new Date("2020-01-01T00:00:00Z"));
  doc.setModificationDate(new Date("2020-01-01T00:00:00Z"));
  doc.setTitle(label);
  doc.addPage([300, 200]).drawText(label, { x: 20, y: 150, size: 14 });
  return doc.save({ useObjectStreams: false });
}
self.onmessage = async ({ data: { kind, options } }) => {
  try {
    let result;
    if (kind === "files") {
      result = await generateFiles(options, { zip, pdf });
      if (result.files.length > 1) {
        result.archive = await zip([...result.files, { name: "manifest.json", bytes: new TextEncoder().encode(JSON.stringify(result.manifest, null, 2)) }]);
      }
    } else if (kind === "data") {
      result = generateDataset(options);
      result.sha256 = await checksum(result.bytes);
      result.generatorVersion = VERSION;
    } else if (kind === "package") {
      result = await buildPackage(options, { zip, pdf });
    } else if (kind === "inspect") result = await inspectFile(options);
    else throw new Error("Unknown job.");
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message || "Processing failed." });
  }
};
