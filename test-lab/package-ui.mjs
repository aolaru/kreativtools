const $ = id => document.getElementById(id);
const form = $("packageForm"), results = $("pkgResults"), status = $("pkgStatus");
let active = null, result = null;
const stop = () => {
  active?.terminate();
  active = null;
  $("pkgGenerate").disabled = false;
  $("pkgCancel").disabled = true;
};
const clear = () => {
  stop();
  result = null;
  results.hidden = true;
  $("pkgCases").replaceChildren();
  $("pkgFiles").replaceChildren();
};
const download = (name, data, type) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
form.addEventListener("input", () => {
  clear();
  status.textContent = "Settings changed. Build the package again.";
});
$("pkgCancel").addEventListener("click", () => {
  clear();
  status.textContent = "Cancelled. No package was saved.";
});
form.addEventListener("submit", event => {
  event.preventDefault();
  clear();
  const options = {
    minName: $("pkgMinName").value, maxName: $("pkgMaxName").value,
    minAge: $("pkgMinAge").value, maxAge: $("pkgMaxAge").value,
    count: $("pkgCount").value, seed: $("pkgSeed").value,
    includeInvalid: $("pkgInvalid").checked,
    formats: Array.from(form.querySelectorAll('input[name="pkgFormat"]:checked'), n => n.value)
  };
  status.textContent = "Building package locally…";
  $("pkgGenerate").disabled = true;
  $("pkgCancel").disabled = false;
  try {
    const worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
    active = worker;
    worker.onmessage = ({ data }) => {
      if (worker !== active) return;
      stop();
      if (data.error) { status.textContent = data.error; return; }
      result = data.result;
      $("pkgSummary").textContent = `${result.count} synthetic records · ${result.cases.length} test cases · ${result.manifest.files.length + 1} package files`;
      for (const item of result.cases) {
        const row = document.createElement("article");
        row.className = "qa-case";
        const title = document.createElement("strong");
        title.textContent = item.id;
        const expected = document.createElement("span");
        expected.className = "qa-case-status";
        expected.textContent = `Expected ${item.expected}`;
        const desc = document.createElement("p");
        desc.textContent = item.description;
        row.append(title, expected, desc);
        $("pkgCases").append(row);
      }
      for (const item of result.manifest.files) {
        const row = document.createElement("li");
        row.textContent = `${item.path} · ${item.bytes.toLocaleString("en-US")} bytes`;
        $("pkgFiles").append(row);
      }
      results.hidden = false;
      status.textContent = "Package ready. Review the assumptions before using it.";
    };
    worker.onerror = () => {
      if (worker !== active) return;
      stop();
      status.textContent = "Could not build the package. Please try a supported modern browser.";
    };
    worker.postMessage({ kind: "package", options });
  } catch (error) {
    stop();
    status.textContent = error.message || "Could not start the package builder.";
  }
});
$("pkgDownload").addEventListener("click", () => {
  if (result) download("kreativ-qa-package.zip", result.archive, "application/zip");
});
$("pkgManifest").addEventListener("click", () => {
  if (result) download("manifest.json", JSON.stringify(result.manifest, null, 2) + "\n", "application/json");
});
