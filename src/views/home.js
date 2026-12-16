import { state, emit } from '../store.js';
import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { pendingCount, parseUrls } from '../inputs.js';
import { addFiles, harvestSets, startHarvest } from '../actions/harvest.js';
import { openDesignSite, openAllPresets, mountLogoEditor } from './studio-lazy.js';

const MODES = [['sites', 'modeSites', 'link'], ['files', 'modeFiles', 'folder'], ['json', 'modeJson', 'code'], ['logo', 'modeLogo', 'pen']];

let mode = 'sites';
let jsonText = '';
let seen = null;
const logoDraft = {};

const resetHome = () => {
  if (seen === state.pending) return;
  seen = state.pending;
  mode = 'sites';
  jsonText = '';
};

const singleUrl = (text) => {
  const v = text.trim();
  return Boolean(v) && !/[\s,;]/.test(v) && parseUrls(v).length === 1;
};

export const goLabel = () => {
  const n = pendingCount(state.pending);
  if (mode === 'json' && jsonText.trim()) return t('reviewJson');
  return n === 0 ? t('harvest') : t('harvestN', { n });
};

export const refreshHome = () => {
  const area = document.getElementById('urls');
  const n = pendingCount(state.pending);
  const label = document.getElementById('go-label');
  if (label) label.textContent = goLabel();
  const counts = document.getElementById('counts');
  if (counts) counts.textContent = n ? t(n === 1 ? 'sourceOne' : 'sourceMany', { n }) : '';
  const clear = document.getElementById('clear-pending');
  if (clear) clear.hidden = !n && !jsonText && !(area && area.value);
  const design = document.getElementById('design-site');
  if (design) design.hidden = mode !== 'sites' || !singleUrl(area ? area.value : state.pending.urlText);
};

const pasteInto = async (area) => {
  const field = document.getElementById('json-field') || area;
  field.focus();
  try {
    const text = await navigator.clipboard.readText();
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  } catch {
    const counts = document.getElementById('counts');
    if (counts) counts.textContent = t('clipboardBlocked');
  }
};

const submit = async (e) => {
  e.preventDefault();
  if (mode === 'json' && jsonText.trim()) {
    try {
      JSON.parse(jsonText);
    } catch {
      const counts = document.getElementById('counts');
      if (counts) counts.textContent = t('badJson');
      return;
    }
    const file = new File([jsonText], 'pasted.json', { type: 'application/json' });
    jsonText = '';
    mode = 'sites';
    await addFiles([file]);
    return;
  }
  if (mode === 'files' && !pendingCount(state.pending)) {
    document.getElementById('pick-files').click();
    return;
  }
  await startHarvest();
};

const logoSubmit = async (file) => {
  mode = 'sites';
  await addFiles([file]);
  await startHarvest();
};

const mountLogo = () => {
  const host = document.getElementById('logo-host');
  if (host && !host.firstChild) mountLogoEditor(host, logoDraft, logoSubmit).then(() => {
    const again = document.getElementById('logo-host');
    if (again && !again.firstChild && again !== host) mountLogoEditor(again, logoDraft, logoSubmit);
  });
};

const editorFor = (area) => {
  const editor = h('div', { class: 'editor' });
  if (mode === 'sites') editor.append(area);
  if (mode === 'files') {
    editor.append(h('div', { class: 'dropzone' }, t('dropHint'), h('button', { class: 'btn small', type: 'button', onClick: () => document.getElementById('pick-files').click() }, t('addFiles')), h('button', { class: 'btn small', type: 'button', onClick: () => document.getElementById('pick-folder').click() }, t('addFolder'))));
  }
  if (mode === 'json') {
    editor.append(
      h('textarea', { id: 'json-field', rows: 3, spellcheck: false, placeholder: t('jsonPlaceholder'), 'aria-label': t('modeJson'), value: jsonText, onInput: (e) => { jsonText = e.target.value; refreshHome(); } }),
      h('button', { class: 'btn small', type: 'button', onClick: () => document.getElementById('pick-files').click() }, t('uploadJson'))
    );
  }
  if (mode === 'logo') editor.append(h('div', { id: 'logo-host' }));
  return editor;
};

