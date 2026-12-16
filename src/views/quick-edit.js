import { ui } from '../store.js';
import { h } from '../dom.js';
import { t } from '../i18n.js';
import { openDesignLogo } from './studio-lazy.js';
import { openExport } from './export-sheet.js';

export const quickEdit = (recs) => {
  if (!recs.length || ui.tab !== 'look') return null;
  const row = h('div', { class: 'quick-edit' });
  if (recs.length === 1) row.append(h('button', { class: 'btn small', type: 'button', id: 'design-logo-open', onClick: () => openDesignLogo(recs[0]) }, t('designLogo')));
  if (recs.some((r) => r.hasImage)) row.append(h('button', { class: 'btn small', type: 'button', id: 'export-selection-open', onClick: () => openExport({ tab: 'custom', scope: 'selection' }) }, t('exportSelection')));
  return row.children.length ? row : null;
};
