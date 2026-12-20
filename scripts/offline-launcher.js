const { groups, version } = require('./offline-catalog');
const { read, script, secure, styleTag, iconLink } = require('./offline-renderer');

const descriptions = {
  'pdf-merge': 'Combine files and page ranges',
  'pdf-compress': 'Shrink files and remove metadata',
  'pdf-split': 'Extract pages or custom ranges',
  'pdf-organize': 'Reorder, rotate or duplicate pages',
  'pdf-images': 'Export pages to JPG or PNG',
  'image-crop': 'Frame an image to fit',
  'image-compress': 'Reduce size and adjust quality',
  'image-resize': 'Batch up to 30 images in a ZIP',
  'image-webp': 'Convert JPG or PNG for the web',
  'image-pdf': 'Make a single-page PDF',
  'audio-wav': 'Change sample rate or mix to mono',
  'audio-mp3': 'Choose a bitrate for sharing',
  'audio-trim': 'Extract a section as WAV',
  'audio-volume': 'Adjust loudness and export WAV',
  'video-webm': 'Convert to silent WebM',
  'video-thumbnail': 'Save a frame as JPG or PNG',
  'video-trim': 'Cut a silent WebM clip',
  'font-convert': 'Turn TTF or OTF into WOFF or WOFF2',
  'font-preview': 'Try a typeface with your own text',
  'font-css': 'Generate @font-face rules',
  'json-validator': 'Check syntax, format or minify',
  'xml-csv': 'Extract repeated records',
  'json-csv': 'Turn an array into a spreadsheet',
  'csv-json': 'Convert rows to structured data',
};

function setupLauncher() {
  const input = document.querySelector('#find');
  const count = document.querySelector('#count');
  const filters = [...document.querySelectorAll('[data-filter]')];
  const cards = [...document.querySelectorAll('.entry')];
  const key = 'kt-offline-v1-favorites';
  let saved = new Set();
  try { saved = new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { /* Optional. */ }
  let filter = 'All';
  function update() {
    const words = input.value.toLowerCase().trim().split(/\s+/);
    let shown = 0;
    for (const card of cards) {
      const group = card.closest('section').dataset.group;
      const link = card.querySelector('a');
      const text = (group + ' ' + link.textContent + ' ' + link.getAttribute('href')).toLowerCase();
      const pinned = saved.has(link.getAttribute('href'));
      card.querySelector('button').setAttribute('aria-pressed', String(pinned));
      card.hidden = !(filter === 'All' || filter === group || (filter === 'Favorites' && pinned)) ||
        !words.every(word => text.includes(word));
      if (!card.hidden) shown++;
    }
    for (const section of document.querySelectorAll('[data-group]')) {
      section.hidden = !section.querySelector('.entry:not([hidden])');
    }
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    count.textContent = shown ? shown + (shown === 1 ? ' tool' : ' tools') :
      filter === 'Favorites' && !saved.size ? 'Star a tool to see it here.' : 'No matches. Try another format or category.';
  }
  for (const card of cards) {
    const id = card.querySelector('a').getAttribute('href');
    card.querySelector('button').onclick = () => {
      if (saved.has(id)) saved.delete(id); else saved.add(id);
      try { localStorage.setItem(key, JSON.stringify([...saved])); }
      catch { document.querySelector('#temporary').hidden = false; }
      update();
      if (card.hidden) document.querySelector('[aria-pressed="true"][data-filter]').focus();
    };
  }
  for (const button of filters) button.onclick = () => { filter = button.dataset.filter; update(); };
  input.oninput = update;
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.select();
      input.focus();
    }
    if (event.target === input && event.key === 'Enter' && !event.isComposing) {
      document.querySelector('.entry:not([hidden]) a')?.click();
    }
  });
  update();
}

function launcher() {
  const categories = ['All', 'Favorites', ...groups.map(([group]) => group)];
  const sections = groups.map(([group, tools]) => `<section data-group="${group}"><h2>${group}</h2><div class="shelf">
    ${tools.map(([, file, label]) => {
      const description = descriptions[file.slice(0, -5)];
      if (!description) throw new Error('Missing description: ' + file);
      return `<div class="entry"><a class="tool-card" href="${file}"><strong>${label}</strong>
        <span>${description}</span></a><button aria-label="Favorite ${label}" title="Favorite ${label}" aria-pressed="false">&#9733;</button></div>`;
    }).join('')}
  </div></section>`).join('');
  return secure(`<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Kreativ Tools Offline PRO</title>${iconLink}${styleTag}
