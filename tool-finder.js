(() => {
  const keywords = {
    '/pdf/merge/': 'combine join append remove metadata clean properties',
    '/pdf/compress/': 'reduce shrink smaller size optimize remove metadata clean properties',
    '/pdf/fill-sign/': 'sign signature form checkbox text date',
    '/pdf/organize/': 'reorder rotate sort duplicate delete remove pages',
    '/pdf/split/': 'separate extract pages',
    '/pdf/to-images/': 'extract export jpg jpeg png pictures',
    '/pdf/to-docx/': 'word extract text',
    '/pdf/image-to-pdf/': 'jpg jpeg png webp picture photo convert',
    '/image/resize/': 'batch scale jpg jpeg png webp avif dimensions',
    '/image/crop/': 'cut trim photo jpg jpeg png',
    '/image/compress/': 'reduce shrink smaller size optimize jpg jpeg png webp avif',
    '/image/to-webp/': 'jpg jpeg png convert',
    '/fonts/webfont-convert/': 'woff2 woff otf ttf website convert',
    '/audio/to-mp3/': 'wav m4a flac aac convert',
    '/audio/to-wav/': 'mp3 m4a flac aac convert',
    '/audio/volume/': 'boost louder quieter gain',
    '/audio/trim/': 'cut clip',
    '/video/trim/': 'cut clip silent webm mp4',
    '/video/convert-webm/': 'mp4 silent',
    '/video/thumbnail/': 'frame screenshot jpg png',
    '/file/json-validator/': 'validate check format syntax minify pretty print',
    '/file/xml-validator/': 'validate check format syntax pretty print',
    '/file/base64/': 'base 64 encode decode text',
    '/file/json-to-csv/': 'convert spreadsheet excel',
    '/file/xml-to-csv/': 'convert spreadsheet excel',
    '/file/csv-to-json/': 'convert spreadsheet excel',
    '/ai-tools/': 'ai context document preparation private local',
    '/ai-tools/html-to-markdown/': 'convert html markdown text article',
    '/ai-tools/pdf-to-markdown/': 'extract pdf text markdown document',
    '/ai-tools/document-text-extractor/': 'extract combine documents plaintext text pdf docx word html files',
    '/ai-tools/token-counter/': 'estimate ai tokens context word character byte count',
    '/ai-tools/text-splitter/': 'split chunks fragment divide large text overlap markdown tokens',
    '/ai-tools/context-builder/': 'assemble project source code files context prompt ai assistant docx redaction anonymize privacy budget template codex chatgpt claude',
    '/test-lab/': 'software developer QA testing tools fixtures',
    '/test-lab/qa-package/': 'qa testing package test suite synthetic data registration boundary invalid edge cases upload fixture manifest',
    '/test-lab/file-generator/': 'generate synthetic dummy sample test files binary blank empty size fixture checksum',
    '/test-lab/test-data-generator/': 'generate synthetic mock data dataset schema records json csv xml jsonl test fixture',
    '/test-lab/file-inspector/': 'inspect identify file format mime type magic bytes checksum sha256 metadata hex',
    '/resources/sample-files/': 'qa samples files testing test download fixture pdf image data csv json xml video audio zip spreadsheet excel',
  };
  const cards = new Map(Array.from(document.querySelectorAll('.category-grid .tool-card'), card => [card.href, card]));
  const links = [...document.querySelectorAll('.tools-menu li a, .tools-menu-resources a')];
  const tools = links.map(link => {
    const path = new URL(link.href).pathname.replace(/^\/[^/]+(?=\/(?:pdf|video|image|audio|fonts|file|resources|test-lab|ai-tools)\/)/, '');
    const name = link.textContent.trim();
    const card = cards.get(link.href);
    const description = card?.querySelector('p')?.textContent || '';
    return { path, name, href: link.href, card, text: [name, path, keywords[path], description].join(' ').toLowerCase() };
  });

  function matches(tool, query) {
    const words = query.toLowerCase().match(/[a-z0-9]+/g) || [];
    const terms = words.filter(word => !['a', 'an', 'the', 'to', 'my', 'make', 'from', 'into', 'for', 'in'].includes(word));
    if (!terms.length) return !query.trim();
    const phrase = words.join(' ');
    const conversion = phrase.match(/\b(json|csv|xml|pdf|jpg|jpeg|png|webp|wav|mp3) (?:to|into) (json|csv|pdf|webp|wav|mp3)\b/);
    if (conversion) {
      const source = conversion[1];
      const dest = conversion[2];
      if (['jpg','jpeg','png','webp'].includes(source) && dest === 'pdf') return tool.path === '/pdf/image-to-pdf/';
      if (['jpg','jpeg','png'].includes(source) && dest === 'webp') return tool.path === '/image/to-webp/';
      if (['mp3','wav'].includes(source) && ['mp3','wav'].includes(dest)) return tool.path === '/audio/to-' + dest + '/';
      if (['json','csv','xml'].includes(source) && ['json','csv'].includes(dest)) return tool.path === '/file/' + source + '-to-' + dest + '/';
    }
    if (tool.path === '/resources/sample-files/' && !terms.some(t => /^(qa|test|sample|fixture|download)/.test(t))) return false;
    return terms.every(t => tool.text.includes(t) || (t.endsWith('s') && t.length > 3 && tool.text.includes(t.slice(0, -1))));
  }

  window.kreativFinder = { tools, matches };
  const trigger = document.getElementById('quickSearch');
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  document.querySelectorAll('[data-search-key]').forEach(key => { key.textContent = shortcut; });
  function showFinder() {
    const inline = document.querySelector('#homeSearch, #toolDirectorySearch');
    if (inline) {
      inline.focus();
      inline.select();
      inline.scrollIntoView({ block: 'center' });
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'quick-finder';
    dialog.setAttribute('aria-label', 'Find a tool');
    dialog.innerHTML = `<div class="finder-field">
      <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
      <input type="search" aria-label="Search tools" placeholder="Search tools or file types" autocomplete="off" autofocus />
      <button class="icon-toggle" type="button" aria-label="Close search"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
    </div><div class="quick-results" aria-live="polite"></div>`;
    const field = dialog.querySelector('input');
    const list = dialog.querySelector('.quick-results');
    const update = () => {
      list.replaceChildren();
      for (const tool of tools.filter(item => matches(item, field.value))) {
        const link = document.createElement('a');
        link.href = tool.href;
        link.textContent = tool.name;
        list.append(link);
      }
      if (!list.childElementCount) list.textContent = 'No match. Try another task or format.';
      list.scrollTop = 0;
    };
    field.addEventListener('input', update);
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target === field && !event.isComposing) {
        list.firstElementChild?.click();
      }
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const active = list.querySelector('a:focus');
      if (event.key === 'ArrowDown') (active ? active.nextElementSibling || field : list.firstElementChild)?.focus();
      else (active ? active.previousElementSibling || field : list.lastElementChild)?.focus();
    });
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    update();
    dialog.showModal();
  }
  if (trigger) {
    trigger.hidden = false;
    trigger.title = 'Find a tool (' + shortcut + ')';
    if (document.querySelector('#homeSearch, #toolDirectorySearch')) trigger.removeAttribute('aria-haspopup');
    trigger.addEventListener('click', showFinder);
    document.addEventListener('keydown', event => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        showFinder();
      }
    });
  }
  const search = document.getElementById('homeSearch');
  if (!search) return;
  const results = document.getElementById('homeMatches');
  search.closest('.home-finder').hidden = false;
  search.addEventListener('input', () => {
    results.replaceChildren();
    if (!search.value.trim()) return;
    for (const tool of tools.filter(item => matches(item, search.value))) {
      const link = document.createElement('a');
      link.href = tool.href;
      link.textContent = tool.name;
      results.append(link);
    }
    if (!results.childElementCount) results.textContent = 'No match. Try a file type or browse all tools.';
  });
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && results.childElementCount === 1) results.firstElementChild.click();
  });
})();
