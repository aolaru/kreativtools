import { generateDataset, generateFiles, checksum, VERSION } from "./engine.mjs";

const encode = value => new TextEncoder().encode(value);
const json = value => JSON.stringify(value, null, 2) + "\n";
const whole = (value, min, max, label) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(`${label} must be an integer from ${min} to ${max}.`);
  return number;
};

// This explicitly defines the fixture contract; results are not predictions of
// any real application's validation, HTTP status, or response.
export function packageSettings(input) {
  const minName = whole(input.minName, 1, 100, "Minimum name length");
  const maxName = whole(input.maxName, minName, 100, "Maximum name length");
  const minAge = whole(input.minAge, 0, 999, "Minimum age");
  const maxAge = whole(input.maxAge, minAge, 999, "Maximum age");
  const count = whole(input.count, 1, 1000, "Record count");
  const seed = String(input.seed ?? "").trim();
  if (!seed || seed.length > 100) throw new Error("Provide a seed of 1–100 characters.");
  const formats = Array.isArray(input.formats) ? [...new Set(input.formats)] : [];
  if (!formats.length || formats.some(v => !["txt", "json", "png", "pdf"].includes(v))) throw new Error("Choose at least one supported file format.");
  return { minName, maxName, minAge, maxAge, count, seed, formats, includeInvalid: !!input.includeInvalid };
}

export function registrationCases(settings) {
  const { minName, maxName, minAge, maxAge, includeInvalid } = settings;
  const baseline = { name: "A".repeat(minName), age: minAge, email: "person@example.invalid" };
  const make = (id, description, expected, record) => ({ id, description, expected, record });
  const result = [
    make("valid-minimum", "Name and age at minimum.", "valid", { ...baseline }),
    make("valid-maximum", "Name and age at maximum.", "valid", { ...baseline, name: "A".repeat(maxName), age: maxAge }),
    make("valid-typical", "Valid values within the chosen limits.", "valid", { ...baseline, age: Math.floor((minAge + maxAge) / 2) })
  ];
  if (includeInvalid) {
    const { name, ...missingName } = baseline;
    result.push(
      make("missing-name", "Required name is missing.", "invalid", missingName),
      make("null-name", "Required name is null.", "invalid", { ...baseline, name: null }),
      make("short-name", "Name is one character below the minimum.", "invalid", { ...baseline, name: "A".repeat(minName - 1) }),
      make("long-name", "Name is one character above the maximum.", "invalid", { ...baseline, name: "A".repeat(maxName + 1) }),
      make("age-below", "Age is one below the minimum.", "invalid", { ...baseline, age: minAge - 1 }),
      make("age-above", "Age is one above the maximum.", "invalid", { ...baseline, age: maxAge + 1 }),
      make("age-wrong-type", "Age is a string instead of an integer.", "invalid", { ...baseline, age: String(minAge) }),
      make("email-invalid", "Email does not match the package's basic syntax rule.", "invalid", { ...baseline, email: "not-an-email" })
    );
  }
  return result;
}

export async function buildPackage(input, adapters) {
  const settings = packageSettings(input);
  const fields = [
    { name: "name", type: "string", min: settings.minName, max: settings.maxName, nullRate: 0 },
    { name: "age", type: "integer", min: settings.minAge, max: settings.maxAge, nullRate: 0 },
    { name: "email", type: "email", nullRate: 0 }
  ];
  const schema = {
    title: "Synthetic registration record",
    description: "These rules define the package's expected classifications; adapt them to your application.",
    type: "object",
    required: ["name", "age", "email"],
    properties: {
      name: { type: "string", minLength: settings.minName, maxLength: settings.maxName, lengthUnit: "Unicode code points" },
      age: { type: "integer", minimum: settings.minAge, maximum: settings.maxAge },
      email: { type: "string", pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", description: "Basic syntax only; not a deliverability check." }
    }
  };
  const cases = registrationCases(settings);
  const files = [];
  const add = (path, data, description) => files.push({ name: path, bytes: typeof data === "string" ? encode(data) : data, description });
  add("schema.json", json(schema), "Validation assumptions for the generated records.");
  for (const format of ["json", "csv"]) {
    const dataset = generateDataset({ fields, count: settings.count, seed: settings.seed, format });
    add(`data/registrations.${format}`, dataset.bytes, `${settings.count} synthetic registration records.`);
  }
  for (const scenario of cases) add(`cases/${scenario.id}.json`, json(scenario.record), scenario.description);
  add("cases/index.json", json(cases.map(({ record, ...item }) => ({ ...item, path: `cases/${item.id}.json` }))), "Case descriptions and expected classifications under schema.json.");
  for (const format of settings.formats) {
    const options = { format, seed: settings.seed, name: "sample", count: 1, size: 1024, pattern: "unicode", identical: false };
    const generated = await generateFiles(options, adapters);
    add(`files/${generated.files[0].name}`, generated.files[0].bytes, `Small generated ${format.toUpperCase()} upload fixture.`);
  }
  add("README.txt", `Kreativ Test Lab — QA Package\n\nAll records are synthetic. Email addresses use example.invalid.\n\nStart with schema.json for the explicit assumptions. data/ contains valid synthetic records. cases/index.json lists each JSON case, the expected classification under these assumptions, and the fixture path. files/ contains small valid upload samples.\n\nExpected classifications are based only on the supplied rules; they do not predict your application's validation rules, HTTP response or test outcome. Compare them with your actual specification before use. The email check is basic syntax, not full RFC validation.\n\nRecord count: ${settings.count}\nSeed: ${settings.seed}\nGenerator: ${VERSION}\n\nmanifest.json lists the bytes and SHA-256 checksum of each package file except the manifest itself.\n`, "Instructions and scope.");
  const manifest = { version: 1, generatorVersion: VERSION, settings, files: [] };
  for (const f of files) manifest.files.push({ path: f.name, bytes: f.bytes.length, sha256: await checksum(f.bytes), description: f.description });
  add("manifest.json", json(manifest), "Package index and checksums; excludes itself.");
  if (!adapters?.zip) throw new Error("ZIP generation unavailable.");
  const archive = await adapters.zip(files);
  return { archive, manifest, cases: cases.map(({ record, ...item }) => item), count: settings.count };
}
