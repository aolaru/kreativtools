import { MiB, MAX_TEXT, MAX_OUTPUT, assertText, parsePageRange, removeRepeatedMargins, escapeMarkdown, safeSourcePath } from "./engine.mjs";
import { htmlToMarkdown } from "./html-extract.mjs";
import { extractDocx } from "./docx.mjs";
export const TEXT_EXTENSIONS = new Set("txt md markdown html htm json jsonl ndjson xml csv tsv yaml yml toml ini cfg conf log sql js mjs cjs jsx ts tsx css scss sass less py rb php java kt kts c cc cpp h hpp cs go rs swift sh bash zsh fish ps1 bat cmd vue svelte astro graphql gql r lua pl tex rst diff patch env example gitignore dockerfile makefile".split(" "));
export const FILE_LIMIT = 25 * MiB;
export function fileKind(file) {
  const name = file.name.toLowerCase(), ext = name.includes(".") ? name.split(".").at(-1) : name;
  if (ext === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (ext === "pdf" || file.type === "application/pdf") return "pdf";
  if (["html", "htm"].includes(ext) || file.type === "text/html") return "html";
  if (TEXT_EXTENSIONS.has(ext) || name === "dockerfile" || name === "makefile" || file.type.startsWith("text/")) return "text";
  return "";
}
export function abortCheck(signal) {
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
}
export async function readText(file, limit = MAX_TEXT, signal) {
  if (file.size > limit) throw new Error(`${file.name}: text file exceeds ${limit / MiB} MiB.`);
  const buffer = await file.arrayBuffer();
  abortCheck(signal);
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new Error(`${file.name}: not valid UTF-8 text.`);
  }
  if (/\x00/.test(text)) throw new Error(`${file.name}: contains binary NUL bytes.`);
  return assertText(text, limit);
}
function pageText(items) {
  let output = "", lastY = null;
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const y = item.transform?.[5];
    if (output && !output.endsWith("\n") && (lastY !== null && Number.isFinite(y) && Math.abs(y - lastY) > 3)) output += "\n";
    else if (output && !/\s$/.test(output) && item.str && !/^\s/.test(item.str)) output += " ";
    output += item.str;
    if (item.hasEOL) output += "\n";
    lastY = Number.isFinite(y) ? y : lastY;
  }
  return output.trim();
}
export async function extractPdf(file, options = {}, signal, progress = () => {
}) {
  if (file.size > FILE_LIMIT) throw new Error(`${file.name}: PDF exceeds 25 MiB.`);
  const data = new Uint8Array(await file.arrayBuffer());
  abortCheck(signal);
  const { loadPdfPreview } = await import("../pdf-engine.mjs");
  abortCheck(signal);
  const task = loadPdfPreview(data);
  let doc;
  const cancel = () => {
    task.destroy().catch(() => {
    });
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    doc = await task.promise;
    abortCheck(signal);
    const selected = parsePageRange(options.range, doc.numPages);
    let total = 0;
    const pages = [], warnings = [];
    let empty = 0;
    for (let i = 0; i < selected.length; i++) {
      abortCheck(signal);
      const num = selected[i];
      progress(`Extracting page ${i + 1} of ${selected.length}\u2026`);
      const page = await doc.getPage(num);
      try {
        const result = await page.getTextContent();
        const text = pageText(result.items);
        total += text.length;
        if (total > 4 * MiB) throw new Error("Extracted PDF text exceeds 4 MiB. Select fewer pages.");
        if (!text.trim()) empty++;
        pages.push({ page: num, text });
      } finally {
        page.cleanup();
      }
    }
    abortCheck(signal);
    if (empty) warnings.push(`${empty} selected page(s) had no extractable text; scanned pages require OCR (not provided).`);
    warnings.push("Text order, columns, tables, styles and images may not be preserved. Review against the original PDF.");
    const cleaned = options.removeMargins ? removeRepeatedMargins(pages) : pages;
    if (options.removeMargins) warnings.push("Repeated first/last lines were removed only where the heuristic matched at least three pages; review for unintended removals.");
    const body = cleaned.map((p) => [options.markers !== false ? `## Page ${p.page}` : "", p.text || "(No extractable text)"].filter(Boolean).join("\n\n")).join("\n\n");
    const output = [options.source !== false ? `# ${escapeMarkdown(file.name)}` : "", body].filter(Boolean).join("\n\n");
    assertText(output, 4 * MiB);
    return { text: output, warnings, pages: selected.length, totalPages: doc.numPages };
  } catch (error) {
    abortCheck(signal);
    if (error?.name === "PasswordException") throw new Error("Password-protected PDF is not supported. Use an authorized unlocked copy.");
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
    await task.destroy().catch(() => {
    });
  }
}
export async function extractFile(file, options = {}, signal, progress = () => {
}) {
  const kind = fileKind(file);
  if (!kind) throw new Error(`${file.name}: unsupported format. Legacy DOC, spreadsheets and OCR are not included.`);
  if (kind === "pdf") return extractPdf(file, options, signal, progress);
  if (kind === "docx") return extractDocx(file, signal);
  const text = await readText(file, kind === "html" ? MiB : MAX_TEXT, signal);
  if (kind === "html") return { text: htmlToMarkdown(text, options.html || {}), warnings: ["HTML was converted locally without rendering or fetching linked resources."] };
  return { text, warnings: [] };
}
export async function extractBatch(files, signal, progress = () => {
}) {
  if (!files.length || files.length > 20) throw new Error("Select 1\u201320 files.");
  if (files.reduce((sum, f) => sum + f.size, 0) > FILE_LIMIT) throw new Error("Combined inputs exceed 25 MiB.");
  const results = [], warnings = [];
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    abortCheck(signal);
    const f = files[i];
    progress(`Reading file ${i + 1} of ${files.length}\u2026`);
    try {
      const result = await extractFile(f, { source: false }, signal, progress);
      const nextTotal = total + new TextEncoder().encode(result.text).length;
      if (nextTotal > 8 * MiB) throw new Error("Combined extracted text exceeds 8 MiB.");
      total = nextTotal;
      results.push({ path: safeSourcePath(f.webkitRelativePath || f.name), text: result.text, warnings: result.warnings });
    } catch (error) {
      abortCheck(signal);
      warnings.push(`${f.name}: ${error.message}`);
    }
  }
  if (!results.length) throw new Error(warnings.join(" ") || "No text could be extracted.");
  const combined = results.map((r) => `# ${escapeMarkdown(r.path)}

${r.text}`).join("\n\n---\n\n");
  assertText(combined, MAX_OUTPUT);
  return { results, warnings, text: combined };
}
