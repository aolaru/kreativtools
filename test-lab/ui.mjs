import { FIELD_TYPES, templateFields, FORMATS } from "./engine.mjs";
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== void 0) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const button = (text, action) => {
  const b = el("button", text);
  b.type = "button";
  b.addEventListener("click", action);
  return b;
};
const size = (n) => `${n.toLocaleString("en-US")} bytes`;
function download(name, data, type = "application/json") {
  const url = URL.createObjectURL(new Blob([data], { type })), a = el("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
const json = (value) => JSON.stringify(value, null, 2);
function seedOf(input) {
  if (!input.value.trim()) input.value = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(16).padStart(8, "0")).join("");
  return input.value.trim();
}
function runner(kind, status, cancel, submit, finish) {
  let worker;
  const stop = () => {
    worker?.terminate();
    worker = null;
    cancel.disabled = true;
    if (submit) submit.disabled = false;
  };
  cancel.addEventListener("click", () => {
    stop();
    status.textContent = "Cancelled. No output was saved.";
  });
  return { stop, run(options) {
    stop();
    status.textContent = "Processing locally\u2026";
    cancel.disabled = false;
    if (submit) submit.disabled = true;
    try {
      const current = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
      worker = current;
      current.onmessage = ({ data }) => {
        if (worker !== current) return;
        stop();
        if (data.error) {
          status.textContent = data.error;
          return;
        }
        try {
          finish(data.result, options);
        } catch (e) {
          status.textContent = e.message;
        }
      };
      current.onerror = () => {
        if (worker !== current) return;
        stop();
        status.textContent = "Processing failed. Check browser support and try again.";
      };
      current.postMessage({ kind, options });
    } catch (e) {
      stop();
      status.textContent = e.message;
    }
  } };
}
if ($("fileForm")) {
  let update = function() {
    const fmt = $("fileFormat").value;
    const sized = ["txt", "bin"].includes(fmt);
    $("fileQuickSizeLabel").hidden = !sized;
    $("fileQuickSize").disabled = !sized;
    $("fileSizeLabel").hidden = !sized;
    $("fileSize").disabled = !sized;
    $("filePatternLabel").hidden = !sized;
    $("filePattern").disabled = !sized;
    for (const opt of $("filePattern").options) opt.disabled = fmt === "bin" && !["random", "repeat"].includes(opt.value);
    if ($("filePattern").selectedOptions[0].disabled) $("filePattern").value = "random";
  };
  let result;
  const status = $("fileStatus"), form = $("fileForm"), results = $("fileResults");
  const invalidate = () => {
    job.stop();
    result = null;
    results.hidden = true;
    window.kreativSession?.clear();
  };
  const job = runner("files", status, $("fileCancel"), $("fileGenerate"), (r) => {
    result = r;
    $("fileList").replaceChildren();
    r.files.forEach((f) => {
      const box = el("article", void 0, "lab-file");
      box.append(el("strong", f.name), el("p", `${size(f.size)} \xB7 ${f.mime}`));
      const hash = el("p");
      hash.append("SHA-256: ", el("code", f.sha256));
      box.append(hash, button("Download " + f.name, () => download(f.name, f.bytes, f.mime)));
      $("fileList").append(box);
    });
    $("fileArchive").hidden = !r.archive;
    results.hidden = false;
    status.textContent = `Generated ${r.files.length} file${r.files.length === 1 ? "" : "s"} \xB7 ${size(r.files.reduce((s, f) => s + f.size, 0))}.`;
    if (r.files.length === 1) {
      const f = r.files[0];
      window.kreativSession?.offer($("fileManifest"), () => new File([f.bytes], f.name, { type: f.mime }), ["/test-lab/file-inspector/"]);
    }
  });
  form.addEventListener("input", () => {
    invalidate();
    status.textContent = "Settings changed. Generate files to update the results.";
    update();
  });
  $("fileQuickSize").addEventListener("change", () => {
    if ($("fileQuickSize").value !== "custom") $("fileSize").value = $("fileQuickSize").value;
  });
  $("fileSize").addEventListener("input", () => {
    const v = $("fileSize").value;
    $("fileQuickSize").value = Array.from($("fileQuickSize").options).some((o) => o.value === v) ? v : "custom";
  });
  $("filePreset").addEventListener("change", () => {
    const p = $("filePreset").value;
    if (p === "custom") return;
    const defaults = { empty: ["txt", 0, 1, "random", false], small: ["txt", 1024, 1, "random", false], large: ["bin", 10 * 1024 * 1024, 1, "random", false], unicode: ["txt", 1024, 1, "unicode", false], duplicates: ["txt", 1024, 3, "random", true], distinct: ["txt", 1024, 3, "random", false], long: ["txt", 1024, 1, "random", false] };
    const [fmt, bytes, count, pattern, identical] = defaults[p];
    $("fileFormat").value = fmt;
    $("fileSize").value = bytes;
    $("fileQuickSize").value = String(bytes);
    $("fileCount").value = count;
    $("filePattern").value = pattern;
    $("fileIdentical").checked = identical;
    $("fileName").value = p === "long" ? "long-test-file-" + "x".repeat(80) : "test-file";
    update();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    invalidate();
    job.run({ format: $("fileFormat").value, name: $("fileName").value, count: $("fileCount").value, size: $("fileSize").value, pattern: $("filePattern").value, identical: $("fileIdentical").checked, seed: seedOf($("fileSeed")) });
  });
  $("fileManifest").addEventListener("click", () => {
    if (result) download("manifest.json", json(result.manifest));
  });
  $("fileArchive").addEventListener("click", () => {
    if (result?.archive) download("test-files.zip", result.archive, "application/zip");
  });
  const requestedFormat = new URLSearchParams(location.search).get("format");
  if (Object.hasOwn(FORMATS, requestedFormat)) $("fileFormat").value = requestedFormat;
  update();
}
if ($("dataForm")) {
  let changed = function() {
    invalidate();
    status.textContent = "Settings changed. Generate a new dataset.";
  }, render = function(focusIndex, focusWhat) {
    const container = $("schemaFields");
    container.replaceChildren();
    fields.forEach((f, i) => {
      const card = el("fieldset", void 0, "lab-field");
      card.append(el("legend", `Field ${i + 1}`));
      const grid = el("div", void 0, "lab-grid");
      function input(key, label, kind = "text", opts = {}) {
        const lab = el("label", label), control = el(kind === "select" ? "select" : "input");
        if (kind === "select") {
          for (const value of opts.values) {
            const option = el("option", value);
            option.value = value;
            control.append(option);
          }
        } else {
          control.type = kind;
          Object.assign(control, opts);
        }
        control.dataset.fieldKey = key;
        control.setAttribute("aria-label", label);
        control.value = f[key] ?? "";
        if (kind === "checkbox") {
          control.checked = !!f[key];
          lab.className = "lab-check";
        }
        control.addEventListener("input", () => {
          f[key] = kind === "checkbox" ? control.checked : control.value;
          changed();
        });
        if (kind === "select") control.addEventListener("change", () => {
          if (key === "type") {
            f.min = "";
            f.max = "";
            render(i, "type");
          }
        });
        lab.append(control);
        grid.append(lab);
        return control;
      }
      input("name", "Field name", "text", { maxLength: 60, required: true });
      input("type", "Type", "select", { values: FIELD_TYPES });
      if (["integer", "decimal", "currency", "percentage", "string", "date", "datetime"].includes(f.type)) {
        const date = ["date", "datetime"].includes(f.type);
        const label = f.type === "string" ? "length" : date ? "date (YYYY-MM-DD)" : "value";
        input("min", "Minimum " + label, "text", { maxLength: 24 });
        input("max", "Maximum " + label, "text", { maxLength: 24 });
      }
      if (f.type === "enum") input("choices", "Choices (comma-separated)", "text", { maxLength: 6500, required: true });
      input("nullRate", "Null probability (%)", "number", { min: 0, max: 100, step: 1, required: true });
      input("unique", "Unique non-null values", "checkbox");
      card.append(grid);
      const actions = el("div", void 0, "json-editor-actions");
      const move = (delta) => {
        [fields[i], fields[i + delta]] = [fields[i + delta], fields[i]];
        changed();
        render(i + delta, "name");
      };
      const up = button("Move up", () => move(-1)), down = button("Move down", () => move(1)), remove = button("Remove field", () => {
        fields.splice(i, 1);
        changed();
        render(Math.min(i, fields.length - 1), "name");
      });
      up.disabled = i === 0;
      down.disabled = i === fields.length - 1;
      remove.disabled = fields.length === 1;
      actions.append(up, down, remove);
      card.append(actions);
      container.append(card);
    });
    $("addField").disabled = fields.length >= 20;
    if (focusIndex !== void 0) container.children[focusIndex]?.querySelector(`[data-field-key="${focusWhat}"]`)?.focus();
  };
  let fields = templateFields("customers"), result, settings;
  const form = $("dataForm"), status = $("dataStatus"), results = $("dataResults");
  const invalidate = () => {
    job.stop();
    result = null;
    results.hidden = true;
    window.kreativSession?.clear();
  };
  const dataMime = { json: FORMATS.json, csv: FORMATS.csv, xml: FORMATS.xml, jsonl: "application/x-ndjson" };
  const job = runner("data", status, $("dataCancel"), $("dataGenerate"), (r, options) => {
    result = r;
    settings = options;
    $("dataPreview").textContent = r.preview;
    $("dataSummary").textContent = `${r.count.toLocaleString()} records \xB7 ${r.fields} fields \xB7 ${size(r.bytes.length)} \xB7 Seed: ${options.seed}`;
    results.hidden = false;
    status.textContent = "Dataset ready. Review the first five records and download.";
    const paths = ["/test-lab/file-inspector/"];
    if (options.format === "json") paths.push("/file/json-validator/");
    if (options.format === "xml") paths.push("/file/xml-validator/");
    window.kreativSession?.offer($("dataDownload"), () => new File([r.bytes], `test-data.${options.format}`, { type: dataMime[options.format] }), paths);
  });
  $("dataTemplate").addEventListener("change", () => {
    fields = templateFields($("dataTemplate").value);
    changed();
    render();
  });
  for (const id of ["dataCount", "dataFormat", "dataSeed"]) $(id).addEventListener("input", changed);
  $("addField").addEventListener("click", () => {
    let i = fields.length + 1;
    while (fields.some((f) => f.name === `field_${i}`)) i++;
    fields.push({ name: `field_${i}`, type: "string", min: "", max: "", choices: "", nullRate: 0, unique: false });
    changed();
    render(fields.length - 1, "name");
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    invalidate();
    job.run({ fields, count: $("dataCount").value, format: $("dataFormat").value, seed: seedOf($("dataSeed")) });
  });
  $("dataDownload").addEventListener("click", () => {
    if (result) download(`test-data.${settings.format}`, result.bytes, dataMime[settings.format]);
  });
  $("dataManifest").addEventListener("click", () => {
    if (result) download("dataset-manifest.json", json({ generatorVersion: result.generatorVersion, ...settings, count: result.count, size: result.bytes.length, sha256: result.sha256 }));
  });
  render();
}
if ($("inspectInput")) {
  let inspect = function(file, publishedSample) {
    sampleRequest?.abort();
    sampleRequest = null;
    expectedSample = publishedSample;
    job.stop();
    result = null;
    results.hidden = true;
    if (!file) {
      status.textContent = "Choose a file to inspect locally.";
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      status.textContent = "Choose a file up to 50 MiB.";
      return;
    }
    job.run(file);
  };
  let result, sampleRequest, expectedSample;
  const status = $("inspectStatus"), input = $("inspectInput"), results = $("inspectResults"), drop = $("inspectDrop");
  const job = runner("inspect", status, $("inspectCancel"), null, (r) => {
    if (expectedSample) r.publishedSample = {id: expectedSample.id, expectedSha256: expectedSample.sha256, checksumMatches: r.sha256 === expectedSample.sha256};
    result = r;
    const facts = $("inspectFacts");
    facts.replaceChildren();
    for (const [key, value] of Object.entries({ "Filename": r.filename, "Size": size(r.size), "Extension": r.extension || "None", "Browser MIME": r.browserMime, "Detected format": r.format, "Detected MIME": r.detectedMime || "Unknown", "Signature": r.signature, "Modified": r.modified || "Not supplied", "SHA-256": r.sha256, ...r.details })) {
      facts.append(el("dt", key), el("dd", String(value)));
    }
    if (r.publishedSample) facts.append(el("dt", "Published sample checksum"), el("dd",r.publishedSample.checksumMatches ? "Matches catalog" : "Does not match catalog"));
    $("inspectWarning").hidden = !r.mismatch;
    $("inspectWarning").textContent = "Possible mismatch between the extension and detected format. This is not a security verdict.";
    $("inspectHex").textContent = r.hex || "(empty)";
    $("inspectTextSection").hidden = !r.textPreview;
    $("inspectText").textContent = r.textPreview;
    results.hidden = false;
    status.textContent = r.publishedSample && !r.publishedSample.checksumMatches ? "Inspection complete. Sample checksum differs from the catalog." : "Inspection complete.";
  });
  input.addEventListener("change", () => inspect(input.files[0]));
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("is-dragging");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-dragging"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("is-dragging");
    input.value = "";
    if (e.dataTransfer.files.length !== 1) {
      inspect(null);
      status.textContent = "Drop one file at a time.";
      return;
    }
    inspect(e.dataTransfer.files[0]);
  });
  $("inspectClear").addEventListener("click", () => {
    input.value = "";
    inspect(null);
  });
  $("inspectDownload").addEventListener("click", () => {
    if (result) download("inspection-report.json", json(result));
  });
  $("inspectCopy").addEventListener("click", async () => {
    if (result) {
      try {
        await navigator.clipboard.writeText(json(result));
        status.textContent = "Report copied.";
      } catch {
        status.textContent = "Clipboard unavailable. Download the report instead.";
      }
    }
  });
  // Published fixtures are downloaded only from the same-origin, catalogued library.
  $("inspectCancel").addEventListener("click",()=>{sampleRequest?.abort();sampleRequest=null;});
  const sampleId = new URLSearchParams(location.search).get("sample");
  if (sampleId && /^[a-z0-9-]{1,80}$/.test(sampleId)) {
    const controller = new AbortController();
    sampleRequest = controller;
    status.textContent = "Loading the selected public sample\u2026";
    $("inspectCancel").disabled=false;
    (async () => {
      try {
        const manifestResponse = await fetch(new URL("../resources/sample-files/manifest.json", import.meta.url), { signal: controller.signal, redirect: "error" });
        if (!manifestResponse.ok) throw new Error("Sample catalog unavailable.");
        const catalog = await manifestResponse.json();
        const sample = catalog.samples.find((s) => s.id === sampleId && s.access === "free");
        if (!sample || !/^\/test-files\/[a-zA-Z0-9_./-]+$/.test(sample.downloadUrl) || sample.downloadUrl.split("/").some((s) => s === "." || s === "..") || !Number.isSafeInteger(sample.sizeBytes) || sample.sizeBytes < 0 || sample.sizeBytes > 50 * 1024 * 1024) throw new Error("Sample not found.");
        const response = await fetch(new URL(".." + sample.downloadUrl, import.meta.url), { signal: controller.signal, redirect: "error" });
        if (!response.ok) throw new Error("Sample unavailable.");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (blob.size !== sample.sizeBytes) throw new Error("Sample size differs from the published catalog.");
        inspect(new File([blob], sample.filename, { type: sample.mimeType, lastModified: 0 }), sample);
      } catch (e) {
        if (!controller.signal.aborted) { sampleRequest=null; $("inspectCancel").disabled=true; status.textContent = e.message + " Choose a local file instead."; }
      }
    })();
  }
}
