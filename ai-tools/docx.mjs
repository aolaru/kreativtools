import { MiB, assertText, escapeMarkdown } from "./engine.mjs";

const MAX_XML = 4 * MiB;
const WORD_NS = new Set([
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main"
]);

// Read only the main document member. ZIP metadata is untrusted: validate
// bounds and cap the actual inflated bytes, not just the advertised size.
export async function readDocxXml(data, signal) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const invalid = () => new Error("Invalid or unsupported DOCX ZIP container.");
  const aborted = () => { if (signal?.aborted) throw new DOMException("Cancelled", "AbortError"); };
  const u16 = (p) => view.getUint16(p, true);
  const u32 = (p) => view.getUint32(p, true);
  if (bytes.length < 22 || bytes.length > 25 * MiB) throw invalid();
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === bytes.length) { end = i; break; }
  }
  if (end < 0 || u16(end + 4) || u16(end + 6) || u16(end + 8) !== u16(end + 10)) throw invalid();
  const count = u16(end + 10), length = u32(end + 12), offset = u32(end + 16);
  if (count > 5000 || offset + length !== end) throw invalid();
  let cursor = offset, found;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw invalid();
    const flags = u16(cursor + 8), method = u16(cursor + 10), crc = u32(cursor + 16);
    const compressed = u32(cursor + 20), size = u32(cursor + 24), nameLength = u16(cursor + 28);
    const next = cursor + 46 + nameLength + u16(cursor + 30) + u16(cursor + 32);
    if (next > end || u16(cursor + 34)) throw invalid();
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (name === "word/document.xml") {
      if (found) throw invalid();
      found = { flags, method, crc, compressed, size, local: u32(cursor + 42), name };
    }
    cursor = next;
  }
  if (cursor !== end || !found) throw new Error("DOCX has no readable word/document.xml.");
  const { flags, method, crc, compressed, size, local, name } = found;
  if ((flags & (1 | 0x40 | 0x2000)) || ![0, 8].includes(method)) throw new Error("Encrypted or unsupported DOCX compression.");
  if (size > MAX_XML || compressed > 5 * MiB) throw new Error("DOCX main document XML exceeds the 4 MiB limit.");
  if (local + 30 > offset || u32(local) !== 0x04034b50 || u16(local + 6) !== flags || u16(local + 8) !== method) throw invalid();
  const localNameLength = u16(local + 26), start = local + 30 + localNameLength + u16(local + 28);
  if (start + compressed > offset || new TextDecoder().decode(bytes.subarray(local + 30, local + 30 + localNameLength)) !== name) throw invalid();
  aborted();
  const payload = bytes.subarray(start, start + compressed);
  let xmlBytes;
  if (method === 0) xmlBytes = payload;
  else {
    if (typeof DecompressionStream !== "function") throw new Error("DOCX extraction requires a modern browser with ZIP decompression support.");
    const reader = new Blob([payload]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const parts = [];
    let total = 0;
    const stop = () => { reader.cancel().catch(() => {}); };
    signal?.addEventListener("abort", stop, { once: true });
    try {
      while (true) {
        aborted();
        const { done, value } = await reader.read();
        aborted();
        if (done) break;
        total += value.length;
        if (total > MAX_XML || total > size) throw new Error("DOCX XML exceeds its permitted decompressed size.");
        parts.push(value);
      }
    } finally {
      signal?.removeEventListener("abort", stop);
      await reader.cancel().catch(() => {});
    }
    xmlBytes = new Uint8Array(total);
    let at = 0;
    for (const part of parts) { xmlBytes.set(part, at); at += part.length; }
  }
  if (xmlBytes.length !== size) throw invalid();
  // Verify the selected member without inflating unrelated archive members.
  let actualCrc = 0xffffffff;
  for (const byte of xmlBytes) {
    actualCrc ^= byte;
    for (let bit = 0; bit < 8; bit++) actualCrc = (actualCrc >>> 1) ^ ((actualCrc & 1) ? 0xedb88320 : 0);
  }
  if (((actualCrc ^ 0xffffffff) >>> 0) !== crc) throw new Error("DOCX document XML checksum mismatch.");
  let xml;
  try { xml = new TextDecoder("utf-8", { fatal: true }).decode(xmlBytes); }
  catch { throw new Error("DOCX document XML is not valid UTF-8."); }
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error("DOCX XML document types and entities are not supported.");
  return xml;
}

const word = (node, name) => node?.nodeType === 1 && WORD_NS.has(node.namespaceURI) && node.localName === name;
const child = (node, name) => Array.from(node.children || []).find(n => word(n, name));
const children = (node, name) => Array.from(node.children || []).filter(n => word(n, name));
const attr = (node, name) => node?.getAttributeNS(node.namespaceURI, name) || "";
export function docxXmlToMarkdown(xml) {
  assertText(xml, MAX_XML);
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error("DOCX XML document types and entities are not supported.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagNameNS("*", "parsererror").length || !word(doc.documentElement, "document")) throw new Error("Invalid Word document XML.");
  const body = child(doc.documentElement, "body");
  if (!body) throw new Error("DOCX has no document body.");
  let visited = 0;
  const guard = (depth) => { if (++visited > 100000 || depth > 80) throw new Error("DOCX document is too complex."); };
  function inline(node, depth = 0) {
    guard(depth);
    if (word(node, "del") || word(node, "moveFrom") || word(node, "instrText")) return "";
    if (word(node, "t")) return escapeMarkdown(node.textContent || "");
    if (word(node, "tab")) return "\t";
    if (word(node, "br") || word(node, "cr")) return "\n";
    return Array.from(node.children || [], n => inline(n, depth + 1)).join("");
  }
  function blocks(node, depth = 0) {
    guard(depth);
    if (word(node, "p")) {
      const text = inline(node).trim();
      const pPr = child(node, "pPr"), style = pPr ? attr(child(pPr, "pStyle"), "val") : "";
      const heading = style?.match(/^heading\s*([1-6])$/i);
      return text ? (heading ? "#".repeat(Number(heading[1])) + " " : "") + text : "";
    }
    if (word(node, "tbl")) {
      const rows = children(node, "tr").map(row => children(row, "tc").map(cell =>
        Array.from(cell.children, n => blocks(n, depth + 1)).filter(Boolean).join(" / ").replace(/[\r\n\t]+/g, " ")
      ).join("\t"));
      return rows.join("\n");
    }
    if (word(node, "del") || word(node, "moveFrom")) return "";
    if (node === body || word(node, "sdt") || word(node, "sdtContent") || word(node, "ins")) {
      return Array.from(node.children, n => blocks(n, depth + 1)).filter(Boolean).join("\n\n");
    }
    return "";
  }
  return assertText(blocks(body).trim(), MAX_XML);
}

export async function extractDocx(file, signal) {
  if (file.size > 25 * MiB) throw new Error("DOCX exceeds 25 MiB.");
  const xml = await readDocxXml(await file.arrayBuffer(), signal);
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const text = docxXmlToMarkdown(xml);
  if (!text.trim()) throw new Error("DOCX has no extractable body text.");
  return { text, warnings: ["Extracted DOCX body text and standard headings; tables use tab-separated cells. Images, headers, footers, footnotes, embedded objects, formatting and OCR are not included. External relationships are not loaded."] };
}
