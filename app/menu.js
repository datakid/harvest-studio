let shut = null;

const tidy = (items) => items.filter(Boolean).filter((v, i, all) => v !== '-' || (i > 0 && i < all.length - 1 && all[i - 1] !== '-'));

export const openMenu = (h, { x, y, title, items, back }) => {
  if (shut) shut();
  const ends = new AbortController();
  const close = () => {
    if (shut !== close) return;
    shut = null;
    ends.abort();
    veil.remove();
    if (back && back.isConnected) back.focus({ preventScroll: true });
  };
  const row = (item) => {
    if (item === '-') return h('hr', {});
    const toggle = item.on !== undefined;
    return h(
      'button',
      {
        type: 'button', role: toggle ? 'menuitemcheckbox' : 'menuitem', tabIndex: -1, disabled: !!item.off, className: item.risky ? 'risky' : '',
        'aria-checked': toggle ? String(!!item.on) : null,
        onclick: () => {
          close();
          item.run();
        }
      },
      h('span', {}, item.text),
      item.key ? h('kbd', { dir: 'ltr', 'aria-hidden': 'true' }, item.key) : null
    );
  };
  const menu = h('div', { className: 'menu', role: 'menu', tabIndex: -1, 'aria-label': title }, h('p', {}, title), tidy(items).map(row));
  const veil = h('div', { className: 'veil' }, menu);
  const step = (e) => {
    e.stopPropagation();
    const list = [...menu.querySelectorAll('button:not(:disabled)')];
    const at = list.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? list.length - 1 : at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      list[(to + list.length) % list.length].focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      close();
    }
  };
  veil.addEventListener('keydown', step);
  veil.addEventListener('click', (e) => e.target === veil && close());
  veil.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (e.target !== veil) return;
    close();
    document.elementFromPoint(e.clientX, e.clientY)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: e.clientX, clientY: e.clientY }));
  });
  addEventListener('blur', close, { signal: ends.signal });
  addEventListener('resize', close, { signal: ends.signal });
  document.body.append(veil);
  shut = close;
  const wide = menu.offsetWidth;
  const tall = menu.offsetHeight;
  const left = document.documentElement.dir === 'rtl' ? x - wide : x;
  menu.style.left = Math.max(8, Math.min(left, innerWidth - wide - 8)) + 'px';
  menu.style.top = Math.max(8, y + tall > innerHeight - 8 ? Math.min(y, innerHeight - 8) - tall : y) + 'px';
  menu.focus({ preventScroll: true });
};
