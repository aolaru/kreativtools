import { assertText, escapeMarkdown, fencedText, MAX_OUTPUT } from "./engine.mjs";
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED", "TEMPLATE", "CANVAS", "SVG", "HEAD", "META", "LINK", "BASE", "VIDEO", "AUDIO"]);
const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "NAV", "FIGURE", "FIGCAPTION", "ADDRESS", "DETAILS", "SUMMARY", "DL", "DT", "DD", "FORM", "FIELDSET"]);
function safeTarget(raw) {
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) return "";
  const value = raw.trim();
  try {
    const url = new URL(value, "https://example.invalid/");
    if (!["http:", "https:", "mailto:"].includes(url.protocol)) return "";
  } catch {
    return "";
  }
  return value.replace(/[\s()<>\\]/g, (c) => encodeURIComponent(c));
}
// Keep whitespace outside Markdown delimiters so adjacent text does not merge.
const wrapInline = (text, open, close = open) => {
  const value = text.trim();
  if (!value) return text;
  return (/^\s/.test(text) ? " " : "") + open + value + close + (/\s$/.test(text) ? " " : "");
};
const inlineCode = (text) => {
  let longest = 0;
  for (const m of text.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
  const f = "`".repeat(longest + 1);
  return `${f} ${text} ${f}`;
};
export function htmlToMarkdown(html, options = {}) {
  assertText(html, 1024 * 1024);
  if (!html.trim()) throw new Error("Enter HTML to convert.");
  // A detached template is inert: never attach uploaded markup to the live DOM.
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = options.main !== false ? template.content.querySelector('main, [role="main"]') || template.content.querySelector("article") || template.content : template.content;
  let visited = 0;
  function render(node, depth = 0, listDepth = 0) {
    if (++visited > 3e4 || depth > 100) throw new Error("HTML is too complex. Convert a smaller fragment.");
    if (node.nodeType === 3) return escapeMarkdown(node.nodeValue.replace(/\s+/gu, " "));
    if (node.nodeType !== 1 && node.nodeType !== 11) return "";
    const tag = (node.tagName || "").toUpperCase();
    if (SKIP.has(tag) || options.removeNavigation !== false && ["NAV", "ASIDE"].includes(tag) || options.removeFooter !== false && tag === "FOOTER" || options.removeForms !== false && ["FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA"].includes(tag)) return "";
    const children = () => Array.from(node.childNodes, (n) => render(n, depth + 1, listDepth)).join("");
    if (tag === "PRE") return "\n\n" + fencedText(node.textContent || "") + "\n\n";
    if (tag === "CODE") return inlineCode(node.textContent || "");
    if (tag === "IMG") {
      const alt = escapeMarkdown(node.getAttribute("alt") || "Image");
      const src = safeTarget(node.getAttribute("src"));
      return options.images && src ? `![${alt}](${src})` : alt;
    }
    if (tag === "A") {
      const label = children(), href = safeTarget(node.getAttribute("href"));
      return options.links !== false && href ? wrapInline(label.trim() ? label : escapeMarkdown(href), "[", `](${href})`) : label;
    }
    if (tag === "BR") return "\n";
    if (tag === "HR") return "\n\n---\n\n";
    if (tag === "UL" || tag === "OL") {
      let i = 0;
      const items = Array.from(node.children).filter((n) => n.tagName === "LI").map((li) => {
        const prefix = tag === "OL" ? `${++i}. ` : "- ";
        const inline = Array.from(li.childNodes).filter((n) => !["UL", "OL"].includes(n.tagName)).map((n) => render(n, depth + 1, listDepth + 1)).join("").trim();
        const nested = Array.from(li.children).filter((n) => ["UL", "OL"].includes(n.tagName)).map((n) => render(n, depth + 1, listDepth + 1)).join("");
        return "  ".repeat(listDepth) + prefix + inline.replace(/\n+/g, " ") + nested;
      });
      return "\n" + items.join("\n") + "\n";
    }
    if (tag === "TABLE") {
      const rows = Array.from(node.querySelectorAll("tr")).filter((row2) => row2.closest("table") === node);
      if (rows.length > 500) throw new Error("Table exceeds 500 rows.");
      const cells = rows.map((row2) => Array.from(row2.children).filter((n) => ["TD", "TH"].includes(n.tagName)).map((n) => render(n, depth + 1, listDepth).trim().replace(/\n+/g, " ")));
      const columns = Math.max(0, ...cells.map((row2) => row2.length));
      if (columns > 100) throw new Error("Table exceeds 100 columns.");
      if (!columns) return "";
      const row = (c) => "| " + Array.from({ length: columns }, (_, i) => c[i] || "").join(" | ") + " |";
      const header = rows[0]?.querySelector("th") ? cells.shift() : Array.from({ length: columns }, (_, i) => `Column ${i + 1}`);
      return "\n\n" + [row(header), row(Array(columns).fill("---")), ...cells.map(row)].join("\n") + "\n\n";
    }
    const text = children();
    if (/^H[1-6]$/.test(tag)) return "\n\n" + "#".repeat(Number(tag[1])) + " " + text.trim() + "\n\n";
    if (["STRONG", "B"].includes(tag)) return wrapInline(text, "**");
    if (["EM", "I"].includes(tag)) return wrapInline(text, "*");
    if (["S", "DEL", "STRIKE"].includes(tag)) return wrapInline(text, "~~");
    if (tag === "BLOCKQUOTE") return "\n\n" + text.trim().split("\n").map((l) => "> " + l).join("\n") + "\n\n";
    if (BLOCK.has(tag)) return "\n\n" + text.trim() + "\n\n";
    return text;
  }
  const raw = render(root);
  const lines = raw.split("\n");
  let fence = null, blanks = 0;
  const output = [];
  for (const line of lines) {
    const marker = line.match(/^(`{3,})\s*$/);
    if (marker && (!fence || marker[1] === fence)) {
      fence = fence ? null : marker[1];
      output.push(line);
      blanks = 0;
      continue;
    }
    if (fence) {
      output.push(line);
      continue;
    }
    const clean = line.trimEnd();
    if (!clean.trim()) {
      if (++blanks <= 1) output.push("");
    } else {
      blanks = 0;
      output.push(clean);
    }
  }
  const markdown = output.join("\n").trim();
  assertText(markdown, MAX_OUTPUT);
  return markdown;
}
