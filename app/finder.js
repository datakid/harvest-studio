import { t } from './text.js';

export const appFinder = (h, apps, id, pick) => {
  const found = h('div', { className: 'found' });
  const input = h('input', { type: 'text', id, placeholder: t('colourApp'), 'aria-label': t('colourApp'), autocomplete: 'off' });
  const clear = () => {
    input.value = '';
    found.replaceChildren();
  };
  input.addEventListener('input', () => {
    pick(null);
    const q = input.value.trim().toLowerCase();
    const hits = q ? apps.filter((app) => app.name.toLowerCase().includes(q)).slice(0, 6) : [];
    found.replaceChildren(
      ...(q && !hits.length ? [h('p', { className: 'hint' }, t('colourNone'))] : []),
      ...hits.map((app) => h('button', { type: 'button', className: 'chip', onclick: () => ((input.value = app.name), found.replaceChildren(), pick(app)) }, app.name))
    );
  });
  return { el: [input, found], clear };
};
