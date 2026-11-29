import { state } from '../store.js';
import { t } from '../i18n.js';
import { announce, toast } from '../ui/toast.js';
import { linkRows } from '../model.js';
import { linkCount, safeHref, urlList } from '../links.js';

export const copyText = async (text, done) => {
  try {
    await navigator.clipboard.writeText(text);
    announce(done);
    toast(done);
  } catch {
    toast(t('copyError'));
  }
};

export const copyUrls = (keys) => {
  const rows = linkRows(keys);
  const n = linkCount(rows);
  if (!n) {
    toast(t('noAddress'));
    return Promise.resolve();
  }
  return copyText(urlList(rows).join('\n'), t('copied') + ' · ' + n);
};

export const openSite = (key) => {
  const href = safeHref((state.items.get(key) || {}).url);
  if (href) window.open(href, '_blank', 'noopener,noreferrer');
};
