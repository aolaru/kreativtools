const fs = require('node:fs');
const path = require('node:path');
const JSZip = require('jszip');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist/offline');
const { renderTools, secure, styleTag, iconLink } = require('./offline-renderer');
const { free } = require('./offline-catalog');

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const zip = new JSZip();
  const add = (name, content) => {
    fs.writeFileSync(path.join(output, name), content);
    // Fixed archive dates make repeat builds byte-for-byte reproducible.
    zip.file(name, content, { date: new Date('2026-10-26T00:00:00Z') });
  };
  await renderTools(free, 'Kreativ Tools Offline', add);
  add('index.html', secure(`<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Kreativ Tools Offline</title>${iconLink}${styleTag}</head><body><main class="container"><section class="hero"><span class="brand-mark" aria-hidden="true" style="margin:0 auto 12px"></span><h1>Kreativ Tools Offline</h1><p>Open a tool below. No internet, account, installation, or server is needed. Your files stay on this device.</p></section><div class="tools-grid">${free.map(([, name, label]) => `<a class="tool-card" href="${name}"><h2>${label}</h2><p>Open tool</p></a>`).join('')}</div><p>Use a current desktop browser. Extract the complete ZIP before opening index.html. Mobile file viewers may not run local HTML; use the website on those devices instead.</p><p>Metadata cleanup is not redaction. Rewriting signed PDFs may invalidate their digital signatures. Keep your originals.</p></main></body></html>`));
  add('README.txt', 'Kreativ Tools Offline\n\nExtract this ZIP and open index.html in a current desktop browser. No server or internet is required. Includes PDF Merge, Compress, Split, Page Organizer, PDF to Images, Image Compress, and Image Resize.\n\nPDF input limit: 100 MB per file. Merge: 100 files / 200 MB combined. Organizer: 200 source/output pages. Images: 50 pages per batch, 100 MB of image output. Complex documents can still exceed device memory.\n\nMetadata cleanup is not redaction. Digital signatures may be invalidated. Keep your originals. No analytics are included.\n\nSource: https://github.com/aolaru/kreativtools\nBuild: npm ci && npm run vendor:build && npm run sync:site && npm run build:offline\n');
  fs.mkdirSync(path.join(root, 'downloads'), { recursive: true });
  const archive = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  fs.writeFileSync(path.join(root, 'downloads/kreativ-pdf-offline.zip'), archive);
  console.log(`Built ${free.length} offline tools: downloads/kreativ-pdf-offline.zip (${(archive.length / 1024 / 1024).toFixed(1)} MB)`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
