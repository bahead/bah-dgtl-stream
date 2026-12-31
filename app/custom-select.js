(() => {
  'use strict';

  const SKIP_SELECTOR = '.theme-switch select, [data-native-select]';
  const enhanced = new WeakMap(); // select -> { wrap, btn, text }
  let active = null; // { select, btn, menu, items, focusIdx, onOutside, onKey, onScroll, onResize }
  let menuEl = null;

  function shouldSkip(sel) {
    if (!(sel instanceof HTMLSelectElement)) return true;
    if (sel.multiple || sel.size > 1) return true;
    if (sel.matches(SKIP_SELECTOR)) return true;
    return false;
  }

  function ensureMenu() {
    if (menuEl && menuEl.isConnected) return menuEl;
    menuEl = document.createElement('div');
    menuEl.className = 'stream-select-menu';
    menuEl.setAttribute('role', 'listbox');
    menuEl.hidden = true;
    if (typeof menuEl.showPopover === 'function') {
      menuEl.setAttribute('popover', 'manual');
    }
    document.body.append(menuEl);
    return menuEl;
  }

  function getSelectedText(sel) {
    const opt = sel.options[sel.selectedIndex] || sel.options[0];
    return opt ? opt.textContent.trim() : '';
  }

  // Порядок рядом с названием: «По годам» и тише «новые ↑». Повторный выбор того же пункта переворачивает.
  const hintOf = (sel, i) => { const o = sel.options[i]; return (i === sel.selectedIndex && sel.dataset.dir === 'down' ? o?.dataset.down : o?.dataset.up) || ''; };
  const hintEl = (t) => { if (!t) return []; const e = document.createElement('span'); e.className = 'sort-hint'; e.textContent = t; return [e]; };

  function syncOne(sel) {
    const meta = enhanced.get(sel);
    if (!meta) return;
    if (!sel.isConnected) return;
    const label = getSelectedText(sel);
    const hint = hintOf(sel, sel.selectedIndex);
    if (meta.text.textContent !== label + hint) meta.text.replaceChildren(label, ...hintEl(hint));
    meta.btn.disabled = Boolean(sel.disabled);
    const isHidden = sel.hidden || sel.classList.contains('hidden');
    meta.wrap.hidden = isHidden;
    if (sel.getAttribute('aria-label')) {
      meta.btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
    } else if (sel.title) {
      meta.btn.title = sel.title;
    }
  }

  function syncAll() {
    document.querySelectorAll('select').forEach((sel) => {
      if (!enhanced.has(sel)) {
        enhance(sel);
      } else {
        syncOne(sel);
      }
    });
  }

  function positionMenu(btn, menu) {
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 6;
    const minW = Math.max(rect.width, 130);
    menu.style.minWidth = Math.min(minW, vw - margin * 2) + 'px';
    menu.style.maxWidth = Math.min(420, vw - margin * 2) + 'px';
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.style.maxHeight = '320px';

    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const mRect = menu.getBoundingClientRect();
    const openUp = spaceBelow < Math.min(mRect.height, 220) && spaceAbove > spaceBelow;
    const avail = Math.max(120, Math.min(320, openUp ? spaceAbove : spaceBelow));
    menu.style.maxHeight = avail + 'px';

    const finalRect = menu.getBoundingClientRect();
    let left = rect.left;
    if (left + finalRect.width > vw - margin) left = vw - finalRect.width - margin;
    if (left < margin) left = margin;

    let top = openUp ? rect.top - finalRect.height - gap : rect.bottom + gap;
    if (top + finalRect.height > vh - margin) top = Math.max(margin, vh - finalRect.height - margin);
    if (top < margin) top = margin;

    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
  }

  function setFocusIndex(idx) {
    if (!active || !active.items.length) return;
    const len = active.items.length;
    let next = idx;
    if (next < 0) next = 0;
    if (next >= len) next = len - 1;
    active.items.forEach((el, i) => el.classList.toggle('is-focused', i === next));
    active.focusIdx = next;
    active.items[next].scrollIntoView({ block: 'nearest' });
  }

  function closeMenu(restoreFocus = false) {
    if (!active) return;
    const { btn, menu, onOutside, onKey, onScroll, onResize } = active;
    active = null;
    btn.setAttribute('aria-expanded', 'false');
    if (typeof menu.hidePopover === 'function' && menu.matches(':popover-open')) {
      try { menu.hidePopover(); } catch {}
    }
    setTimeout(() => { if (!active) { menu.hidden = true; menu.replaceChildren(); } }, 180); // даём списку сдуться
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);
    if (restoreFocus && btn.isConnected) {
      try { btn.focus(); } catch {}
    }
  }

  function chooseIndex(idx) {
    if (!active) return;
    const { select } = active;
    const opt = select.options[idx];
    if (!opt || opt.disabled) return;
    const flip = select.selectedIndex === idx && Boolean(opt.dataset.down);
    const changed = select.selectedIndex !== idx || flip;
    select.dataset.dir = flip && select.dataset.dir !== 'down' ? 'down' : 'up';
    select.selectedIndex = idx;
    syncOne(select);
    closeMenu(true);
    if (changed) {
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function openMenu(select, btn) {
    if (select.disabled) return;
    if (active && active.select === select) {
      closeMenu(true);
      return;
    }
    closeMenu(false);
    syncOne(select);

    const menu = ensureMenu();
    // Всегда держим меню рядом с верхним слоем (popover API) или в открытом dialog
    const usePopover = typeof menu.showPopover === 'function';
    if (!usePopover) {
      const parentDlg = select.closest('dialog[open]');
      const host = parentDlg || document.body;
      if (menu.parentElement !== host) host.append(menu);
    }

    const items = [];
    menu.replaceChildren();
    for (let i = 0; i < select.options.length; i++) {
      const opt = select.options[i];
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'stream-select-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(i === select.selectedIndex));
      item.append(opt.textContent.trim(), ...hintEl(hintOf(select, i)));
      if (i === select.selectedIndex && opt.dataset.down) item.title = 'Нажми ещё раз — порядок перевернётся';
      item.disabled = Boolean(opt.disabled);
      item.dataset.idx = String(i);
      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        chooseIndex(i);
      });
      menu.append(item);
      items.push(item);
    }

    menu.hidden = false;
    if (usePopover) {
      try { menu.showPopover(); } catch {}
    }
    btn.setAttribute('aria-expanded', 'true');
    positionMenu(btn, menu);

    const onOutside = (e) => {
      if (menu.contains(e.target) || btn.contains(e.target)) return;
      closeMenu(false);
    };
    const onKey = (e) => {
      if (!active) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setFocusIndex(active.focusIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setFocusIndex(active.focusIdx - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setFocusIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setFocusIndex(active.items.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        chooseIndex(active.focusIdx);
      } else if (e.key === 'Tab') {
        closeMenu(false);
      }
    };
    const onScroll = (e) => {
      if (menu.contains(e.target)) return;
      closeMenu(false);
    };
    const onResize = () => closeMenu(false);

    active = {
      select, btn, menu, items,
      focusIdx: Math.max(0, select.selectedIndex),
      onOutside, onKey, onScroll, onResize
    };
    if (items[active.focusIdx]) {
      items[active.focusIdx].classList.add('is-focused');
      items[active.focusIdx].scrollIntoView({ block: 'nearest' });
    }
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
  }

  function enhance(sel) {
    if (shouldSkip(sel) || enhanced.has(sel)) return;
    if (!sel.parentNode) return;

    const wrap = document.createElement('span');
    wrap.className = 'stream-select-wrap';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.append(sel);
    sel.classList.add('stream-select-native');
    sel.tabIndex = -1;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stream-select-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');

    const text = document.createElement('span');
    text.className = 'stream-select-text';
    btn.append(text);
    wrap.append(btn);

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openMenu(sel, btn);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu(sel, btn);
      }
    });
    sel.addEventListener('change', () => syncOne(sel));

    const obs = new MutationObserver(() => syncOne(sel));
    obs.observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'class', 'aria-label', 'title'] });

    enhanced.set(sel, { wrap, btn, text, obs });
    syncOne(sel);
  }

  let rafPending = false;
  function scheduleSync() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      syncAll();
    });
  }

  function init() {
    syncAll();
    const docObs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList' && m.addedNodes.length) {
          scheduleSync();
          return;
        }
      }
    });
    docObs.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', () => scheduleSync(), true);
  }

  window.StreamSelect = { sync: syncAll, enhance, close: () => closeMenu(false) };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
