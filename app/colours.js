import { t } from './text.js';

const SWATCHES = ['#b4453a', '#b8652c', '#9a7a1f', '#6c8a2e', '#2f8a57', '#1f8a86', '#2b78b0', '#4a63c4', '#7655bd', '#a2489f', '#b84470', '#5f6b73'];
const HEX = /^#?([0-9a-f]{6})$/i;

export const colourEditor = (h, { apps, chosen, kept, change }) => {
  let picked = null;
  const list = h('ul', { className: 'held' });
  const found = h('div', { className: 'found' });
  const name = h('input', { type: 'text', id: 'colourApp', placeholder: t('colourApp'), 'aria-label': t('colourApp'), autocomplete: 'off' });
  const hex = h('input', { type: 'text', id: 'colourHex', placeholder: '#2F6F4F', 'aria-label': t('colourHex'), autocomplete: 'off', maxLength: 7, dir: 'ltr' });
  const preview = h('i', { className: 'dot' });
  const keep = h('button', { type: 'button', className: 'soft', id: 'colourKeep' }, t('colourKeep'));
  const value = () => {
    const match = HEX.exec(hex.value.trim());
    return match ? '#' + match[1].toLowerCase() : null;
  };
  const dot = (colour) => {
    const el = h('i', { className: 'dot' });
    el.style.background = colour;
    return el;
  };
  const ready = () => {
    preview.style.background = value() || 'transparent';
    keep.disabled = !picked || !value();
  };
  const draw = () => {
    const held = { ...kept(), ...chosen };
    list.replaceChildren(
      ...apps
        .filter((app) => held[app.key])
        .map((app) =>
          h(
            'li',
            { 'data-key': app.key },
            dot(held[app.key]),
            h('span', {}, app.name),
            h('code', { dir: 'ltr' }, held[app.key]),
            h('button', { type: 'button', className: 'soft', onclick: () => (kept()[app.key] ? (chosen[app.key] = null) : delete chosen[app.key], change(chosen), draw()) }, t('colourAuto'))
          )
        )
    );
    ready();
  };
  const search = () => {
    const q = name.value.trim().toLowerCase();
    const hits = q ? apps.filter((app) => app.name.toLowerCase().includes(q)).slice(0, 6) : [];
    found.replaceChildren(
      ...(q && !hits.length ? [h('p', { className: 'hint' }, t('colourNone'))] : []),
      ...hits.map((app) => h('button', { type: 'button', className: 'chip', onclick: () => ((picked = app), (name.value = app.name), found.replaceChildren(), ready()) }, app.name))
    );
  };
  name.addEventListener('input', () => ((picked = null), search(), ready()));
  hex.addEventListener('input', ready);
  keep.addEventListener('click', () => {
    chosen[picked.key] = value();
    picked = null;
    name.value = hex.value = '';
    change(chosen);
    draw();
  });
  const swatches = h(
    'div',
    { className: 'swatches' },
    ...SWATCHES.map((colour) => {
      const el = h('button', { type: 'button', 'aria-label': colour, onclick: () => ((hex.value = colour), ready()) });
      el.style.background = colour;
      return el;
    })
  );
  draw();
  return {
    el: h('fieldset', { className: 'colours' }, h('h4', {}, t('colours')), list, name, found, h('div', { className: 'mix' }, preview, hex, keep), swatches, h('p', { className: 'hint' }, t('colourNote'))),
    draw
  };
};
