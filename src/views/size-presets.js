import { h } from '../dom.js';
import { t } from '../i18n.js';

const PRESETS = () => [
  ['Favicon', '16, 32, 48, 180'],
  ['PWA', '192, 512'],
  ['iOS', '40, 60, 80, 120, 152, 167, 180, 1024'],
  ['Android', '48, 72, 96, 144, 192, 512'],
  [t('sizeSocial'), '256, 400, 512, 1024']
];

export const sizePresets = (opts) => {
  const row = h('div', { class: 'quick-edit', id: 'size-presets' });
  const sync = () => {
    for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.sizes === opts.sizes));
  };
  for (const [title, sizes] of PRESETS()) {
    row.append(h('button', { class: 'btn small', type: 'button', dataset: { sizes }, onClick: () => {
      opts.sizes = sizes;
      const field = document.getElementById('cu-sizes');
      if (field) field.value = sizes;
      sync();
    } }, title));
  }
  sync();
  row.sync = sync;
  return row;
};
