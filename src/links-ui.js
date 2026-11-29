import { kit } from '/app.js';
import { clip, linkCount, safeHref } from './links.js';
import { linkFile, linkText } from './links-format.js';

const { state, h, icon, kids, t, seg, sheet, menu, toast, download, imaged, linkKeys, linkRows, selectedRecs, visibleKeys, copyUrls, openSite, reharvestMany, removeTiles, linkRow, openExport } = kit;

const PREVIEW_LINES = 6;

const imagedIn = (keys) => keys.filter((k) => (state.records.get(k) || {}).hasImage).length;

export const openLinks = ({ scope = null } = {}) =>
  sheet({
    id: 'links-sheet',
    title: t('linksTitle'),
    wide: true,
    build: (api) => {
      const opts = { scope: scope || (state.sel.size ? 'selection' : 'all'), format: 'urls' };
      const count = (which) => linkKeys(which).length;
      const scopeOptions = [['all', t('scopeAll', { n: count('all') })], ['visible', t('scopeVisible', { n: count('visible') })]];
      if (state.sel.size) scopeOptions.unshift(['selection', t('scopeSelection', { n: count('selection') })]);
      if (!scopeOptions.some(([v]) => v === opts.scope)) opts.scope = 'all';

      const scopeSeg = seg(t('linksTitle'), scopeOptions, opts.scope, (v) => { opts.scope = v; scopeSeg.set(v); render(); }, { wide: true, id: 'links-scope' });
      const formatSeg = seg(t('formatLabel'), [['urls', t('appUrl')], ['csv', 'CSV'], ['json', 'JSON']], opts.format, (v) => { opts.format = v; formatSeg.set(v); render(); }, { id: 'links-format' });
      const tally = h('span', { class: 'hint-text', id: 'links-count', role: 'status' });
      const list = h('ul', { class: 'link-list', id: 'links-list' });
      const preview = h('pre', { class: 'code', id: 'links-preview', tabindex: 0, 'aria-label': t('preview') });
      const copyBtn = h('button', { class: 'btn', id: 'links-copy', type: 'button' }, icon('copy', { size: 18 }), t('copy'));
      const saveBtn = h('button', { class: 'btn primary', id: 'links-download', type: 'button' }, icon('download', { size: 18 }), t('downloadFile'));
      let rows = [];

      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(linkText(rows, opts.format));
          toast(t('copied') + (opts.format === 'urls' ? ' · ' + linkCount(rows) : ''));
        } catch {
          toast(t('copyError'));
        }
      });
      saveBtn.addEventListener('click', () => {
        const file = linkFile(rows, opts.format);
        download(new TextEncoder().encode(file.text), 'harvest-links-' + opts.scope + '.' + file.ext, file.type);
      });

      const render = () => {
        rows = linkRows(linkKeys(opts.scope));
        const n = linkCount(rows);
        const usable = opts.format === 'urls' ? n > 0 : rows.length > 0;
        const lines = linkText(rows, opts.format).split(/\r?\n/);
        tally.textContent = t('linksCount', { n, total: rows.length });
        list.replaceChildren(...(rows.length ? rows.map(linkRow) : [h('li', { class: 'link-empty' }, t('noMatches'))]));
        preview.textContent = lines.slice(0, PREVIEW_LINES).join('\n') + (lines.length > PREVIEW_LINES ? '\n…' : '');
        copyBtn.disabled = !usable;
        saveBtn.disabled = !usable;
      };

      api.body.append(...kids(
        api.head(t('linksTitle')),
        h('p', { class: 'hint-text' }, t('linksTip')),
        scopeSeg,
        h('div', { class: 'row spread' }, formatSeg, tally),
        list,
        preview,
        h('div', { class: 'actions-end' }, copyBtn, saveBtn)
      ));
      render();
    }
  });

export const exportMenu = (anchor) => {
  const selected = imagedIn([...state.sel]);
  const visible = imagedIn(visibleKeys());
  const all = imaged().length;
  const scope = state.sel.size ? 'selection' : 'all';
  const urls = linkCount(linkRows(linkKeys(scope)));
  return menu(
    anchor,
    [
      selected ? { id: 'menu-export-selected', icon: 'download', label: t('menuExportSelected', { n: selected }), run: () => openExport({ scope: 'selection' }) } : null,
      visible !== all ? { id: 'menu-export-visible', icon: 'download', label: t('menuExportVisible', { n: visible }), disabled: !visible, run: () => openExport({ scope: 'visible' }) } : null,
      { id: 'menu-export-all', icon: 'download', label: t('menuExportAll', { n: all }), disabled: !all, run: () => openExport({ scope: 'all' }) },
      'sep',
      { id: 'menu-links', icon: 'link', label: t('linksTitle'), disabled: !state.records.size, run: () => openLinks({ scope }) },
      { id: 'menu-copy-urls', icon: 'copy', label: t('menuCopyUrls', { n: urls }), disabled: !urls, run: () => copyUrls(linkKeys(scope)) }
    ].filter(Boolean),
    { label: t('exportMore') }
  );
};

const pointAnchor = (point, back) => ({
  getBoundingClientRect: () => ({ left: point.x, right: point.x, top: point.y, bottom: point.y, width: 0, height: 0 }),
  contains: () => false,
  get isConnected() {
    return back.isConnected;
  },
  focus: (options) => back.focus(options)
});

export const tileMenu = (cell, point) => {
  const recs = selectedRecs();
  if (!recs.length) return null;
  const keys = recs.map((r) => r.key);
  const withImage = imagedIn(keys);
  const urls = linkCount(linkRows(keys));
  const single = recs.length === 1 ? recs[0] : null;
  return menu(
    point ? pointAnchor(point, cell) : cell,
    [
      { id: 'ctx-export', icon: 'download', label: t('menuExportSelected', { n: withImage }), disabled: !withImage, run: () => openExport({ scope: 'selection' }) },
      { id: 'ctx-packs', icon: 'box', label: t('scopePack'), disabled: !withImage, run: () => openExport({ scope: 'selection', tab: 'pack' }) },
      { id: 'ctx-custom', icon: 'sliders', label: t('menuCustom'), disabled: !withImage, run: () => openExport({ scope: 'selection', tab: 'custom' }) },
      'sep',
      { id: 'ctx-copy', icon: 'copy', label: t('menuCopyUrls', { n: urls }), disabled: !urls, run: () => copyUrls(keys) },
      single ? { id: 'ctx-open', icon: 'external', label: t('menuOpenSite'), disabled: !safeHref((state.items.get(single.key) || {}).url), run: () => openSite(single.key) } : null,
      { id: 'ctx-links', icon: 'link', label: t('linksTitle'), run: () => openLinks({ scope: 'selection' }) },
      'sep',
      { id: 'ctx-reharvest', icon: 'reset', label: t('selReharvest'), disabled: !urls, run: () => reharvestMany(keys) },
      { id: 'ctx-remove', icon: 'trash', label: t('selRemove'), run: () => removeTiles(keys) }
    ].filter(Boolean),
    { label: t('selectedN', { n: recs.length }) }
  );
};
