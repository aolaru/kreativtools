// Browser-independent generation, bounded inspection and local checksums.
export const VERSION = "1.0.0";
export const MiB = 1024 * 1024;
export const FORMATS = Object.freeze({ txt: "text/plain", csv: "text/csv", json: "application/json", xml: "application/xml", md: "text/markdown", html: "text/html", pdf: "application/pdf", png: "image/png", svg: "image/svg+xml", zip: "application/zip", bin: "application/octet-stream" });
const encoder = new TextEncoder();
const utf8 = (s) => encoder.encode(s);
// Deterministic PRNG for fixtures only; not suitable for credentials or security.
export function seededRandom(seed) {
  let state = 2166136261;
  for (const char of String(seed)) {
    state ^= char.codePointAt(0);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state = state + 1831565813 | 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const int = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
function bounded(value, min, max, label) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`${label} must be an integer from ${min} to ${max}.`);
  return n;
}
export function safeName(value, fallback = "test-file") {
  const raw = String(value).trim();
  const name = raw.replace(/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "_").replace(/^\.+|[. ]+$/g, "").slice(0, 100);
  return /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name) ? "_" + name : name || fallback;
}
export async function checksum(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error("SHA-256 requires HTTPS or localhost.");
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
}
const csvEscape = (value) => {
  let s = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (typeof value !== "number" && /^[\s\u0000-\u001f]*[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};
const xmlEscape = (value) => String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "\uFFFD").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
export function serializeData(records, fields, format) {
  const keys = fields.map((f) => f.name);
  if (format === "json") return JSON.stringify(records, null, 2) + "\n";
  if (format === "jsonl") return records.map((r) => JSON.stringify(r)).join("\n") + "\n";
  if (format === "csv") return [keys.map(csvEscape).join(","), ...records.map((r) => keys.map((k) => csvEscape(r[k])).join(","))].join("\r\n") + "\r\n";
  if (format === "xml") return '<?xml version="1.0" encoding="UTF-8"?>\n<records>\n' + records.map((r) => "  <record>" + keys.map((k) => r[k] === null ? `<field name="${xmlEscape(k)}" null="true"/>` : `<field name="${xmlEscape(k)}">${xmlEscape(typeof r[k] === "object" ? JSON.stringify(r[k]) : r[k])}</field>`).join("") + "</record>").join("\n") + "\n</records>\n";
  throw new Error("Unsupported data format.");
}
const types = ["integer", "decimal", "boolean", "string", "date", "datetime", "uuid", "sequence", "email", "phone", "name", "company", "country", "city", "currency", "percentage", "url", "enum", "null", "object"];
export const FIELD_TYPES = Object.freeze(types);
export const TEMPLATES = Object.freeze({
  customers: [["id", "sequence"], ["name", "name"], ["email", "email"], ["country", "country"], ["active", "boolean"]],
  products: [["id", "sequence"], ["sku", "uuid"], ["title", "string"], ["price", "currency"], ["stock", "integer"]],
  orders: [["order_id", "sequence"], ["customer_id", "integer"], ["total", "currency"], ["ordered_at", "datetime"], ["status", "enum", "", "", "pending, paid, shipped"]],
  users: [["id", "uuid"], ["email", "email"], ["name", "name"], ["created_at", "date"], ["active", "boolean"]],
  todos: [["id", "sequence"], ["title", "string"], ["completed", "boolean"], ["due", "date"]],
  posts: [["id", "sequence"], ["title", "string"], ["body", "string", "20", "100"], ["published", "date"]],
  transactions: [["id", "uuid"], ["amount", "currency"], ["date", "datetime"], ["category", "enum", "", "", "services, goods, travel"]],
  inventory: [["id", "sequence"], ["sku", "uuid"], ["quantity", "integer"], ["warehouse", "enum", "", "", "North, South, East"]],
  tickets: [["id", "sequence"], ["subject", "string"], ["priority", "enum", "", "", "low, medium, high"], ["open", "boolean"]],
  api: [["id", "uuid"], ["url", "url"], ["status", "integer", "200", "299"], ["duration_ms", "integer", "0", "1000"]],
  logs: [["time", "datetime"], ["level", "enum", "", "", "debug, info, warn, error"], ["message", "string"]]
});
export function templateFields(key) {
  return (TEMPLATES[key] || TEMPLATES.customers).map(([name, type, min = "", max = "", choices = ""]) => ({ name, type, min, max, choices, nullRate: 0, unique: false }));
}
function numericRange(field, defaults, integer = true) {
  const a = field.min === "" || field.min == null ? defaults[0] : Number(field.min);
  const b = field.max === "" || field.max == null ? defaults[1] : Number(field.max);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a > b || Math.abs(a) > 1e9 || Math.abs(b) > 1e9 || integer && (!Number.isSafeInteger(a) || !Number.isSafeInteger(b))) throw new Error(`Invalid range for ${field.name}.`);
  return [a, b];
}
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}
function syntheticValue(f, rng, i) {
  switch (f.type) {
    case "sequence":
      return i + 1;
    case "null":
      return null;
    case "boolean":
      return rng() < 0.5;
    case "integer":
      return int(rng, ...numericRange(f, [0, 1e3]));
    case "decimal":
    case "currency":
    case "percentage": {
      const [lo, hi] = numericRange(f, f.type === "percentage" ? [0, 100] : [0, 1e3], false);
      const a = Math.ceil(lo * 100), b = Math.floor(hi * 100);
      if (a > b) throw new Error(`No two-decimal values in range for ${f.name}.`);
      return int(rng, a, b) / 100;
    }
    case "string": {
      const [lo, hi] = numericRange(f, [8, 24]);
      if (lo < 0 || hi > 256) throw new Error(`String length for ${f.name} must be 0\u2013256.`);
      return Array.from({ length: int(rng, lo, hi) }, () => pick(rng, "abcdefghijklmnopqrstuvwxyz0123456789")).join("");
    }
    case "date":
    case "datetime": {
      const lo = validDate(f.min || "2020-01-01"), hi = validDate(f.max || "2030-12-31");
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi || hi - lo > 100 * 366 * 864e5) throw new Error(`Use valid YYYY-MM-DD dates within 100 years for ${f.name}.`);
      const time = f.type === "date" ? lo + int(rng, 0, (hi - lo) / 864e5) * 864e5 : lo + int(rng, 0, (hi - lo) / 1e3 + 86399) * 1e3;
      const iso = new Date(time).toISOString();
      return f.type === "date" ? iso.slice(0, 10) : iso;
    }
    case "uuid":
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => (c === "x" ? int(rng, 0, 15) : int(rng, 8, 11)).toString(16));
    case "email":
      return `test-${i + 1}-${int(rng, 1e3, 9999)}@example.invalid`;
    case "phone":
      return `+1-202-555-${String(100 + int(rng, 0, 99)).padStart(4, "0")}`;
    case "name":
      return `Test Person ${i + 1}`;
    case "company":
      return `Example Company ${i + 1}`;
    case "country":
      return pick(rng, ["Romania", "France", "Germany", "Canada", "Japan", "Australia"]);
    case "city":
      return pick(rng, ["Example City", "Sample Town", "Fixture Bay", "Demo Village"]);
    case "url":
      return `https://example.invalid/items/${i + 1}`;
    case "enum": {
      const choices = String(f.choices || "").split(",").map((s) => s.trim()).filter(Boolean);
      if (!choices.length || choices.length > 50 || choices.some((s) => s.length > 128)) throw new Error(`Enter 1\u201350 comma-separated choices for ${f.name}, each at most 128 characters.`);
      return pick(rng, choices);
    }
    case "object":
      return { id: i + 1, active: rng() < 0.5 };
    default:
      throw new Error("Unknown field type.");
  }
}
export function generateDataset({ fields, count, seed, format }) {
  count = bounded(count, 1, 5e3, "Record count");
  if (!Array.isArray(fields) || !fields.length || fields.length > 20) throw new Error("Define 1\u201320 fields.");
  if (!["json", "csv", "xml", "jsonl"].includes(format)) throw new Error("Unsupported data format.");
  const seen = new Set();
  fields = fields.map((f) => {
    const name = String(f.name).trim();
    if (!name || name.length > 60 || /[\x00-\x1f]/.test(name) || seen.has(name) || !types.includes(f.type) || ["__proto__", "constructor", "prototype"].includes(name)) throw new Error("Field names must be distinct, safe and 1\u201360 characters; choose a supported type.");
    seen.add(name);
    return { ...f, name, nullRate: bounded(f.nullRate ?? 0, 0, 100, "Null percentage") };
  });
  const rng = seededRandom(seed), used = fields.map(() => new Set()), records = [];
  for (const f of fields) syntheticValue(f, seededRandom("validation"), 0);
  for (let i = 0; i < count; i++) {
    const row = Object.create(null);
    fields.forEach((f, j) => {
      if (rng() * 100 < f.nullRate) {
        row[f.name] = null;
        return;
      }
      let value;
      for (let tries = 0; tries < 128; tries++) {
        value = syntheticValue(f, rng, i);
        const key = JSON.stringify(value);
        if (!f.unique || !used[j].has(key)) {
          if (f.unique) used[j].add(key);
          row[f.name] = value;
          return;
        }
      }
      throw new Error(`Cannot generate enough unique values for ${f.name}. Reduce count or widen the range.`);
    });
    records.push(row);
  }
  const text = serializeData(records, fields, format);
  const bytes = utf8(text);
  if (bytes.length > 10 * MiB) throw new Error("Generated data exceeds 10 MiB. Reduce records or fields.");
  return { bytes, preview: JSON.stringify(records.slice(0, 5), null, 2), count, fields: fields.length };
}
const u32 = (n) => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
function crc32(bytes) {
  let crc = 4294967295;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 ? 3988292384 : 0);
  }
  return (crc ^ 4294967295) >>> 0;
}
function pngChunk(name, data) {
  const contents = concat(utf8(name), data);
  return concat(u32(data.length), contents, u32(crc32(contents)));
}
// Encode a small RGB PNG with a single stored DEFLATE block and verified checksums.
function png(rng) {
  const w = 32, h = 32, raw = new Uint8Array(h * (1 + w * 3));
  const tint = int(rng, 0, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let at = y * (1 + w * 3) + 1 + x * 3;
    raw.set([tint, x * 8, y * 8], at);
  }
  let a = 1, b = 0;
  for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  const len = raw.length;
  const z = concat(Uint8Array.of(120, 1, 1, len & 255, len >>> 8, ~len & 255, ~len >>> 8 & 255), raw, u32(b << 16 | a));
  return concat(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pngChunk("IHDR", concat(u32(w), u32(h), Uint8Array.of(8, 2, 0, 0, 0))), pngChunk("IDAT", z), pngChunk("IEND", new Uint8Array()));
}
function exactText(size, pattern, rng) {
  const bytes = new Uint8Array(size);
  if (pattern === "random") {
    for (let i2 = 0; i2 < size; i2++) bytes[i2] = int(rng, 32, 126);
    return bytes;
  }
  const line = utf8(pattern === "unicode" ? "Test \u2022 caf\xE9 \u2022 \u65E5\u672C\u8A9E \u2022 \u{1F600}\n" : pattern === "special" ? 'Test , " & < > 	\r\n' : "Kreativ synthetic test file.\n");
  let i = 0;
  for (; i + line.length <= size; i += line.length) bytes.set(line, i);
  bytes.fill(32, i);
  return bytes;
}
export async function generateFiles(options, adapters = {}) {
  const { format, seed } = options;
  if (!Object.hasOwn(FORMATS, format)) throw new Error("Unsupported file format.");
  const count = bounded(options.count, 1, 20, "File count");
  const sized = format === "txt" || format === "bin";
  const size = sized ? bounded(options.size, 0, 25 * MiB, "Size in bytes") : 0;
  if (size * count > 50 * MiB) throw new Error("Combined file size must not exceed 50 MiB.");
  const base = safeName(options.name).replace(new RegExp(`\\.${format}$`, "i"), "") || "test-file";
  const files = [];
  let previous;
  for (let i = 0; i < count; i++) {
    const rng = seededRandom(`${seed}:${options.identical ? 0 : i}`), id = int(rng, 1e4, 99999), label = `Synthetic fixture ${id}`;
    let bytes;
    if (options.identical && previous) bytes = previous;
    else if (format === "txt") bytes = exactText(size, options.pattern === "repeat" ? `repeat` : options.pattern, rng);
    else if (format === "bin") {
      bytes = new Uint8Array(size);
      for (let j = 0; j < size; j++) bytes[j] = options.pattern === "repeat" ? 65 : int(rng, 0, 255);
    } else if (format === "png") bytes = png(rng);
    else if (format === "pdf") {
      if (!adapters.pdf) throw new Error("PDF generation unavailable.");
      bytes = await adapters.pdf(label);
    } else if (format === "zip") {
      if (!adapters.zip) throw new Error("ZIP generation unavailable.");
      bytes = await adapters.zip([{ name: "fixture.txt", bytes: utf8(label + "\n") }]);
    } else if (format === "csv") bytes = utf8("id,label\r\n" + id + "," + label + "\r\n");
    else if (format === "json") bytes = utf8(JSON.stringify({ id, label, synthetic: true }, null, 2) + "\n");
    else if (format === "xml") bytes = utf8(`<?xml version="1.0" encoding="UTF-8"?>
<fixture id="${id}">${label}</fixture>
`);
    else if (format === "md") bytes = utf8(`# ${label}

Synthetic Markdown for software testing.
`);
    else if (format === "html") bytes = utf8(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${label}</title></head><body><h1>${label}</h1><p>Synthetic HTML.</p></body></html>
`);
    else if (format === "svg") bytes = utf8(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><title>${label}</title><rect width="64" height="64" fill="#${int(rng, 0, 16777215).toString(16).padStart(6, "0")}"/></svg>
`);
    previous = bytes;
    const name = base + (count > 1 ? `-${String(i + 1).padStart(2, "0")}` : "") + "." + format;
    files.push({ name, bytes, size: bytes.length, mime: FORMATS[format], sha256: await checksum(bytes) });
  }
  const manifest = { generatorVersion: VERSION, seed: String(seed), parameters: { format, count, name: base, targetBytes: sized ? size : null, pattern: options.pattern, identical: !!options.identical }, files: files.map(({ bytes, ...f }) => f) };
  return { files, manifest };
}
function starts(bytes, values) {
  return values.every((v, i) => bytes[i] === v);
}
export function inspectHeader(bytes, filename, size = bytes.length) {
  const hex = Array.from(bytes.slice(0, 128), (n) => n.toString(16).padStart(2, "0")).join(" ");
  const ext = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
  let format = "Unknown", mime = "", extensions = [], details = {}, signature = "No recognized signature";
  const set = (f, m, e, s) => {
    format = f;
    mime = m;
    extensions = e;
    signature = s;
  };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  try {
    text = decoder.decode(bytes.slice(0, 4096), { stream: bytes.length < size || bytes.length > 4096 });
  } catch {
  }
  if (starts(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) {
    set("PNG", "image/png", ["png"], "PNG signature");
    if (bytes.length >= 24 && new TextDecoder().decode(bytes.slice(12, 16)) === "IHDR") {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      details.width = view.getUint32(16);
      details.height = view.getUint32(20);
    }
  } else if (starts(bytes, [255, 216, 255])) {
    set("JPEG", "image/jpeg", ["jpg", "jpeg"], "JPEG SOI");
    const end = Math.min(bytes.length, 65536);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 2; i + 4 < end; ) {
      if (bytes[i++] !== 255) break;
      while (i < end && bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (marker === 218 || marker === 217 || i + 2 > end) break;
      if (marker === 1 || marker >= 208 && marker <= 215) continue;
      const length = view.getUint16(i);
      if (length < 2 || i + length > end) break;
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker) && length >= 7) {
        details.height = view.getUint16(i + 3);
        details.width = view.getUint16(i + 5);
        break;
      }
      i += length;
    }
  } else if (starts(bytes, [71, 73, 70, 56])) {
    set("GIF", "image/gif", ["gif"], "GIF header");
    if (bytes.length >= 10) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      details.width = view.getUint16(6, true);
      details.height = view.getUint16(8, true);
    }
  } else if (starts(bytes, [37, 80, 68, 70, 45])) {
    set("PDF", "application/pdf", ["pdf"], "%PDF-");
    details.version = new TextDecoder().decode(bytes.slice(5, 8));
  } else if (starts(bytes, [80, 75, 3, 4]) || starts(bytes, [80, 75, 5, 6]) || starts(bytes, [80, 75, 7, 8])) set("ZIP container", "application/zip", ["zip", "docx", "xlsx", "pptx", "odt", "ods", "odp", "epub", "jar", "apk"], "PK ZIP signature");
  else if (starts(bytes, [82, 73, 70, 70]) && bytes.length >= 12) {
    const kind = new TextDecoder().decode(bytes.slice(8, 12));
    if (kind === "WAVE") {
      set("WAV", "audio/wav", ["wav"], "RIFF/WAVE");
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const end = Math.min(bytes.length, 65536);
      for (let i = 12; i + 8 <= end; ) {
        const chunkLength = view.getUint32(i + 4, true);
        if (new TextDecoder().decode(bytes.slice(i, i + 4)) === "fmt " && chunkLength >= 16 && i + 24 <= end) {
          details.channels = view.getUint16(i + 10, true);
          details.sampleRateHz = view.getUint32(i + 12, true);
          details.bitsPerSample = view.getUint16(i + 22, true);
          break;
        }
        if (chunkLength > end - i - 8) break;
        i += 8 + chunkLength + chunkLength % 2;
      }
    }
    if (kind === "WEBP") set("WebP", "image/webp", ["webp"], "RIFF/WEBP");
  } else if (starts(bytes, [119, 79, 70, 70])) set("WOFF", "font/woff", ["woff"], "wOFF");
  else if (starts(bytes, [119, 79, 70, 50])) set("WOFF2", "font/woff2", ["woff2"], "wOF2");
  else if (starts(bytes, [79, 84, 84, 79])) set("OpenType", "font/otf", ["otf"], "OTTO");
  else if (starts(bytes, [0, 1, 0, 0])) set("Possible TrueType", "font/ttf", ["ttf"], "sfnt version header");
  else if (starts(bytes, [73, 68, 51])) set("Possible MP3", "audio/mpeg", ["mp3"], "ID3 tag");
  else if (starts(bytes, [102, 76, 97, 67])) set("FLAC", "audio/flac", ["flac"], "fLaC");
  else if (starts(bytes, [79, 103, 103, 83])) set("Ogg container", "application/ogg", ["ogg", "oga", "ogv", "opus"], "OggS");
  else if (bytes.length >= 12 && new TextDecoder().decode(bytes.slice(4, 8)) === "ftyp") set("ISO base media container", "", ["mp4", "m4a", "m4v", "mov", "3gp", "avif", "heic", "heif"], "ftyp");
  else if (starts(bytes, [26, 69, 223, 163])) set("EBML container", "", ["webm", "mkv", "mka"], "EBML header");
  else if (size === 0) format = "Empty file";
  else if (text && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) {
    format = "UTF-8 text (preview)";
    mime = "text/plain";
    const trimmed = text.trimStart();
    if (/^<svg[\s>]/i.test(trimmed)) set("Possible SVG", "image/svg+xml", ["svg"], "Text prefix");
    else if (/^<!doctype html\b|^<html[\s>]/i.test(trimmed)) set("Possible HTML", "text/html", ["html", "htm"], "Text prefix");
    else if (/^<\?xml\b/i.test(trimmed)) set("Possible XML", "application/xml", ["xml", "svg"], "Text prefix");
    else if (size <= MiB && bytes.length === size) {
      try {
        const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        set("JSON", "application/json", ["json"], "Valid JSON syntax");
        details.root = Array.isArray(parsed) ? "array" : parsed === null ? "null" : typeof parsed;
      } catch {
        if (ext === "csv") details.note = "CSV extension; delimiter structure not validated.";
      }
    }
  }
  const mismatch = !!(ext && extensions.length && !extensions.includes(ext));
  return { extension: ext, format, detectedMime: mime, signature, details, mismatch, hex, textPreview: format === "Unknown" || !text || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text) ? "" : text.slice(0, 2048) };
}
export async function inspectFile(file) {
  if (!file || file.size > 50 * MiB) throw new Error("Choose a file up to 50 MiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { filename: file.name, size: file.size, browserMime: file.type || "Not supplied", modified: file.lastModified > 0 ? new Date(file.lastModified).toISOString() : null, sha256: await checksum(bytes), ...inspectHeader(bytes, file.name, file.size) };
}
