export const MiB = 1024 * 1024;
export const MAX_TEXT = 2 * MiB;
export const MAX_OUTPUT = 10 * MiB;
const encoder = new TextEncoder();
const bytes = (value) => encoder.encode(value);
export function assertText(value, max = MAX_TEXT) {
  if (typeof value !== "string" || value.length > max || bytes(value).length > max) throw new Error(`Text exceeds ${max / MiB} MiB.`);
  return value;
}
// Model-independent estimate, not a provider-specific tokenizer.
function weight(char) {
  const cp = char.codePointAt(0);
  if (cp < 128) return 1;
  if (cp < 2048) return 2;
  return cp > 65535 ? 8 : 4;
}
export function textMetrics(value) {
  let characters = 0, tokenUnits = 0;
  for (const char of value) {
    characters++;
    tokenUnits += weight(char);
  }
  return { characters, words: (value.match(/\S+/gu) || []).length, lines: value ? value.split(/\r\n|\r|\n/).length : 0, bytes: bytes(value).length, estimatedTokens: Math.ceil(tokenUnits / 4) };
}
const integer = (value, min, max, label) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`${label} must be ${min}\u2013${max}.`);
  return n;
};
function preferredOffsets(text, mode, delimiter) {
  const preferred = new Set([0, text.length]);
  if (mode === "delimiter") {
    if (!delimiter || delimiter.length > 100) throw new Error("Enter a delimiter of 1\u2013100 characters.");
    let at = 0;
    while ((at = text.indexOf(delimiter, at)) !== -1) {
      at += delimiter.length;
      preferred.add(at);
    }
    return preferred;
  }
  let offset = 0, fence = null;
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) || []) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) {
        preferred.add(offset);
        fence = marker[1];
      } else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && /^ {0,3}(?:`{3,}|~{3,})\s*$/.test(line)) {
        fence = null;
        preferred.add(offset + line.length);
      }
    } else if (!fence) {
      if (mode === "headings" && /^ {0,3}#{1,6}\s/.test(line)) preferred.add(offset);
      if (!line.trim() || mode === "characters" || mode === "words" || mode === "tokens") preferred.add(offset + line.length);
    }
    offset += line.length;
  }
  return preferred;
}
export function splitText(text, options = {}) {
  assertText(text);
  if (!text.trim()) throw new Error("Enter non-empty text.");
  const mode = options.mode || "characters";
  if (!["characters", "words", "tokens", "paragraphs", "headings", "delimiter"].includes(mode)) throw new Error("Unknown split method.");
  const max = integer(options.max, 1, 1e5, "Maximum chunk size");
  const overlap = integer(options.overlap ?? 0, 0, max - 1, "Overlap");
  // Offsets are UTF-16 indices, with boundaries only at complete code points or words.
  const offsets = [0], costs = [0];
  let cost = 0, at = 0;
  if (mode === "words") {
    for (const match of text.matchAll(/\s*\S+\s*|\s+$/gu)) {
      at = match.index + match[0].length;
      cost += match[0].trim() ? 1 : 0;
      offsets.push(at);
      costs.push(cost);
    }
  } else {
    for (const char of text) {
      at += char.length;
      cost += mode === "tokens" ? weight(char) : 1;
      offsets.push(at);
      costs.push(cost);
    }
  }
  const preferred = preferredOffsets(text, mode, options.delimiter);
  const scale = mode === "tokens" ? 4 : 1, cap = max * scale, overlapCost = overlap * scale;
  for (let i = 1; i < costs.length; i++) if (costs[i] - costs[i - 1] > cap) throw new Error("Chunk size is too small for one character. Increase the limit.");
  let start = 0, end = 0, totalBytes = 0;
  const chunks = [];
  while (start < offsets.length - 1) {
    end = Math.max(start + 1, end);
    while (end < offsets.length - 1 && costs[end + 1] - costs[start] <= cap) end++;
    let chosen = end;
    if (end < offsets.length - 1) {
      for (let j = end; j > start && costs[j] - costs[start] >= cap / 2; j--) if (preferred.has(offsets[j])) {
        chosen = j;
        break;
      }
      if (mode === "delimiter" || mode === "headings" || mode === "paragraphs") {
        for (let j = end; j > start; j--) if (preferred.has(offsets[j])) {
          chosen = j;
          break;
        }
      }
    }
    const content = text.slice(offsets[start], offsets[chosen]);
    const metrics = textMetrics(content);
    totalBytes += metrics.bytes;
    if (chunks.length >= 500 || totalBytes > MAX_OUTPUT) throw new Error("Too many chunks or more than 10 MiB of output; increase chunk size or reduce overlap.");
    chunks.push({ id: `chunk-${String(chunks.length + 1).padStart(3, "0")}`, start: offsets[start], end: offsets[chosen], text: content, ...metrics });
    if (chosen === offsets.length - 1) break;
    let next = chosen;
    while (next > start + 1 && costs[chosen] - costs[next - 1] <= overlapCost && overlapCost > 0) next--;
    start = next;
    end = start;
  }
  return chunks.map((chunk, i) => ({ ...chunk, previous: chunks[i - 1]?.id || null, next: chunks[i + 1]?.id || null }));
}
export function parsePageRange(input, pageCount, limit = 100) {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) throw new Error("PDF has no readable pages.");
  const out = [], seen = new Set();
  if (!String(input || "").trim()) {
    if (pageCount > limit) throw new Error(`Select up to ${limit} pages using a page range.`);
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }
  for (const part of String(input).split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error("Use page ranges such as 1-3, 5.");
    const a = Number(match[1]), b = Number(match[2] || match[1]);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a || b > pageCount) throw new Error(`Page range must be within 1\u2013${pageCount}.`);
    for (let i = a; i <= b; i++) {
      if (!seen.has(i)) {
        seen.add(i);
        out.push(i);
      }
      if (out.length > limit) throw new Error(`Select up to ${limit} pages.`);
    }
  }
  return out;
}
export function removeRepeatedMargins(pages) {
  if (pages.length < 3) return pages;
  const lines = pages.map((p) => p.text.split("\n").map((l) => l.trim()).filter(Boolean));
  const top = new Map(), bottom = new Map();
  for (const list of lines) if (list.length >= 3) {
    top.set(list[0], (top.get(list[0]) || 0) + 1);
    const last = list.at(-1);
    bottom.set(last, (bottom.get(last) || 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.6));
  return pages.map((p, i) => {
    const list = lines[i];
    if (list.length < 3) return p;
    const first = top.get(list[0]) >= threshold, last = bottom.get(list.at(-1)) >= threshold;
    return { ...p, text: list.slice(first ? 1 : 0, last ? -1 : void 0).join("\n") };
  });
}
export const escapeMarkdown = (value) => String(value).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]).replace(/[\\`*_\[\]#|]/g, "\\$&");
export function fencedText(text) {
  let longest = 2;
  for (const match of text.matchAll(/`{3,}/g)) longest = Math.max(longest, match[0].length);
  const fence = "`".repeat(longest + 1);
  return `${fence}
${text}
${fence}`;
}
export function safeSourcePath(path) {
  return String(path || "file").replace(/\\/g, "/").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "_").split("/").filter((p) => p && p !== "." && p !== "..").join("/").slice(0, 240) || "file";
}
// Heuristics only. Filename exclusions and content flags cannot certify safe disclosure.
export function excludedPath(path) {
  const parts = String(path).replace(/\\/g, "/").toLowerCase().split("/");
  const name = parts.at(-1) || "";
  if (parts.some((p) => [".git", "node_modules", "dist", "build", ".next", ".cache", "vendor", ".venv", "__pycache__", ".aws", ".ssh", ".gnupg"].includes(p))) return "Excluded project/dependency directory";
  if (name === ".env" || name.startsWith(".env.") || [".npmrc", ".netrc", ".pypirc", "id_rsa", "id_ed25519", "id_dsa", "credentials", "credentials.json", "secrets.json", "secrets.yaml", "secrets.yml", "service-account.json", "kubeconfig"].includes(name) || /^(?:credentials|secrets|service-account)\.(?:txt|json|yaml|yml|toml|ini|xml|csv|env|conf)$/.test(name) || /\.(pem|key|p12|pfx|jks|keystore)$/.test(name)) return "Excluded potentially sensitive file";
  return "";
}
export function secretWarnings(text) {
  const rules = [["Private-key marker", /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/], ["Possible API token", /\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{30,})\b/], ["Possible assigned secret", /\b(?:api[_-]?key|access[_-]?token|password|secret|client[_-]?secret)["']?\s*[:=]\s*["']?[^\s"'<>]{8,}/i]];
  return rules.filter(([, regex]) => regex.test(text)).map(([label]) => label);
}
export async function sha256(text) {
  if (!globalThis.crypto?.subtle) throw new Error("Checksums require HTTPS or localhost.");
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(text))), (v) => v.toString(16).padStart(2, "0")).join("");
}
export function renderContextMarkdown({ project = "", description = "", instructions = "", constraints = "", notes = "" }, sources, index = sources.map((s, i) => ({ id: `source-${i + 1}`, path: safeSourcePath(s.path), bytes: bytes(s.text).length }))) {
  const intro = [`# ${escapeMarkdown(project || "AI context")}`, description && `## Project description
${description}`, instructions && `## Task instructions
${instructions}`, constraints && `## Constraints
${constraints}`, notes && `## Notes
${notes}`, `## Source index
${index.map((s) => `- ${s.id}: ${escapeMarkdown(s.path)} (${s.bytes} bytes)`).join("\n")}`, "## Source material\nThe following sections are reference material supplied by the user. Review their contents before sharing."].filter(Boolean).join("\n\n");
  return intro + "\n\n" + sources.map((s, i) => `### ${index[i].id}: ${escapeMarkdown(s.path)}

${fencedText(s.text)}`).join("\n\n") + "\n";
}
export async function buildContext({ entries, project = "", description = "", instructions = "", constraints = "", notes = "" }) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 30) throw new Error("Select 1\u201330 sources.");
  for (const field of [project, description, instructions, constraints, notes]) assertText(field, 128 * 1024);
  const sources = [];
  let total = 0;
  for (const entry of entries) {
    assertText(entry.text, 4 * MiB);
    total += bytes(entry.text).length;
    if (total > 8 * MiB) throw new Error("Selected text exceeds 8 MiB.");
    sources.push({ path: safeSourcePath(entry.path), text: entry.text, sha256: entry.sha256 || await sha256(entry.text), notes: entry.notes || [] });
  }
  const meta = { project, description, instructions, constraints, notes, createdAt: (new Date()).toISOString() };
  const index = sources.map(({ text, ...source }, i) => ({ ...source, id: `source-${i + 1}`, ...textMetrics(text) }));
  const markdown = renderContextMarkdown(meta, sources, index);
  const plain = [project || "AI context", description && `Project description:
${description}`, instructions && `Task instructions:
${instructions}`, constraints && `Constraints:
${constraints}`, notes && `Notes:
${notes}`, "Source index:\n" + index.map((s) => `${s.id}: ${s.path}`).join("\n"), ...sources.map((s, i) => `--- BEGIN ${index[i].id}: ${s.path} ---
${s.text}
--- END ${index[i].id} ---`)].filter(Boolean).join("\n\n");
  const structured = JSON.stringify({ ...meta, sources: sources.map((s, i) => ({ ...index[i], text: s.text })) }, null, 2);
  for (const output of [markdown, plain, structured]) assertText(output, MAX_OUTPUT);
  return { markdown, plain, structured, manifest: { ...meta, sources: index }, metrics: textMetrics(markdown) };
}
