import { MiB, MAX_TEXT, MAX_OUTPUT, textMetrics, excludedPath, secretWarnings, safeSourcePath, sha256, assertText, escapeMarkdown } from "./engine.mjs";
import { htmlToMarkdown } from "./html-extract.mjs";
import { readText, extractPdf, extractBatch, extractFile, fileKind, abortCheck } from "./extract.mjs";
import { CONTEXT_FIELDS, PROFILES, parseExclusions, customExcluded, contextBudget, validateTemplate } from "./context-tools.mjs";
const $ = (id) => document.getElementById(id);
const kind = document.querySelector("[data-ai-tool]")?.dataset.aiTool;
const form = $("aiForm"), status = $("aiStatus"), results = $("aiResults"), input = $("aiFile");
const el = (tag, text, className) => {
  const n = document.createElement(tag);
  if (text !== void 0) n.textContent = text;
  if (className) n.className = className;
  return n;
};
const button = (text, action) => {
  const n = el("button", text);
  n.type = "button";
  n.addEventListener("click", action);
  return n;
};
const fmt = (n) => n.toLocaleString("en-US");
const summary = (m) => `${fmt(m.words)} words \xB7 ${fmt(m.characters)} characters \xB7 ${fmt(m.bytes)} bytes \xB7 ~${fmt(m.estimatedTokens)} tokens`;
const checked = (id) => $(id)?.checked || false;
const mime = (ext) => ext === "json" ? "application/json" : ext === "md" ? "text/markdown" : "text/plain";
const outputName = (name, ext) => `${String(name || "output").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+/, "").slice(0, 100) || "output"}.${ext}`;
let active = null, selected = [], result = null, sourceName = "Pasted text", entries = [], sourceNotices = [], previewEntry = null;
let appliedExclusionText = "", exclusionRules = [];
function clearResult() {
  result = null;
  results.hidden = true;
  if ($("aiPreview")) $("aiPreview").textContent = "";
  if ($("aiSummary")) $("aiSummary").textContent = "";
  if ($("aiWarnings")) $("aiWarnings").replaceChildren();
  window.kreativSession?.clear();
}
function cancel() {
  if (active) {
    active.abort();
    active = null;
    if (kind === "context-builder") renderSources();
  }
  $("aiRun").disabled = false;
  $("aiCancel").disabled = true;
  if ($("fitContext")) $("fitContext").disabled = false;
}
function invalidate(message = "Settings changed. Prepare output again.") {
  cancel();
  clearResult();
  status.textContent = message;
}
async function run(work, success, loading = "Processing locally\u2026") {
  cancel();
  clearResult();
  const controller = new AbortController();
  active = controller;
  $("aiRun").disabled = true;
  $("aiCancel").disabled = false;
  if ($("fitContext")) $("fitContext").disabled = true;
  status.textContent = loading;
  const progress = (text) => {
    if (active === controller) status.textContent = text;
  };
  try {
    const value = await work(controller.signal, progress);
    abortCheck(controller.signal);
    if (active !== controller) return;
    success(value);
    active = null;
    $("aiRun").disabled = false;
    $("aiCancel").disabled = true;
    if ($("fitContext")) $("fitContext").disabled = false;
  } catch (error) {
    if (active !== controller) return;
    active = null;
    $("aiRun").disabled = false;
    $("aiCancel").disabled = true;
    if ($("fitContext")) $("fitContext").disabled = false;
    status.textContent = error.message || "Processing failed.";
  }
}
function worker(kind2, options, signal) {
  return new Promise((resolve, reject) => {
    abortCheck(signal);
    let w;
    const cleanup = () => {
      signal?.removeEventListener("abort", stop);
      w?.terminate();
    };
    const stop = () => {
      cleanup();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    try {
      w = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
      signal?.addEventListener("abort", stop, { once: true });
      w.onmessage = ({ data }) => {
        cleanup();
        data.error ? reject(new Error(data.error)) : resolve(data.result);
      };
      w.onerror = () => {
        cleanup();
        reject(new Error("Local worker failed. Try a supported modern browser."));
      };
      w.postMessage({ kind: kind2, options });
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}
function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })), a = el("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
function warnings(list) {
  const node = $("aiWarnings");
  if (!node) return;
  node.replaceChildren(...list.map((s) => el("li", s)));
  node.hidden = !list.length;
}
function updateOutput(text, name, extra = "") {
  $("aiPreview").textContent = text.length > 4e4 ? text.slice(0, 4e4) + "\n\n[Preview truncated; download the full output.]" : text;
  $("aiSummary").textContent = [summary(textMetrics(text)), extra].filter(Boolean).join(" \xB7 ");
  $("aiDownload").textContent = `Download ${name.split(".").at(-1).toUpperCase()}`;
}
function current() {
  if (!result) return null;
  if (kind === "context-builder") {
    const ext = $("contextFormat").value;
    return { text: ext === "md" ? result.markdown : ext === "txt" ? result.plain : result.structured, name: `ai-context.${ext}`, ext };
  }
  if (kind === "text-splitter") {
    const c = result.chunks[Number($("chunkSelect").value) || 0], ext = result.ext;
    return { text: c.text, name: `${c.id}.${ext}`, ext };
  }
  return { text: result.text, name: result.name, ext: result.ext };
}
function offer(paths) {
  const out = current();
  if (!out || new TextEncoder().encode(out.text).length > MAX_TEXT) {
    window.kreativSession?.clear();
    return;
  }
  window.kreativSession?.offer($("aiDownload"), () => {
    const out2 = current();
    return out2 ? new File([out2.text], out2.name, { type: mime(out2.ext) }) : null;
  }, paths);
}
function displayText(text, name, ext, notes = [], extra = "") {
  result = { text, name, ext };
  warnings(notes);
  updateOutput(text, name, extra);
  results.hidden = false;
  $("aiZip").hidden = true;
  $("aiManifest").hidden = true;
  status.textContent = "Output ready. Review before sharing.";
  offer(["/ai-tools/token-counter/", "/ai-tools/text-splitter/", "/ai-tools/context-builder/"]);
}
function showToken(m) {
  result = m;
  const limit = Number($("tokenLimit").value);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1e7) {
    results.hidden = true;
    status.textContent = "Enter a context limit between 1 and 10,000,000.";
    return;
  }
  $("tokenMetrics").replaceChildren(...Object.entries({ "Estimated tokens": `~${fmt(m.estimatedTokens)}`, "Words": fmt(m.words), "Characters": fmt(m.characters), "UTF-8 bytes": fmt(m.bytes), "Lines": fmt(m.lines), "Remaining (estimate)": fmt(Math.max(0, limit - m.estimatedTokens)) }).map(([label, value]) => {
    const box = el("div", void 0, "ai-metric");
    box.append(el("span", label), el("strong", value));
    return box;
  }));
  const pct = m.estimatedTokens / limit * 100;
  $("tokenUsage").value = Math.min(100, pct);
  $("tokenSummary").textContent = `Estimated usage: ${pct.toFixed(1)}% of ${fmt(limit)} tokens.${pct > 100 ? " Estimated limit exceeded." : " Leave extra room for instructions and the response."}`;
  results.hidden = false;
  status.textContent = "Estimate ready \u2014 not an exact model-specific count.";
}
function renderChunks() {
  const out = current();
  if (!out) return;
  updateOutput(out.text, out.name, `${Number($("chunkSelect").value) + 1} of ${result.chunks.length} chunks`);
  offer(["/ai-tools/token-counter/", "/ai-tools/context-builder/"]);
}
function renderContext() {
  const out = current();
  if (!out) return;
  updateOutput(out.text, out.name, `${result.manifest.sources.length} source${result.manifest.sources.length === 1 ? "" : "s"}`);
  const tokens = textMetrics(out.text).estimatedTokens, available = result.budget.available;
  $("contextExportBudget").textContent = `Estimated ${fmt(tokens)} / ${fmt(available)} available tokens for this format · ${tokens > available ? "Budget exceeded; reduce the selection or split a source." : "Within estimated budget."}`;
  const report = result.redaction;
  $("contextRedactionReport").textContent = report.enabled
    ? `Replaced ${fmt(report.total)} detected occurrence${report.total === 1 ? "" : "s"}${Object.keys(report.counts).length ? " (" + Object.entries(report.counts).map(([k, v]) => k.toLowerCase() + ": " + fmt(v)).join(", ") + ")" : ""}. ${report.pathsHidden ? "Neutral source metadata names used." : "Source names retained (detected text replaced)."} Review for missed sensitive information.`
    : `Text redaction is off. ${report.pathsHidden ? "Neutral source metadata names used." : "Source names retained."}`;
  offer(["/ai-tools/token-counter/", "/ai-tools/text-splitter/"]);
}
function setFiles(files) {
  if (kind === "context-builder") {
    input.value = "";
    loadSources(files);
    return;
  }
  if ($("aiText")) {
    if (!files.length) return;
    if (files.length !== 1) {
      invalidate("Choose one text file.");
      return;
    }
    const file = files[0];
    sourceName = file.name;
    $("aiText").value = "";
    run((signal) => readText(file, kind === "html-to-markdown" ? MiB : MAX_TEXT, signal), (text) => {
      $("aiText").value = text;
      status.textContent = `Opened ${file.name}. Prepare output when ready.`;
    }, "Reading text locally\u2026");
    return;
  }
  invalidate();
  selected = Array.from(files);
  $("aiFileInfo").textContent = selected.length ? `${selected.length} file${selected.length === 1 ? "" : "s"} \xB7 ${fmt(selected.reduce((n, f) => n + f.size, 0))} bytes` : "No files selected.";
}
input?.addEventListener("change", () => setFiles(Array.from(input.files)));
const drop = $("aiDrop");
if (drop) {
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("is-dragging");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-dragging"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("is-dragging");
    input.value = "";
    setFiles(Array.from(e.dataTransfer.files));
  });
}
form.addEventListener("input", (e) => {
  if (e.target === input) return;
  if (e.target === $("tokenLimit") && result) {
    showToken(result);
    return;
  }
  if (e.target === $("aiText")) sourceName = "Pasted text";
  invalidate();
  if (kind === "context-builder") {
    $("redactionOptions").disabled = !$("contextRedact").checked;
    updateBudgetSummary();
  }
});
$("aiCancel").addEventListener("click", () => {
  cancel();
  status.textContent = "Cancelled. No output was saved.";
  if (kind === "context-builder") renderSources();
});
$("aiClear").addEventListener("click", () => {
  cancel();
  clearResult();
  selected = [];
  sourceName = "Pasted text";
  input.value = "";
  if ($("aiText")) $("aiText").value = "";
  if ($("aiFileInfo")) $("aiFileInfo").textContent = "No files selected.";
  if (kind === "context-builder") {
    entries = [];
    sourceNotices = [];
    previewEntry = null;
    $("contextDirectory").value = "";
    form.reset();
    $("redactionOptions").disabled = true;
    $("contextProfile").value = "general";
    $("contextExclusions").value = "";
    $("contextTemplate").value = "";
    $("contextFormat").value = "md";
    exclusionRules = [];
    appliedExclusionText = "";
    $("exclusionStatus").textContent = "No additional rules applied.";
    $("templateStatus").textContent = "Task and template settings cleared.";
    $("sourcePreviewBlock").hidden = true;
    $("sourcePreview").textContent = "";
    $("sourcePreviewTitle").textContent = "";
    renderSources();
  }
  status.textContent = "Cleared.";
});
function renderSources() {
  const list = $("contextSources");
  if (!list) return;
  list.replaceChildren();
  entries.forEach((entry, i) => {
    const row = el("article", void 0, "ai-source");
    const head = el("div", void 0, "ai-source-head"), label = el("label"), check = el("input");
    check.type = "checkbox";
    check.checked = entry.include;
    check.setAttribute("aria-label", `Include ${entry.path}`);
    label.append(check, el("span", entry.path));
    head.append(label);
    row.append(head, el("p", `${fmt(entry.metrics.bytes)} bytes \xB7 ~${fmt(entry.metrics.estimatedTokens)} tokens`, "lab-note"));
    if (entry.flags.length) row.append(el("p", entry.flags.join(" \xB7 "), "lab-note"));
    if (entry.notes.length) {
      const details = el("details");
      details.append(el("summary", "Extraction notes"), ...entry.notes.map((n) => el("p", n)));
      row.append(details);
    }
    const actions = el("div", void 0, "json-editor-actions");
    const move = (delta) => {
      [entries[i], entries[i + delta]] = [entries[i + delta], entries[i]];
      invalidate("Source order changed.");
      renderSources();
      list.children[i + delta]?.querySelector("input")?.focus();
    };
    const up = button("Move up", () => move(-1)), down = button("Move down", () => move(1));
    up.disabled = i === 0;
    down.disabled = i === entries.length - 1;
    const view = button("Preview source", () => {
      previewEntry = entry;
      $("sourcePreviewBlock").hidden = false;
      $("sourcePreviewTitle").textContent = entry.path;
      const preview = $("sourcePreview");
      preview.textContent = entry.text.length > 4e4 ? entry.text.slice(0, 4e4) + "\n\n[Preview truncated.]" : entry.text;
      $("fullSourcePreview").hidden = entry.text.length <= 4e4;
      preview.focus();
    });
    const remove = button("Remove", () => {
      entries.splice(i, 1);
      if (previewEntry === entry) {
        previewEntry = null;
        $("sourcePreviewBlock").hidden = true;
        $("sourcePreview").textContent = "";
        $("sourcePreviewTitle").textContent = "";
      }
      invalidate("Source removed.");
      renderSources();
    });
    check.addEventListener("change", () => {
      entry.include = check.checked;
      invalidate("Source selection changed.");
      updateSourceSummary();
    });
    actions.append(view, up, down, remove);
    row.append(actions);
    list.append(row);
  });
  updateSourceSummary();
}
function updateSourceSummary() {
  $("aiFileInfo").textContent = entries.length ? `${entries.length} source${entries.length === 1 ? "" : "s"} loaded. Choose more files to add.` : "No sources loaded.";
  const included = entries.filter((e) => e.include);
  const overview = $("sourceOverview"), types = new Map();
  entries.forEach(entry => {
    const name = entry.path.split("/").at(-1), ext = name.includes(".") ? name.split(".").at(-1).toUpperCase() : "Text/code";
    types.set(ext, (types.get(ext) || 0) + 1);
  });
  overview.hidden = !entries.length;
  overview.textContent = entries.length ? `Loaded ${fmt(entries.reduce((sum, e) => sum + e.metrics.bytes, 0))} extracted bytes · ${[...types].map(([type, count]) => type + " " + count).join(" · ")}` : "";
  $("sourceSummary").textContent = `${included.length} of ${entries.length} sources selected \xB7 ~${fmt(included.reduce((sum, e) => sum + e.metrics.estimatedTokens, 0))} tokens in source text${sourceNotices.length ? " \xB7 " + sourceNotices.join(" \xB7 ") : ""}`;
  updateBudgetSummary();
}
const fieldId = field => "context" + field[0].toUpperCase() + field.slice(1);
function taskFields() {
  return Object.fromEntries(CONTEXT_FIELDS.map(f => [f, $(fieldId(f)).value]));
}
function budgetSettings() {
  return contextBudget({ limit: $("contextLimit").value, reserve: $("contextReserve").value });
}
function redactionSettings() {
  return { enabled: checked("contextRedact"), emails: checked("redactEmails"), phones: checked("redactPhones"), ips: checked("redactIps"), secrets: checked("redactSecrets"), hidePaths: checked("contextHidePaths"), literals: $("redactLiterals").value };
}
function contextOptions() {
  if ($("contextExclusions").value !== appliedExclusionText) throw new Error("Apply the changed file exclusion rules before building context.");
  const sources = entries.filter(e => e.include).map(e => ({ path: e.path, text: e.text, notes: [...e.notes, ...e.flags] }));
  if (!sources.length) throw new Error("Select at least one source.");
  return { entries: sources, ...taskFields(), redaction: redactionSettings(), budget: budgetSettings() };
}
function updateBudgetSummary() {
  if (kind !== "context-builder") return;
  try {
    const budget = budgetSettings();
    const raw = entries.filter(e => e.include).reduce((sum, e) => sum + e.metrics.estimatedTokens, 0)
      + Object.values(taskFields()).reduce((sum, text) => sum + textMetrics(text).estimatedTokens, 0);
    $("contextBudgetSummary").textContent = `~${fmt(raw)} estimated tokens before redaction and output formatting · ${fmt(budget.available)} available after reserve.`;
  } catch (error) {
    $("contextBudgetSummary").textContent = error.message;
  }
}
function applyRules() {
  const value = $("contextExclusions").value, rules = parseExclusions(value);
  const old = entries.length;
  entries = entries.filter(e => !customExcluded(e.rawPath || e.path, rules));
  if (previewEntry && !entries.includes(previewEntry)) {
    previewEntry = null;
    $("sourcePreviewBlock").hidden = true;
    $("sourcePreview").textContent = "";
    $("sourcePreviewTitle").textContent = "";
  }
  appliedExclusionText = value;
  exclusionRules = rules;
  const removed = old - entries.length;
  $("exclusionStatus").textContent = `${rules.length} additional rule${rules.length === 1 ? "" : "s"} applied.${removed ? " Removed " + removed + " loaded source" + (removed === 1 ? "" : "s") + "; reimport to restore." : ""}`;
  if (removed) renderSources();
}
function loadSources(files) {
  if (!files.length) return;
  invalidate("Reading sources locally…");
  try { applyRules(); }
  catch (error) { $("exclusionStatus").textContent = error.message; status.textContent = "Correct the exclusion rules before importing."; return; }
  sourceNotices = [];
  run(async (signal, progress) => {
    const all = Array.from(files).slice(0, 5e3);
    let skipped = 0, customSkipped = 0, unsupported = 0, limits = Math.max(0, files.length - all.length), raw = entries.reduce((sum, e) => sum + e.rawSize, 0), textBytes = entries.reduce((sum, e) => sum + e.metrics.bytes, 0);
    const errors = [];
    for (let i = 0; i < all.length; i++) {
      abortCheck(signal);
      const file = all[i], rawPath = file.webkitRelativePath || file.name, path = safeSourcePath(rawPath);
      if (excludedPath(rawPath)) {
        skipped++;
        continue;
      }
      if (customExcluded(rawPath, exclusionRules)) { customSkipped++; continue; }
      if (!fileKind(file)) {
        unsupported++;
        continue;
      }
      if (entries.length >= 30 || raw + file.size > 25 * MiB) {
        limits++;
        continue;
      }
      progress(`Reading source ${i + 1} of ${all.length}\u2026`);
      try {
        const extracted = await extractFile(file, { source: false }, signal, progress);
        abortCheck(signal);
        const metrics = textMetrics(extracted.text);
        if (textBytes + metrics.bytes > 8 * MiB) {
          limits++;
          continue;
        }
        const hash = await sha256(extracted.text);
        abortCheck(signal);
        const flags = secretWarnings(extracted.text), duplicate = entries.some((e) => e.sha256 === hash);
        if (duplicate) flags.push("Duplicate extracted text");
        if (!extracted.text.trim()) flags.push("Empty extracted text");
        entries.push({ path, rawPath, text: extracted.text, metrics, sha256: hash, rawSize: file.size, notes: extracted.warnings, flags, include: flags.length === 0 });
        raw += file.size;
        textBytes += metrics.bytes;
      } catch (error) {
        abortCheck(signal);
        if (errors.length < 8) errors.push(`${path}: ${error.message}`);
      }
    }
    return [skipped ? `${skipped} sensitive/dependency files excluded` : "", customSkipped ? `${customSkipped} file${customSkipped === 1 ? "" : "s"} excluded by custom rules` : "", unsupported ? `${unsupported} unsupported files skipped` : "", limits ? `${limits} files skipped due to limits` : "", ...errors].filter(Boolean);
  }, (notices) => {
    sourceNotices = notices;
    renderSources();
    status.textContent = "Sources ready. Review selections and build context.";
  }, "Reading sources locally\u2026");
}
if (kind === "context-builder") {
  const dir = $("contextDirectory");
  $("contextExclusions").addEventListener("input", () => {
    invalidate("Exclusion rules changed. Apply them before building.");
    $("exclusionStatus").textContent = "Changes not applied.";
  });
  $("applyExclusions").addEventListener("click", () => {
    invalidate("Applying file rules.");
    try { applyRules(); status.textContent = "Exclusion rules applied."; }
    catch (error) { $("exclusionStatus").textContent = error.message; status.textContent = "Exclusion rules not applied."; }
  });
  $("applyProfile").addEventListener("click", () => {
    const preset = PROFILES[$("contextProfile").value];
    $("contextInstructions").value = preset.instructions;
    $("contextConstraints").value = preset.constraints;
    invalidate("Task preset applied.");
    $("templateStatus").textContent = "Preset applied to instructions and constraints.";
    updateBudgetSummary();
  });
  $("saveTemplate").addEventListener("click", () => {
    try {
      const template = validateTemplate({ type: "kreativ-context-template", version: 1, fields: taskFields(), exclusions: $("contextExclusions").value, budget: budgetSettings(), redaction: redactionSettings(), profile: $("contextProfile").value, format: $("contextFormat").value });
      download("kreativ-context-template.json", JSON.stringify(template, null, 2), "application/json");
      $("templateStatus").textContent = "Template downloaded. It includes task fields and settings; keep it private if those contain sensitive information.";
    } catch (error) { $("templateStatus").textContent = error.message; }
  });
  $("contextTemplate").addEventListener("change", () => {
    const file = $("contextTemplate").files[0];
    $("contextTemplate").value = "";
    if (!file) return;
    run(async signal => validateTemplate(JSON.parse(await readText(file, 512 * 1024, signal))), template => {
      for (const [field, value] of Object.entries(template.fields)) $(fieldId(field)).value = value;
      $("contextProfile").value = template.profile;
      $("contextFormat").value = template.format;
      $("contextLimit").value = template.budget.limit;
      $("contextReserve").value = template.budget.reserve;
      $("contextRedact").checked = template.redaction.enabled;
      $("contextHidePaths").checked = template.redaction.hidePaths;
      for (const key of ["emails", "phones", "ips", "secrets"]) $("redact" + key[0].toUpperCase() + key.slice(1)).checked = template.redaction[key];
      $("redactLiterals").value = "";
      $("redactionOptions").disabled = !template.redaction.enabled;
      $("contextExclusions").value = template.exclusions;
      applyRules();
      updateBudgetSummary();
      $("templateStatus").textContent = "Template loaded. Review exclusions, task fields and redaction settings before building. Custom sensitive phrases are not stored in templates.";
      status.textContent = "Template settings loaded.";
    }, "Loading template locally…");
  });
  $("fitContext").addEventListener("click", () => {
    const included = entries.filter(e => e.include);
    run(signal => worker("context-fit", contextOptions(), signal), r => {
      if (!r.count) {
        status.textContent = "No selected source fits the estimated Markdown budget. Split a large source or increase the budget.";
        return;
      }
      included.slice(r.count).forEach(e => { e.include = false; });
      renderSources();
      status.textContent = `Kept ${r.count} of ${included.length} selected sources (~${fmt(r.estimatedTokens)} Markdown tokens). Review the selection and build context.`;
    }, "Fitting sources locally…");
  });
  $("directoryControl").hidden = !("webkitdirectory" in dir);
  dir.addEventListener("change", () => {
    loadSources(Array.from(dir.files));
    dir.value = "";
  });
  const full = button("Show full source", () => {
    if (previewEntry) {
      $("sourcePreview").textContent = previewEntry.text;
      full.hidden = true;
    }
  });
  full.id = "fullSourcePreview";
  full.hidden = true;
  $("sourcePreviewBlock").append(full);
  renderSources();
  $("contextFormat").addEventListener("change", renderContext);
}
if (kind === "text-splitter") {
  const update = () => {
    const mode = $("splitMode").value;
    $("delimiterField").hidden = mode !== "delimiter";
    $("splitDelimiter").required = mode === "delimiter";
    $("splitNote").textContent = mode === "words" ? "Size and overlap use whitespace-delimited words." : mode === "tokens" ? "Size and overlap use approximate tokens, not a model tokenizer." : "Size and overlap use Unicode characters; breaks are preferred where possible.";
  };
  $("splitMode").addEventListener("change", update);
  update();
  $("chunkSelect").addEventListener("change", renderChunks);
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (kind === "html-to-markdown") run(async (signal) => {
    abortCheck(signal);
    return htmlToMarkdown($("aiText").value, { main: checked("htmlMain"), removeNavigation: checked("htmlNav"), removeFooter: checked("htmlFooter"), removeForms: checked("htmlForms"), links: checked("htmlLinks"), images: checked("htmlImages") });
  }, (text) => {
    if (!text.trim()) {
      status.textContent = "No convertible content found.";
      return;
    }
    displayText(text, outputName(sourceName, "md"), "md", ["Only common HTML structure is converted. Linked resources are not loaded."]);
  });
  else if (kind === "pdf-to-markdown") run((signal, progress) => {
    if (selected.length !== 1) throw new Error("Select one PDF.");
    return extractPdf(selected[0], { range: $("pdfRange").value, markers: checked("pdfMarkers"), source: checked("pdfSource"), removeMargins: checked("pdfMargins") }, signal, progress);
  }, (r) => displayText(r.text, outputName(selected[0].name, "md"), "md", r.warnings, `${r.pages} of ${r.totalPages} pages`));
  else if (kind === "document-text-extractor") run(async (signal, progress) => {
    const r = await extractBatch(selected, signal, progress), ext = $("extractFormat").value;
    if (ext === "txt") r.text = r.results.map((s) => `--- ${s.path} ---

${s.text}`).join("\n\n");
    const archive = await worker("documents", { results: r.results, format: ext }, signal);
    return { ...r, ext, archive };
  }, (r) => {
    result = { ...r, name: `extracted-documents.${r.ext}` };
    $("documentSources").replaceChildren(...r.results.map((s) => el("p", `${s.path} \xB7 ${fmt(textMetrics(s.text).bytes)} bytes`)));
    warnings([...r.warnings, ...r.results.flatMap((s) => s.warnings.map((w) => `${s.path}: ${w}`))]);
    updateOutput(r.text, result.name, `${r.results.length} extracted files`);
    results.hidden = false;
    $("aiZip").hidden = false;
    $("aiManifest").hidden = true;
    status.textContent = "Extracted text ready.";
    offer(["/ai-tools/token-counter/", "/ai-tools/text-splitter/", "/ai-tools/context-builder/"]);
  });
  else if (kind === "token-counter") run((signal) => worker("metrics", { text: $("aiText").value }, signal), showToken);
  else if (kind === "text-splitter") run((signal) => worker("split", { text: $("aiText").value, source: sourceName, format: $("splitFormat").value, settings: { mode: $("splitMode").value, max: $("splitMax").value, overlap: $("splitOverlap").value, delimiter: $("splitDelimiter").value } }, signal), (r) => {
    result = { ...r, ext: $("splitFormat").value };
    $("chunkSelect").replaceChildren(...r.chunks.map((c, i) => {
      const o = el("option", `${c.id} \xB7 ${fmt(c.characters)} chars \xB7 ~${fmt(c.estimatedTokens)} tokens`);
      o.value = i;
      return o;
    }));
    warnings(["Long sections or fenced code blocks may be split at the configured limit."]);
    results.hidden = false;
    $("aiZip").hidden = false;
    $("aiManifest").hidden = false;
    renderChunks();
    status.textContent = `Generated ${r.chunks.length} chunks.`;
  });
  else if (kind === "context-builder") run((signal) => {
    return worker("context", contextOptions(), signal);
  }, (r) => {
    result = r;
    warnings(["Review source contents, paths and instructions before sharing. Secret detection and redaction cannot guarantee that context is safe to disclose.", ...r.manifest.sources.filter(e => e.notes?.some(n => /Possible|Private-key marker|Duplicate extracted text/.test(n))).map(e => `${e.path}: review detected or duplicate source text.`)]);
    results.hidden = false;
    $("aiZip").hidden = false;
    $("aiManifest").hidden = false;
    renderContext();
    status.textContent = "Context ready. No content has been sent to an AI service.";
  });
});
$("aiDownload").addEventListener("click", () => {
  if (kind === "token-counter") {
    if (result) download("token-estimate.json", JSON.stringify({ ...result, contextLimit: Number($("tokenLimit").value), estimator: "character-weighted heuristic" }, null, 2), "application/json");
    return;
  }
  const out = current();
  if (out) download(out.name, out.text, mime(out.ext));
});
$("aiCopy")?.addEventListener("click", async () => {
  const out = current();
  if (out) try {
    await navigator.clipboard.writeText(out.text);
    status.textContent = "Output copied.";
  } catch {
    status.textContent = "Clipboard unavailable. Download instead.";
  }
});
$("aiZip")?.addEventListener("click", () => {
  if (result?.archive) download(kind === "context-builder" ? "ai-context.zip" : kind === "text-splitter" ? "text-chunks.zip" : "extracted-files.zip", result.archive, "application/zip");
});
$("aiManifest")?.addEventListener("click", () => {
  if (result?.manifest) download("manifest.json", JSON.stringify(result.manifest, null, 2), "application/json");
});
