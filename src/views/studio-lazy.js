import { t } from '../i18n.js';
import { toast } from '../ui/toast.js';

let chunk = null;

export const loadStudio = () =>
  (chunk ||= import('/studio-tools.js').catch((e) => {
    chunk = null;
    toast(t('exportError', { why: e.message }));
  }));

const call = (name, ...args) => loadStudio().then((m) => m && m[name](...args));

export const openDesignLogo = (rec) => call('designFor', rec);

export const openDesignSite = (entry, area) => call('designSite', entry, area);

export const openAllPresets = (options) => call('allPresets', options);

export const mountLogoEditor = (host, draft, submit) => call('logoEditor', host, draft, submit);
