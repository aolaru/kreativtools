const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const inside = (base, target) => target === base || target.startsWith(`${base}${path.sep}`);
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const iconData = `data:image/svg+xml;base64,${fs.readFileSync(path.join(root, 'favicon.svg')).toString('base64')}`;
const iconLink = `<link rel="icon" type="image/svg+xml" href="${iconData}" />`;
const script = (code) => `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`;
const hash = (body) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
const styleFile = path.join(root, 'styles.css');
const style = fs.readFileSync(styleFile, 'utf8').replace(/url\(['"]?([^)'"?#]+)(?:[?#][^)'" ]*)?['"]?\)/g, (_, asset) => {
  const file = path.resolve(path.dirname(styleFile), asset);
  const mime = file.endsWith('.woff2') ? 'font/woff2' : file.endsWith('.ttf') ? 'font/ttf' : 'image/svg+xml';
  return `url('data:${mime};base64,${fs.readFileSync(file).toString('base64')}')`;
});
const icons = read('vendor/fontawesome/css/all.min.css').replace(/@font-face\s*\{[^}]*\}/g, '');
const solid = fs.readFileSync(path.join(root, 'vendor/fontawesome/webfonts/fa-solid-900.woff2')).toString('base64');
const styleTag = `<style>${icons}
@font-face { font-family: 'Font Awesome 6 Free'; font-weight: 900; src: url(data:font/woff2;base64,${solid}) format('woff2'); }
${style}</style>`;

function secure(html) {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, body]) => hash(body));
  const policy = `default-src 'none'; script-src blob: 'wasm-unsafe-eval' ${hashes.join(' ')}; script-src-attr 'none'; style-src 'unsafe-inline'; font-src data: blob:; img-src data: blob:; media-src blob:; connect-src blob: data:; worker-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'`;
  return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" /><meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}

