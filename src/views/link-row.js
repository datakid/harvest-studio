import { state } from '../store.js';
import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { tile } from '../ui/tile.js';
import { clip, safeHref } from '../links.js';
import { copyText } from '../actions/links.js';

export const linkRow = (r) => {
  const rec = state.records.get(r.key);
  const href = safeHref(r.url);
  return h(
    'li',
    { class: 'link-row', 'data-key': r.key },
    rec && rec.hasImage ? tile(rec, { size: 32 }) : h('span', { class: 'tile-art ghost', style: { '--size': '32px', animation: 'none' } }),
    h(
      'div',
      { class: 'link-main' },
      h('b', { dir: 'auto' }, r.name),
      r.url ? h('span', { class: 'href', dir: 'ltr' }, href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, clip(r.url)) : clip(r.url)) : h('span', { class: 'href none' }, t('noAddress')),
      r.source ? h('span', { class: 'href link-src', dir: 'ltr' }, clip(r.source.type + (r.source.href ? ' ' + r.source.href : ''))) : null
    ),
    r.url ? h('button', { class: 'btn icon quiet small', type: 'button', 'data-act': 'copy-row', 'aria-label': t('copy'), title: t('copy'), onClick: () => copyText(r.url, t('copied')) }, icon('copy', { size: 16 })) : null
  );
};
