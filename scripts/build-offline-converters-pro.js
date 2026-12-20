const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { entries, version } = require('./offline-catalog');
const { renderTools, read, inside } = require('./offline-renderer');
const { launcher, instructions } = require('./offline-launcher');
const JSZip = require('jszip');

const root = path.resolve(__dirname, '..');
const destination = process.argv[2];
if (!destination || !path.isAbsolute(destination)) throw new Error('Provide an absolute output ZIP path outside the website checkout.');
const parent = fs.realpathSync(path.dirname(destination));
const repository = fs.realpathSync(root);
if (inside(repository, parent) || fs.existsSync(destination)) throw new Error('Output must be outside the website checkout and must not already exist.');

async function main() {
  const zip = new JSZip();
  const add = (name, content) => zip.file(name, content, { date: new Date('2026-01-01T00:00:00Z') });
  await renderTools(entries, 'Kreativ Tools Offline PRO', add);
  add('index.html', launcher());
  add('README.txt', instructions());
  for (const [name, source] of Object.entries({
    'PAPAPARSE-LICENSE.txt': 'vendor/PAPAPARSE-LICENSE', 'FONTEDITOR-LICENSE.txt': 'vendor/fonteditor/LICENSE',
    'PAKO-LICENSE.txt': 'vendor/fonteditor/PAKO-LICENSE', 'XMLDOM-LICENSE.txt': 'vendor/fonteditor/XMLDOM-LICENSE',
    'LGPL-3.0.txt': 'vendor/LGPL-3.0.txt', 'GPL-3.0.txt': 'vendor/GPL-3.0.txt',
  })) add(name, read(source));
  const archive = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  fs.writeFileSync(path.join(parent, path.basename(destination)), archive, { flag: 'wx', mode: 0o600 });
  const sha256 = createHash('sha256').update(archive).digest('hex');
  console.log(`Kreativ Tools Offline PRO v${version} | SHA-256: ${sha256}`);
  console.log(`Built ${entries.length} tools: ${destination} (${(archive.length / 1024 / 1024).toFixed(1)} MB)`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