async function bundle(options) {
  const result = await esbuild.build({ ...options, bundle: true, minify: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', logLevel: 'silent' });
  return result.outputFiles[0].text;
}

async function renderTools(entries, title, add) {
  const routeMap = new Map(entries.map(([route, file]) => [route, file]));
  if (routeMap.size !== entries.length || new Set(routeMap.values()).size !== entries.length) {
    throw new Error('Duplicate offline tool route or filename');
  }
  const worker = await bundle({ entryPoints: [path.join(root, 'pdf-worker.mjs')] });
  const previewWorker = await bundle({ entryPoints: [path.join(root, 'vendor/pdfjs/pdf.worker.min.mjs')] });
  const assets = {};
  for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
    assets[directory] = {};
    const folder = path.join(root, 'vendor/pdfjs', directory);
    for (const name of fs.readdirSync(folder).sort()) {
      if (/\.(?:bcmap|pfb|ttf|wasm)$/.test(name)) assets[directory][name] = fs.readFileSync(path.join(folder, name)).toString('base64');
    }
  }
  const bootstrap = script(`globalThis.kreativOfflinePdfWorker=${JSON.stringify(worker)};globalThis.kreativOfflinePdfAssets=${JSON.stringify(assets)};globalThis.kreativOfflinePreviewWorkerUrl=URL.createObjectURL(new Blob([${JSON.stringify(previewWorker)}],{type:'text/javascript'}));globalThis.kreativOfflinePreviewWorkerPort=new Worker(globalThis.kreativOfflinePreviewWorkerUrl);`);
  const processingBootstrap = script(`globalThis.kreativOfflinePdfWorker=${JSON.stringify(worker)};`);
  for (const [route, name, label] of entries) {
    const file = path.join(root, route.slice(1), 'index.html');
    let html = fs.readFileSync(file, 'utf8');
    const scripts = [];
    if (['/pdf/merge/', '/pdf/organize/', '/pdf/to-images/'].includes(route)) scripts.push(bootstrap);
    if (route === '/pdf/compress/') scripts.push(processingBootstrap);
    for (const [, attributes, originalBody] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/application\/ld\+json/.test(attributes)) continue;
      const src = attributes.match(/src="([^"]+)"/)?.[1];
      if (src?.startsWith('https:') || /github-pages-prefix|offline-download-count|cloudflare-analytics|saved-tools|tool-session|tool-finder/.test(src)) continue;
      if (src) {
        const source = path.resolve(path.dirname(file), src);
        if (!inside(root, source)) throw new Error(`Script outside checkout: ${src}`);
        scripts.push(script(/type="module"/.test(attributes) ? await bundle({ entryPoints: [source] }) : fs.readFileSync(source, 'utf8')));
      } else if (originalBody.trim()) {
        let body = originalBody;
        if (route === '/pdf/image-to-pdf/' && body.includes('const preparePdf = () =>')) {
          const loaded = 'prepareButton.disabled = false;\n        downloadButton.disabled = false;';
          const ready = "drawPreview(sourceImage);\n      setStatus('PDF is ready. Download when ready.');";
          if (!body.includes(loaded) || !body.includes(ready)) throw new Error('Image-to-PDF export handling changed; update the offline adapter.');
          body = body.replace(loaded, 'prepareButton.disabled = false;\n        downloadButton.disabled = true;')
            .replace(ready, "drawPreview(sourceImage);\n      downloadButton.disabled = false;\n      setStatus('PDF is ready. Download when ready.');");
        }
        if (/type="module"/.test(attributes)) {
          const wasm = fs.readFileSync(path.join(root, 'vendor/fonteditor/woff2.wasm')).toString('base64');
          body = body.replace("new URL('../../vendor/fonteditor/woff2.wasm', import.meta.url).href", JSON.stringify(`data:application/wasm;base64,${wasm}`));
          body = await bundle({ stdin: { contents: body, resolveDir: path.dirname(file), sourcefile: file, loader: 'js' } });
        }
        scripts.push(script(body));
      }
    }
    html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
      .replace(/<head>[\s\S]*?<\/head>/, () => `<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${label} | ${title}</title>${iconLink}${styleTag}</head>`)
      .replace(/<header class="site-header">[\s\S]*?<\/header>/, `<header class="site-header"><a class="brand" href="index.html" aria-label="Back to ${title}"><span class="brand-mark" aria-hidden="true"></span><span class="brand-copy"><strong>${title}</strong></span></a><button id="themeToggle" type="button" class="ghost" aria-label="Toggle dark mode">Theme</button></header>`)
      .replace(/<nav class="breadcrumbs[\s\S]*?<\/nav>/, '')
      .replace(/<footer class="site-footer">[\s\S]*?<\/footer>/, '')
      .replace(/<p data-online-sample-link>[\s\S]*?<\/p>/g, '')
      .replace(/<p><a href="[^"]*downloads\/kreativ-pdf-offline\.zip"[\s\S]*?<\/p>/g, '')
      .replace(/<p class="status" data-online-pro-link>[\s\S]*?<\/p>/g, '')
      .replace(/<a\b([^>]*href="([^"]+)"[^>]*)>([\s\S]*?)<\/a>/g, (match, attributes, href, body) => {
        if (href === 'index.html' || href.startsWith('#')) return match;
        if (routeMap.has(href)) return `<a href="${routeMap.get(href)}">${body}</a>`;
        return body;
      })
      .replace('</body>', () => `${scripts.join('\n')}\n</body>`);
    add(name, secure(html));
  }
  add('LICENSE.txt', read('LICENSE'));
  add('THIRD_PARTY_NOTICES.txt', read('THIRD_PARTY_NOTICES.md'));
  add('JSZIP-LICENSE.txt', read('vendor/JSZIP-LICENSE'));
  for (const [name, file] of Object.entries({ 'PDF-LIB-LICENSE.txt': 'vendor/PDF-LIB-LICENSE', 'PDFJS-LICENSE.txt': 'vendor/pdfjs/LICENSE', 'JSPDF-LICENSE.txt': 'vendor/JSPDF-LICENSE', 'SPACE-GROTESK-LICENSE.txt': 'vendor/fonts/SPACE-GROTESK-LICENSE', 'FONTAWESOME-LICENSE.txt': 'vendor/fontawesome/LICENSE.txt' })) add(name, read(file));
  for (const name of ['LICENSE_FOXIT', 'LICENSE_LIBERATION']) add(`${name}.txt`, read(`vendor/pdfjs/standard_fonts/${name}`));
  for (const directory of ['cmaps', 'wasm']) {
    for (const name of fs.readdirSync(path.join(root, 'vendor/pdfjs', directory)).filter((name) => name.startsWith('LICENSE'))) {
      add(`${directory}-${name}.txt`, read(`vendor/pdfjs/${directory}/${name}`));
    }
  }
}
module.exports = { renderTools, script, secure, styleTag, iconLink, read, inside };
