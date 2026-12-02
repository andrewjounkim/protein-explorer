// panels.js — floating panels over the 3D stage.
//
// The protein is the star, so everything else lives in small panels that
// float on top. Each panel can be:
//   • hidden / shown  (✕ button, the dock at the bottom, or a keyboard key)
//   • collapsed        (– button or double-click the title bar: just the title stays)
//   • dragged          (grab the title bar)
// Layout is remembered in this browser (localStorage) between visits.
// On narrow phone screens panels become bottom sheets, one at a time.

const STORE_KEY = 'protein-explorer:panels:v1';

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
  } catch {
    return {}; // private mode or blocked storage: just use defaults
  }
}

export function createPanels({ onToggle } = {}) {
  const saved = loadSaved();
  const narrow = window.matchMedia('(max-width: 720px)');
  const panels = new Map(); // id → { el, open, collapsed, pos }
  let topZ = 10;

  const save = () => {
    try {
      const data = {};
      for (const [id, p] of panels) data[id] = { open: p.open, collapsed: p.collapsed, pos: p.pos };
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch {
      /* storage unavailable: layout just won't be remembered */
    }
  };

  function render(id) {
    const p = panels.get(id);
    p.el.classList.toggle('is-open', p.open);
    p.el.classList.toggle('is-collapsed', p.collapsed);
    p.el.setAttribute('aria-hidden', String(!p.open));
    p.el.inert = !p.open; // hidden panels can't be tabbed into
    const usePos = p.pos && !narrow.matches;
    p.el.style.left = usePos ? `${p.pos.x}px` : '';
    p.el.style.top = usePos ? `${p.pos.y}px` : '';
    p.el.classList.toggle('is-placed', Boolean(usePos));
    document.querySelectorAll(`[data-toggle="${id}"]`).forEach((b) => b.setAttribute('aria-pressed', String(p.open)));
    const collapseBtn = p.el.querySelector('[data-action="collapse"]');
    if (collapseBtn) {
      collapseBtn.setAttribute('aria-label', p.collapsed ? 'Expand panel' : 'Collapse panel');
      collapseBtn.textContent = p.collapsed ? '+' : '–';
    }
  }

  function bringToFront(id) {
    panels.get(id).el.style.zIndex = String(++topZ);
  }

  function setOpen(id, open) {
    const p = panels.get(id);
    if (!p || p.open === open) return;
    // On a phone there's only room for one panel at a time.
    if (open && narrow.matches) for (const other of panels.keys()) if (other !== id) setOpen(other, false);
    p.open = open;
    if (open) {
      p.collapsed = false;
      bringToFront(id);
    }
    render(id);
    save();
    onToggle?.(id, open);
  }

  // Keep a dragged panel inside the window.
  function clamp(p) {
    if (!p.pos) return;
    const r = p.el.getBoundingClientRect();
    p.pos.x = Math.max(8, Math.min(p.pos.x, window.innerWidth - Math.min(r.width, 160)));
    p.pos.y = Math.max(8, Math.min(p.pos.y, window.innerHeight - 48));
  }

  for (const el of document.querySelectorAll('[data-panel]')) {
    const id = el.id;
    const s = saved[id] || {};
    const p = {
      el,
      // On a phone, start with the protein uncovered; panels open from the dock.
      open: s.open ?? (el.dataset.panel === 'open' && !narrow.matches),
      collapsed: s.collapsed ?? false,
      pos: s.pos ?? null,
    };
    if (narrow.matches && p.open && [...panels.values()].some((q) => q.open)) p.open = false;
    panels.set(id, p);
    render(id);

    el.addEventListener('pointerdown', () => bringToFront(id));
    el.querySelector('[data-action="close"]')?.addEventListener('click', () => setOpen(id, false));
    el.querySelector('[data-action="collapse"]')?.addEventListener('click', () => {
      p.collapsed = !p.collapsed;
      render(id);
      save();
    });

    // Dragging by the title bar.
    const head = el.querySelector('.fpanel-head');
    head?.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      p.collapsed = !p.collapsed;
      render(id);
      save();
    });
    head?.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button') || narrow.matches) return;
      const r = el.getBoundingClientRect();
      const offset = { x: e.clientX - r.left, y: e.clientY - r.top };
      head.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
      const move = (ev) => {
        p.pos = { x: ev.clientX - offset.x, y: ev.clientY - offset.y };
        clamp(p);
        render(id);
      };
      const up = () => {
        el.classList.remove('is-dragging');
        head.removeEventListener('pointermove', move);
        head.removeEventListener('pointerup', up);
        head.removeEventListener('pointercancel', up);
        save();
      };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
      head.addEventListener('pointercancel', up);
    });
  }

  // Dock buttons: any element with data-toggle="<panel id>".
  document.querySelectorAll('[data-toggle]').forEach((btn) =>
    btn.addEventListener('click', () => toggle(btn.dataset.toggle))
  );

  window.addEventListener('resize', () => {
    for (const [id, p] of panels) {
      clamp(p);
      render(id);
    }
  });
  narrow.addEventListener?.('change', () => panels.forEach((_, id) => render(id)));

  function toggle(id) {
    const p = panels.get(id);
    if (p) setOpen(id, !p.open);
  }

  /** Put every panel back where it started. */
  function resetLayout() {
    for (const [id, p] of panels) {
      p.pos = null;
      p.collapsed = false;
      render(id);
    }
    save();
  }

  return {
    open: (id) => setOpen(id, true),
    close: (id) => setOpen(id, false),
    toggle,
    isOpen: (id) => Boolean(panels.get(id)?.open),
    resetLayout,
  };
}