<style>
  body { margin: 0; background: radial-gradient(ellipse at 10% 0, var(--wash), transparent 650px),var(--bg); }
  main { width: min(1120px,92%); margin: auto; padding: 26px 0 42px; }
  header, nav, .intro { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  header { padding-bottom:18px; border-bottom:1px solid var(--outline); }
  header strong { font-size:1.15rem; letter-spacing:-.04em; }
  header span { color:var(--accent-dark); font-weight:700; font-size:.8rem; }
  #themeToggle { margin-left:auto; }
  .intro { justify-content:space-between; margin:34px 0 16px; }
  h1 { font-size:clamp(2rem,4vw,3rem); margin:0; letter-spacing:-.06em; }
  p { color:var(--muted); margin:5px 0; }
  #find { font:inherit; width:min(440px,100%); background:var(--panel); color:var(--text); border:1px solid var(--outline); padding:16px; border-radius:14px; }
  #find::placeholder { color:var(--muted); }
  button { font:inherit; font-size:.9rem; font-weight:600; padding:9px 14px; border:1px solid var(--outline); border-radius:10px; background:var(--panel); color:var(--text); }
  nav button[aria-pressed=true] { background:#145dc9; border-color:#145dc9; color:white; }
  #count { font-size:.9rem; margin-left:auto; }
  section { --stripe:#367be3; margin-top:26px; }
  [data-group=PDF] { --stripe:#ef5158; } [data-group=Images] { --stripe:#e5378c; }
  [data-group=Audio] { --stripe:#09a885; } [data-group=Fonts] { --stripe:#9272ee; }
  [data-group=Data] { --stripe:#d98515; }
  h2 { font-size:1.16rem; letter-spacing:-.03em; margin:0 0 10px; }
  h2::before { content:''; display:inline-block; background:var(--stripe); width:5px; height:15px; border-radius:3px; margin-right:9px; }
  .shelf { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(207px,100%),1fr)); gap:12px; }
  .entry { position:relative; }
  .entry .tool-card { display:block; height:100%; padding:16px; }
  .entry .tool-card::after { content:none; }
  .entry .tool-card:hover { border-color:var(--stripe); }
  .entry strong { display:block; padding-right:25px; }
  .entry span { display:block; color:var(--muted); font-size:.88rem; margin-top:6px; }
  .entry button { position:absolute; top:7px; right:5px; border:none; background:none; color:var(--muted); font-size:1.15rem; padding:8px; }
  .entry button[aria-pressed=true] { color:#9e5700; background:#fff0cd; }
  details { margin-top:30px; border-top:1px solid var(--outline); padding-top:18px; }
  summary { cursor:pointer; font-weight:700; }
  [hidden] { display:none !important; }
</style></head>
<body><main>
<header><span class="brand-mark" aria-hidden="true"></span><strong>Kreativ Tools</strong><span>OFFLINE PRO &nbsp; v${version}</span><button id="themeToggle">Theme</button></header>
<div class="intro"><div><h1>Your offline toolkit</h1><p>No uploads, no account, no internet needed.</p></div>
<input type="search" autocomplete="off" id="find" aria-label="Search tools" placeholder="Search tools, formats or tasks" /></div>
<nav aria-label="Filter by category">${categories.map(name => `<button data-filter="${name}">${name}</button>`).join('')}<p role="status" id="count"></p></nav>
<p id="temporary" hidden>Browser storage is disabled. Favorites will only last on this page.</p>
${sections}
<details><summary>Getting started &amp; support</summary>
<p>Keep the extracted folder together. Open a tool, choose a file, then download the result. Select the toolkit name to return here. Press Ctrl or Command + K to search.</p>
<p>Stars save tool names in this browser when local storage is available. Video trim and conversion export silent WebM. PDF cleanup is not redaction. Always keep your original files.</p>
<p>See README.txt for limits. For help, email info@kreativtools.com with the version and browser, not your files.</p></details>
</main>${script(read('theme.js'))}${script('(' + setupLauncher.toString() + ')();')}</body></html>`);
}

function instructions() {
  return `Kreativ Tools Offline PRO v${version}

1. Extract the entire ZIP into a folder on your computer.
2. Open index.html in a current desktop browser. No installer, server,
   activation or internet connection is needed. Keep this folder together.
3. Search by format or task. Press Ctrl+K or Command+K to focus search.
   Use the stars to mark favorites. Use the toolkit name to return home.
4. Save outputs with the download buttons. Always keep the originals.

${groups.map(([name, tools]) => name + ': ' + tools.map(([, , label]) => label).join(', ')).join('\n')}

Privacy and compatibility
No website analytics or file uploads. Theme and favorites use browser
storage when available. Moving the folder or clearing browser data may
reset preferences. Allow local JavaScript and downloads. If a local file
viewer shows a blank screen, extract the archive and open it in a browser.
Use a Chromium desktop browser for video. Codec support varies. Video
Trim and Video to WEBM do not retain audio. File sizes depend on memory.
PDF input: 100 MB per file. Merge: 100 files / 200 MB total. Organizer:
200 pages. PDF to images: 50 pages per batch, 100 MB output. Removing
metadata is not redaction. Rewriting may invalidate PDF signatures.
Check your font license before converting or distributing webfonts.

For updates, extract new versions into a new folder. There is no automatic
update check. Keep the ZIP and your receipt. For help email
info@kreativtools.com with your version, browser, OS and steps to reproduce.
Do not attach private files.

Open source
See LICENSE.txt, THIRD_PARTY_NOTICES.txt and accompanying license files.
Source: https://github.com/aolaru/kreativtools
LameJS: LGPL-3.0, https://github.com/zhuker/lamejs
`;
}
module.exports = { launcher, instructions };
