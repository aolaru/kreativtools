(() => {
  let pending = null;
  let panel;
  let observer;

  function cancel() {
    if (pending) clearTimeout(pending.timeout);
    pending = null;
  }

  // Open synchronously from a user click; only the chosen same-origin tab can collect the files.
  function open(href, files, status, onSent) {
    const url = new URL(href);
    if (url.origin !== location.origin || !files.length) return;
    cancel();
    url.hash = 'open-local';
    const child = window.open(url.href, '_blank');
    if (!child) {
      status.textContent = 'The new tab was blocked. Allow this site to open tabs and choose a tool again.';
      return;
    }
    const timeout = setTimeout(() => {
      cancel();
      status.textContent = 'The tool did not respond. Choose a tool again or open your file there.';
    }, 30000);
    pending = { child, files, path: url.pathname, timeout, onSent };
  }

  window.addEventListener('message', event => {
    if (!pending || event.origin !== location.origin || event.source !== pending.child ||
        event.data?.type !== 'kt-ready' || event.data.path !== pending.path) return;
    const { files, onSent } = pending;
    cancel();
    event.source.postMessage({ type: 'kt-files', files }, location.origin);
    onSent();
  });

  function receiveLocalFiles() {
    if (location.hash !== '#open-local' || !window.opener || location.origin === 'null') return;
    const home = window.opener;
    const input = document.querySelector('main input[type="file"]');
    if (!input) return;
    history.replaceState(null, '', location.pathname + location.search);
    const stop = () => {
      window.removeEventListener('message', receive);
      window.opener = null;
    };
    function receive(event) {
      if (event.origin !== location.origin || event.source !== home || event.data?.type !== 'kt-files') return;
      stop();
      const files = event.data.files;
      if (!Array.isArray(files) || !files.length || (!input.multiple && files.length > 1)) return;
      const transfer = new DataTransfer();
      for (const file of files) transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    window.addEventListener('message', receive);
    input.addEventListener('change', stop, { once: true });
    setTimeout(stop, 30000);
    home.postMessage({ type: 'kt-ready', path: location.pathname }, location.origin);
  }

  function clear() {
    cancel();
    observer?.disconnect();
    panel?.remove();
    panel = null;
  }

  function offer(anchor, makeFile, paths) {
    clear();
    const links = [...document.querySelectorAll('.tools-menu li a')];
    const section = document.createElement('section');
    section.className = 'next-tools';
    section.setAttribute('aria-label', 'Continue with another tool');
    const heading = document.createElement('strong');
    heading.textContent = 'Continue with';
    const actions = document.createElement('div');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Open this result in a new tab without downloading it.';
    for (const path of paths) {
      const link = links.find(item => new URL(item.href).pathname.endsWith(path));
      if (!link) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ghost';
      button.textContent = link.textContent;
      button.addEventListener('click', () => {
        if (anchor.disabled || panel !== section) return;
        const file = makeFile();
        if (!file) return;
        open(link.href, [file], status, () => {
          status.textContent = 'Sent to ' + link.textContent + ' in a new tab.';
        });
      });
      actions.append(button);
    }
    if (!actions.childElementCount) return;
    section.append(heading, actions, status);
    (anchor.closest('.inline-actions') || anchor).after(section);
    panel = section;
    if (anchor.hasAttribute('data-export-download')) {
      observer = new MutationObserver(() => { if (anchor.disabled) clear(); });
      observer.observe(anchor, { attributes: true, attributeFilter: ['disabled'] });
    }
  }

  window.kreativSession = { open, cancel, offer, clear };
  document.addEventListener('DOMContentLoaded', receiveLocalFiles);
  window.addEventListener('pagehide', cancel);
})();
