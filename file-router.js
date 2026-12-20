(() => {
  const panel = document.getElementById('fileRouter');
  const picker = document.getElementById('homeFiles');
  const target = document.getElementById('fileTarget');
  const summary = document.getElementById('fileSummary');
  const actions = document.getElementById('fileSuggestions');
  const clear = document.getElementById('forgetFiles');
  const initial = summary.textContent;
  const { tools } = window.kreativFinder;
  const extensions = {
    pdf: ['pdf'], image: ['jpg','jpeg','png','webp','avif','bmp','tif','tiff','gif'],
    audio: ['mp3','wav','ogg','m4a','aac','flac','opus'],
    video: ['mp4','m4v','mov','webm','ogv','mkv'],
    font: ['ttf','otf'], webfont: ['woff','woff2'],
    json: ['json'], xml: ['xml'], csv: ['csv'],
  };
  const routes = {
    pdf: ['/pdf/compress/', '/pdf/merge/', '/pdf/organize/', '/pdf/split/', '/pdf/fill-sign/', '/pdf/to-images/', '/pdf/to-docx/'],
    image: ['/image/compress/', '/image/resize/', '/image/crop/', '/image/to-webp/', '/pdf/image-to-pdf/'],
    audio: ['/audio/to-mp3/', '/audio/to-wav/', '/audio/trim/', '/audio/volume/'],
    video: ['/video/thumbnail/', '/video/trim/', '/video/convert-webm/'],
    font: ['/fonts/webfont-convert/', '/fonts/preview/', '/fonts/css-generator/'],
    webfont: ['/fonts/preview/', '/fonts/css-generator/'],
    json: ['/file/json-validator/', '/file/json-to-csv/'],
    xml: ['/file/xml-validator/', '/file/xml-to-csv/'],
    csv: ['/file/csv-to-json/'],
  };

  function fileType(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    const kind = Object.keys(extensions).find(key => extensions[key].includes(ext));
    if (kind) return kind;
    return { 'application/pdf':'pdf', 'application/json':'json', 'text/xml':'xml',
      'application/xml':'xml', 'text/csv':'csv' }[file.type];
  }

  let selected = [];
  let pending = null;
  let timeout;
  function reset(message = initial) {
    clearTimeout(timeout);
    pending = null;
    selected = [];
    picker.value = '';
    actions.replaceChildren();
    summary.textContent = message;
    clear.hidden = true;
  }

  // Keep the files only in memory. The child asks for them once its handlers are ready.
  function openTool(tool) {
    const url = new URL(tool.href);
    if (url.origin !== location.origin) return;
    url.hash = 'open-local';
    const child = window.open(url.href, '_blank');
    if (!child) {
      summary.textContent = 'The new tab was blocked. Allow this site to open tabs and choose a tool again.';
      return;
    }
    pending = { child, path: url.pathname };
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      pending = null;
      summary.textContent = 'The tool did not respond. Choose a tool again or open your file there.';
    }, 30000);
  }
  window.addEventListener('message', event => {
    if (!pending || event.origin !== location.origin || event.source !== pending.child ||
        event.data?.type !== 'kt-ready' || event.data.path !== pending.path) return;
    event.source.postMessage({ type: 'kt-files', files: selected }, location.origin);
    reset('Files sent to the tool in the new tab. Choose more files to start again.');
  });

  function suggest(list) {
    const files = Array.from(list);
    if (!files.length) return;
    reset();
    const kind = fileType(files[0]);
    if (!kind) return reset('Unsupported file. Try a PDF, image, audio, video, font, JSON, XML or CSV file.');
    if (files.some(file => fileType(file) !== kind)) return reset('Choose one file type at a time. You can group PDFs or images.');
    if (files.some(file => !file.size)) return reset('One of these files is empty. Choose a file with content.');
    let paths = routes[kind];
    const mb = 1024 * 1024;
    const size = files.reduce((total, file) => total + file.size, 0);
    if (files.length > 1) {
      if (kind === 'pdf') {
        if (files.length > 100 || size > 200 * mb) return reset('Merge accepts up to 100 PDFs and 200 MB total.');
        paths = ['/pdf/merge/'];
      } else if (kind === 'image') {
        if (files.length > 30 || size > 100 * mb) return reset('Choose up to 30 images and 100 MB total.');
        paths = ['/image/resize/'];
      } else return reset('Choose one file at a time for this format.');
    }
    if (kind === 'pdf' && files.some(file => file.size > 100 * mb)) return reset('Choose PDFs up to 100 MB each.');
    if (['json','csv','xml'].includes(kind)) {
      if (size > 5 * mb) return reset('Choose a data file up to 5 MB.');
      if (size > 2 * mb) paths = paths.filter(path => !path.includes('validator'));
    }
    selected = files;
    const label = files.length === 1 ? files[0].name : files.length + ' files';
    const amount = size < mb ? Math.ceil(size / 1024) + ' KB' : (size / mb).toFixed(1) + ' MB';
    summary.textContent = label + ' (' + amount + '). Choose a tool to open in a new tab.';
    for (const path of paths) {
      const tool = tools.find(item => item.path === path);
      if (!tool) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = tool.name;
      button.addEventListener('click', () => openTool(tool));
      actions.append(button);
    }
    clear.hidden = false;
    if (actions.getBoundingClientRect().bottom > window.innerHeight) {
      panel.scrollIntoView({ block: 'nearest' });
    }
  }

  target.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => suggest(picker.files));
  clear.addEventListener('click', () => { reset(); target.focus(); });
  panel.addEventListener('dragover', event => {
    event.preventDefault();
    panel.classList.add('drag-over');
  });
  panel.addEventListener('dragleave', event => {
    if (!panel.contains(event.relatedTarget)) panel.classList.remove('drag-over');
  });
  panel.addEventListener('drop', event => {
    event.preventDefault();
    panel.classList.remove('drag-over');
    suggest(event.dataTransfer.files);
  });
  window.addEventListener('pagehide', () => reset());
  panel.hidden = false;
})();
