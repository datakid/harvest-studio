import { appFinder } from './finder.js';
import { siteIcons } from './source.js';
import { t } from './text.js';

export const sourceEditor = (h, { apps, pins, token, change }) => {
  let picked = null;
  let run = 0;
  let urls = [];
  const list = h('ul', { className: 'held' });
  const choices = h('div', { className: 'choices' });
  const note = h('p', { className: 'hint', role: 'status' });
  const address = h('input', { type: 'text', id: 'pinAddress', placeholder: 'https://…/icon.svg', 'aria-label': t('pinAddress'), autocomplete: 'off', dir: 'ltr' });
  const use = h('button', { type: 'button', className: 'soft', id: 'pinUse' }, t('pinUse'));
  const manual = h('div', { className: 'manual' }, address, use);
  const copy = h('button', { type: 'button', className: 'soft', id: 'pinCopy' }, t('pinCopy'));
  const shown = h('pre', { dir: 'ltr' });
  const valid = () => /^https:\/\/\S+$/i.test(address.value.trim()) && URL.canParse(address.value.trim());
  const clear = () => {
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls = [];
    choices.replaceChildren();
    note.textContent = '';
  };
  const draw = () => {
    list.replaceChildren(
      ...apps
        .filter((app) => pins[app.key])
        .map((app) =>
          h(
            'li',
            { 'data-key': app.key },
            h('span', {}, app.name),
            h('code', { dir: 'ltr', title: pins[app.key] }, new URL(pins[app.key]).pathname),
            h('button', { type: 'button', className: 'soft', onclick: () => (delete pins[app.key], change(pins), draw()) }, t('pinDrop'))
          )
        )
    );
    copy.hidden = !Object.keys(pins).length;
    shown.hidden = true;
    manual.hidden = !picked;
    use.disabled = !valid();
  };
  const choose = (url) => {
    pins[picked.key] = url;
    change(pins);
    picked = null;
    run++;
    finder.clear();
    address.value = '';
    clear();
    draw();
  };
  const finder = appFinder(h, apps, 'sourceApp', async (app) => {
    picked = app;
    const mine = ++run;
    clear();
    draw();
    if (!app) return;
    note.textContent = t('pinLooking');
    const icons = await siteIcons(app.url, token).catch(() => []);
    if (mine !== run) return;
    note.textContent = icons.length ? t('pinPick') : t('pinNone');
    choices.replaceChildren(
      ...icons.map(({ url, blob }) => {
        const src = URL.createObjectURL(blob);
        urls.push(src);
        return h('button', { type: 'button', title: url, 'aria-label': url, onclick: () => choose(url) }, h('img', { src, alt: '' }), h('small', { dir: 'ltr' }, new URL(url).pathname.split('/').pop()));
      })
    );
  });
  address.addEventListener('input', () => (use.disabled = !valid()));
  use.addEventListener('click', () => choose(new URL(address.value.trim()).href));
  copy.addEventListener('click', async () => {
    const text = JSON.stringify(Object.fromEntries(Object.entries(pins).map(([key, href]) => [key, { href }])), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      note.textContent = t('pinCopied');
    } catch {
      shown.textContent = text;
      shown.hidden = false;
    }
  });
  draw();
  return { el: h('fieldset', { className: 'colours sources' }, h('h4', {}, t('pins')), list, ...finder.el, note, choices, manual, copy, shown, h('p', { className: 'hint' }, t('pinHint'))) };
};
