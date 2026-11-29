import { state } from '../store.js';
import { t } from '../i18n.js';
import { toast } from '../ui/toast.js';
import { selectOnly } from '../actions/select.js';

let chunk = null;

const load = () =>
  (chunk ||= import('/links-ui.js').catch((e) => {
    chunk = null;
    toast(t('exportError', { why: e.message }));
  }));

const call = (name, ...args) => load().then((m) => m && m[name](...args));

export const openLinks = (options) => call('openLinks', options);

export const exportMenu = (anchor) => call('exportMenu', anchor);

export const tileMenuAt = (event, cell, key) => {
  event.preventDefault();
  if (!state.sel.has(key)) selectOnly(key);
  return call('tileMenu', cell, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null);
};
