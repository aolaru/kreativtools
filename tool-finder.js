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
    '/resources/sample-files/': 'qa samples files testing test download fixture pdf image data csv json xml video audio zip spreadsheet excel',
  };
  const cards = new Map(Array.from(document.querySelectorAll('.category-grid .tool-card'), card => [card.href, card]));
  const links = [...document.querySelectorAll('.tools-menu li a, .tools-menu-resources a')];
  const tools = links.map(link => {
    const path = new URL(link.href).pathname.replace(/^\/[^/]+(?=\/(?:pdf|video|image|audio|fonts|file|resources)\/)/, '');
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
  const search = document.getElementById('homeSearch');
  if (!search) return;
  const results = document.getElementById('homeMatches');
  search.parentElement.hidden = false;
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
