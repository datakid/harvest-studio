import { urlList } from './links.js';

const FILES = {
  urls: { ext: 'txt', type: 'text/plain;charset=utf-8' },
  csv: { ext: 'csv', type: 'text/csv;charset=utf-8' },
  json: { ext: 'json', type: 'application/json;charset=utf-8' }
};

const cell = (value) => {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

const csv = (rows) =>
  [['key', 'name', 'url', 'group', 'status', 'icon_source', 'icon_url'], ...rows.map((r) => [r.key, r.name, r.url || '', r.group || '', r.status || '', r.source ? r.source.type : '', r.source ? r.source.href || '' : ''])]
    .map((line) => line.map(cell).join(','))
    .join('\r\n');

const json = (rows) =>
  JSON.stringify(
    {
      apps: rows.map((r) => ({
        key: r.key,
        name: r.name,
        url: r.url || null,
        ...(r.group ? { group: r.group } : {}),
        ...(r.source ? { source: { type: r.source.type, href: r.source.href || null } } : {})
      }))
    },
    null,
    2
  );

export const linkText = (rows, format = 'urls') => (format === 'csv' ? csv(rows) : format === 'json' ? json(rows) : urlList(rows).join('\n'));

export const linkFile = (rows, format = 'urls') => {
  const kind = FILES[format] ? format : 'urls';
  const text = linkText(rows, kind);
  return { text: kind === 'csv' ? '\uFEFF' + text : text, ext: FILES[kind].ext, type: FILES[kind].type };
};
