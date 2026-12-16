import { state, prefs, mem } from '../store.js';
import { h, icon, kids } from '../dom.js';
import { t } from '../i18n.js';
import { toast } from '../ui/toast.js';
import { download } from '../ui/download.js';
import { seg } from '../ui/seg.js';
import { sheet } from '../ui/sheet.js';
import { colourField, toggle } from '../ui/controls.js';
import { imaged, similarNow, visibleKeys } from '../model.js';
import { runBuild } from '../actions/export.js';
import { openPolish } from './polish.js';
import { sizePresets } from './size-presets.js';

const scopeKeys = (which) => {
  const withImage = (keys) => keys.filter((k) => (state.records.get(k) || {}).hasImage);
  if (which === 'selection') return withImage([...state.sel]);
  if (which === 'visible') return withImage(visibleKeys());
  return imaged().map((r) => r.key);
};

const openSheet = (preset) => {
  state.dirty = true;
  const opts = {
    tab: preset.tab || 'launcher',
    scope: preset.scope || (state.sel.size ? 'selection' : 'all'),
    launcherScope: preset.scope || 'all',
    formats: new Set(['png', 'webp']),
    sizes: '32, 64, 128, 192',
    quality: 90,
    lossless: false,
    background: '#ffffff',
    themeColor: ''
  };

  return sheet({
    id: 'export-sheet',
    title: t('exportTitle'),
    wide: true,
    build: (api) => {
      const slot = h('div', { class: 'exp-scope' });
      const body = h('div', { class: 'sheet-section exp-body' });
      const area = h('div', { class: 'sheet-section', id: 'export-area' }, slot, body);
      const tabs = h('div', { class: 'tabs-slot' });
      const segs = {};
      let token = 0;

      const swap = (view, ...nodes) => {
        body.replaceChildren(...nodes);
        body.dataset.view = view;
        body.classList.remove('exp-pending');
        body.removeAttribute('aria-busy');
        body.style.minHeight = '';
      };

      const scopeSeg = (field) => {
        if (!segs[field]) {
          const n = (w) => scopeKeys(w).length;
          const options = [['all', t('scopeAll', { n: n('all') })], ['visible', t('scopeVisible', { n: n('visible') })]];
          if (state.sel.size) options.unshift(['selection', t('scopeSelection', { n: n('selection') })]);
          if (!options.some(([v]) => v === opts[field])) opts[field] = 'all';
          segs[field] = seg(t('exportTitle'), options, opts[field], (v) => { opts[field] = v; segs[field].set(v); render(); }, { id: field === 'scope' ? 'exp-scope' : 'exp-launcher-scope' });
        }
        return segs[field];
      };

      const formatNotes = () => [
        h('p', { class: 'hint-text', id: 'exp-format' }, t('formatNote', { v: state.target })),
        prefs.target !== state.target ? h('p', { class: 'hint-text', id: 'exp-mismatch' }, t('targetMismatch', { from: state.target, to: prefs.target })) : null
      ];

      const downloadButton = (label, run, { disabled = false, id } = {}) =>
        h('button', {
          class: 'btn primary',
          id,
          type: 'button',
          disabled,
          onClick: async (e) => {
            const b = e.currentTarget;
            const keep = [...b.childNodes];
            b.style.minWidth = b.offsetWidth + 'px';
            b.disabled = true;
            b.replaceChildren(t('building'));
            try {
              await run();
            } catch (err) {
              toast(t('exportError', { why: err.message }));
            }
            b.replaceChildren(...keep);
            b.disabled = disabled;
            b.style.minWidth = '';
          }
        }, icon('download', { size: 18 }), label);

      const renderLauncher = async () => {
        const mine = token;
        const partial = opts.launcherScope !== 'all';
        const keys = partial ? scopeKeys(opts.launcherScope) : null;
        if (partial && !keys.length) {
          swap('launcher', h('p', { class: 'hint-text', id: 'exp-empty' }, t('exportEmpty')));
          return;
        }
        const sig = partial ? opts.launcherScope + ':' + keys.join(',') : 'all';
        const stale = state.dirty || !mem.launcherBuild || mem.launcherSig !== sig;
        if (stale && body.dataset.view === 'launcher' && body.firstChild) {
          body.style.minHeight = body.offsetHeight + 'px';
          body.classList.add('exp-pending');
          body.setAttribute('aria-busy', 'true');
        } else if (stale) {
          swap('launcher', ...kids(...formatNotes(), h('p', { class: 'progress-text', role: 'status' }, t('building'))));
        }
        try {
          if (stale) {
            const built = await runBuild('launcher', partial ? { keys } : {});
            if (mine !== token || !area.isConnected) return;
            mem.launcherBuild = built;
            mem.launcherSig = sig;
            state.dirty = false;
          }
          const b = mem.launcherBuild;
          const stat = b.stats;
          const fails = new Set(b.gate.failures.map((f) => f.code));
          const line = (ok, label, value) => h('li', { class: ok ? 'ok' : 'bad' }, h('span', { class: 'ic ' + (ok ? 'ok' : 'bad') }, icon(ok ? 'check' : 'close', { stroke: 2.6 })), h('span', { class: 'gate-label' }, label), h('small', null, value));
          const contrastFails = b.gate.failures.filter((f) => f.code === 'contrast').length;
          const items = [
            line(!fails.has('atlas-size'), t('gateAtlas') + ' · ' + (stat.atlasMode || '-'), stat.atlasBytes.toLocaleString() + ' / 153,600 B'),
            line(!fails.has('sprite-gzip'), t('gateSprite'), stat.spriteGzip.toLocaleString() + ' / 40,960 B'),
            line(!fails.has('symbol-size'), t('gateGlyphs', { n: stat.symbols }), stat.rejectedGlyphs ? t('gateImageOnly', { n: stat.rejectedGlyphs }) : state.target === 'v4' ? '≤ 1,536 B (' + t('twoTone') + ' ≤ 2,560 B)' : '≤ 1,536 B'),
            line(!fails.has('contrast'), t('gateContrast'), contrastFails ? t('gateLow', { n: contrastFails }) : '3:1')
          ];
          const pairs = similarNow().length;
          swap('launcher', ...kids(
            ...formatNotes(),
            partial ? h('p', { class: 'hint-text', id: 'exp-partial' }, t('launcherPartialTip', { n: keys.length, total: imaged().length })) : null,
            h('ul', { class: 'gate' }, items),
            b.gate.failures.length ? h('div', { class: 'note bad' }, b.gate.failures.slice(0, 4).map((f) => h('div', null, f.message))) : h('span', { class: 'pill ok', id: 'gate-ok' }, t('gateOk')),
            h('button', { class: 'btn quiet small', id: 'polish-row', type: 'button', onClick: openPolish }, icon(pairs ? 'warn' : 'check', { size: 16 }), t('polishRow', { n: pairs })),
            h('p', { class: 'hint-text' }, t('reportsIncluded')),
            h('pre', { class: 'code' }, b.files.map((f) => 'icons/' + f).join('\n')),
            h('div', { class: 'actions-end' }, downloadButton(t('downloadZip'), async () => download(b.zip, partial ? 'launcher-icons-' + opts.launcherScope + '.zip' : 'launcher-icons.zip'), { disabled: !b.gate.ok, id: 'download-launcher' }))
          ));
        } catch (err) {
          if (mine === token) swap('error', h('div', { class: 'note bad' }, t('exportError', { why: err.message })));
        }
      };

      const renderPacks = () => {
        const keys = scopeKeys(opts.scope);
        swap('pack', ...kids(
          h('p', { class: 'hint-text' }, keys.length ? t('packSizes') : t('exportEmpty')),
          h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', { class: 'label' }, t('packBackground')), colourField({ value: opts.background, label: t('packBackground'), id: 'pk-bg', onLive: (v) => { opts.background = v; }, onCommit: (v) => { opts.background = v; } })), h('div', { class: 'field' }, h('label', { class: 'label' }, t('packTheme')), colourField({ value: opts.themeColor || '#1a211e', label: t('packTheme'), id: 'pk-theme', onLive: (v) => { opts.themeColor = v; }, onCommit: (v) => { opts.themeColor = v; } }))),
          h('div', { class: 'actions-end' }, downloadButton(t('downloadZip'), async () => {
            const names = Object.fromEntries(keys.map((k) => [k, state.records.get(k).name]));
            const r = await runBuild('packs', { keys, names, background: opts.background, themeColor: opts.themeColor || null });
            download(r.zip, 'favicon-packs.zip');
          }, { disabled: !keys.length, id: 'download-packs' }))
        ));
      };

      const renderCustom = () => {
        const keys = scopeKeys(opts.scope);
        const fmt = ['png', 'webp', 'avif', 'jxl', 'ico', 'svg'];
        const vectors = keys.filter((k) => { const r = state.records.get(k); return r && r.trace && r.trace.accepted; }).length;
        const readout = h('output', { class: 'adj-out', for: 'cu-q' }, String(opts.quality));
        const presets = sizePresets(opts);
        swap('custom', ...kids(
          h('div', { class: 'label' }, t('formats')),
          h('div', { class: 'checks' }, fmt.map((f) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: opts.formats.has(f), onChange: (e) => { if (e.target.checked) opts.formats.add(f); else opts.formats.delete(f); } }), f.toUpperCase()))),
          h('p', { class: 'hint-text', id: 'cu-svg-note' }, t('svgNoteTip', { n: vectors, total: keys.length })),
          h('div', { class: 'field' }, h('label', { for: 'cu-sizes' }, t('sizes')), presets, h('input', { id: 'cu-sizes', type: 'text', value: opts.sizes, inputmode: 'numeric', onInput: (e) => { opts.sizes = e.target.value; presets.sync(); } })),
          h('div', { class: 'range adj-row' }, h('label', { class: 'label', for: 'cu-q' }, t('quality')), h('div', { class: 'adj-ctl' }, h('input', { id: 'cu-q', type: 'range', min: 40, max: 100, value: opts.quality, onInput: (e) => { opts.quality = Number(e.target.value); readout.textContent = String(opts.quality); } }), readout)),
          toggle({ id: 'cu-lossless', label: t('lossless'), checked: opts.lossless, onChange: (on) => { opts.lossless = on; } }),
          h('div', { class: 'actions-end' }, downloadButton(t('downloadZip'), async () => {
            const sizes = opts.sizes.split(/[\s,]+/).map(Number).filter((n) => n >= 16 && n <= 1024);
            const r = await runBuild('custom', { keys, formats: [...opts.formats], sizes: sizes.length ? sizes : [192], quality: opts.quality, lossless: opts.lossless });
            download(r.zip, 'icons-custom.zip');
          }, { disabled: !keys.length, id: 'download-custom' }))
        ));
      };

      const tabSeg = seg(t('exportTitle'), [['launcher', t('scopeLauncher')], ['pack', t('scopePack')], ['custom', t('scopeCustom')]], opts.tab, (v) => { opts.tab = v; tabSeg.set(v); render(); }, { wide: true, id: 'exp-tabs' });
      tabs.append(tabSeg);

      const render = () => {
        token++;
        const control = scopeSeg(opts.tab === 'launcher' ? 'launcherScope' : 'scope');
        if (slot.firstChild !== control) slot.replaceChildren(control);
        if (opts.tab === 'launcher') renderLauncher();
        else if (opts.tab === 'pack') renderPacks();
        else renderCustom();
      };

      api.body.append(...kids(api.head(t('exportTitle')), tabs, area));
      render();
    }
  });
};

export const openExport = (preset = {}) => openSheet(preset);

export const openExportSelection = () => openSheet({ scope: 'selection' });