export const composer = ({ area, chips }) => {
  resetHome();
  const tabs = h('div', { class: 'methods' }, MODES.map(([id, key, symbol]) => h('button', { type: 'button', dataset: { mode: id }, 'aria-pressed': String(mode === id), onClick: () => { mode = id; emit('main'); setTimeout(() => (document.getElementById('urls') || document.getElementById('json-field'))?.focus(), 0); } }, icon(symbol, { size: 18 }), t(key))));
  const foot = mode === 'logo' ? null : h(
    'div',
    { class: 'compose-foot' },
    mode === 'files' ? null : h('button', { class: 'btn quiet small', type: 'button', id: 'paste-clip', onClick: () => pasteInto(area) }, icon('copy', { size: 16 }), t('pasteAction')),
    h('button', { class: 'btn quiet small', type: 'button', id: 'clear-pending', hidden: true, onClick: () => { Object.assign(state.pending, { urlText: '', files: [], jsons: [], bundle: { manifest: null, files: new Map() } }); jsonText = ''; state.error = null; emit('main'); } }, t('clearAction')),
    h('button', { class: 'btn quiet small', type: 'button', id: 'design-site', hidden: true, onClick: () => openDesignSite(parseUrls(area.value)[0], area) }, t('designForSite')),
    h('span', { id: 'counts', 'aria-live': 'polite' }),
    h('button', { class: 'btn primary pill harvest', id: 'go', type: 'submit' }, h('span', { id: 'go-label' }, goLabel()), icon('arrow', { size: 18 }))
  );
  const form = h('form', { class: 'composer intake-field', dataset: { view: mode }, onSubmit: submit }, tabs, h('div', { class: 'compose-body' }, editorFor(area), chips, foot));
  setTimeout(() => {
    refreshHome();
    mountLogo();
  }, 0);
  return form;
};

const SETS = [
  ['launcher', 'kindLauncher', 'layers', 'harvest-catalogue', () => state.catalogue && state.catalogue.count],
  ['fihrist', 'kindFihrist', 'book', 'harvest-fihrist', () => state.fihrist && state.fihrist.count],
  ['both', 'presetBoth', 'both', 'harvest-both', () => state.catalogue && state.fihrist && state.catalogue.count + state.fihrist.count]
];

export const card = (symbol, name, n, props) => h('button', { class: 'preset', type: 'button', ...props }, h('i', { 'aria-hidden': 'true' }, icon(symbol, { size: 22 })), h('span', null, name, h('small', null, t('projectIcons', { n }))), icon('next', { size: 16 }));

export const setCards = (ids, after) => SETS.filter(([, , , , count]) => count()).map(([which, key, symbol, id, count]) => card(symbol, t(key), count(), { id: ids ? id : null, onClick: () => { after && after(); harvestSets(which); } }));

const addSites = (sites) => {
  state.pending.urlText = [state.pending.urlText, ...sites].filter(Boolean).join('\n');
  mode = 'sites';
  emit('main');
  setTimeout(() => document.getElementById('urls')?.focus(), 0);
};

export const starter = () => {
  const cards = setCards(true);
  return h('section', { class: 'starter', 'aria-labelledby': 'starter-title' }, h('div', { class: 'starter-head' }, h('h2', { id: 'starter-title' }, t('quickStart')), h('button', { class: 'btn quiet small', type: 'button', id: 'all-presets', onClick: () => openAllPresets({ addSites, card }) }, t('allPresets'), icon('next', { size: 14 }))), cards.length ? h('div', { class: 'sets' }, cards) : null);
};

export const fan = () => h('div', { class: 'fan', 'aria-hidden': 'true', dir: 'ltr' }, ['notion', 'figma', 'github', 'slack', 'spotify'].map((name) => h('div', null, h('img', { src: 'marks/' + name + '.svg', alt: '', width: 45, height: 45 }))));
