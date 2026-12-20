(() => {
  const keys = { favorites: 'kt-favorites', recent: 'kt-recent' };
  const tools = new Map();
  for (const link of document.querySelectorAll('.tools-menu li a')) {
    const id = link.pathname.split('/').filter(Boolean).slice(-2).join('/');
    tools.set(id, { id, name: link.textContent.trim(), href: link.href });
  }
  const current = [...tools.values()].find(tool => new URL(tool.href).pathname === location.pathname);
  const slot = document.querySelector('.hero-home, .tools-action-section');
  if (!current && !slot) return;

  // Persist only identifiers present in the generated tool menu, never file or search data.
  function read(key) {
    try {
      const values = JSON.parse(localStorage.getItem(key));
      return Array.isArray(values) ? [...new Set(values.filter(id => tools.has(id)))] : [];
    } catch { return []; }
  }

  function write(key, values) {
    try {
      if (values.length) localStorage.setItem(key, JSON.stringify(values));
      else localStorage.removeItem(key);
      return true;
    } catch { return false; }
  }

  function toggle(tool, button) {
    const saved = new Set(read(keys.favorites));
    if (saved.has(tool.id)) saved.delete(tool.id);
    else saved.add(tool.id);
    if (!write(keys.favorites, [...saved])) {
      button.title = 'Browser storage unavailable';
      button.disabled = true;
      button.after(' Enable browser storage to save favorites.');
      return;
    }
    const before = button.getBoundingClientRect().top;
    render();
    if (button.isConnected) window.scrollBy(0, button.getBoundingClientRect().top - before);
    else (panel.querySelector('button') || document.querySelector('#homeSearch, #toolDirectorySearch'))?.focus({ preventScroll: true });
  }

  function star(tool, showLabel = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool-star';
    button.dataset.toolId = tool.id;
    button.setAttribute('aria-label', 'Favorite ' + tool.name);
    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-star';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    if (showLabel) button.append('Favorite');
    button.addEventListener('click', () => toggle(tool, button));
    return button;
  }

  const panel = document.createElement('section');
  panel.className = 'your-tools';
  panel.setAttribute('aria-label', 'Your tools');
  const heading = document.createElement('h2');
  heading.textContent = 'Your tools';
  slot?.after(panel);

  function row(title, ids, favorites) {
    const group = document.createElement('div');
    group.className = 'saved-row';
    const label = document.createElement('h3');
    label.textContent = title;
    const links = document.createElement('div');
    links.className = 'saved-links';
    group.append(label, links);
    for (const id of ids) {
      const tool = tools.get(id);
      const item = document.createElement('span');
      const link = document.createElement('a');
      link.href = tool.href;
      link.textContent = tool.name;
      if (favorites) {
        const remove = star(tool);
        remove.setAttribute('aria-label', 'Remove ' + tool.name + ' from favorites');
        item.append(remove);
      }
      item.append(link);
      links.append(item);
    }
    if (!favorites) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.textContent = 'Clear history';
      clear.className = 'clear-history';
      clear.addEventListener('click', () => {
        if (write(keys.recent, [])) {
          render();
          document.querySelector('#homeSearch, #toolDirectorySearch')?.focus({ preventScroll: true });
        } else clear.textContent = 'History could not be cleared';
      });
      group.append(clear);
    }
    panel.append(group);
  }

  function render() {
    const favorites = read(keys.favorites);
    if (slot) {
      const recent = read(keys.recent).slice(0, 6);
      panel.hidden = !favorites.length && !recent.length;
      panel.replaceChildren(heading);
      if (favorites.length) row('Favorites', favorites, true);
      if (recent.length) row('Recently used', recent, false);
    }
    for (const button of document.querySelectorAll('.tool-star')) {
      const active = favorites.includes(button.dataset.toolId);
      button.setAttribute('aria-pressed', String(active));
      button.title = active ? 'Remove from favorites' : 'Add to favorites';
    }
  }

  if (current) {
    document.querySelector('main .hero .eyebrow')?.after(star(current, true));
    const recent = read(keys.recent).filter(id => id !== current.id);
    write(keys.recent, [current.id, ...recent.slice(0, 5)]);
  }
  for (const card of document.querySelectorAll('.category-grid .tool-card')) {
    const tool = [...tools.values()].find(item => item.href === card.href);
    if (!tool) continue;
    const wrap = document.createElement('div');
    wrap.className = 'starred-card';
    card.replaceWith(wrap);
    wrap.append(card, star(tool));
  }
  render();
  window.addEventListener('storage', event => {
    if (!event.key || Object.values(keys).includes(event.key)) render();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) render(); });
})();
