export const safeHref = (value) => {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
};

export const clip = (text, max = 200) => {
  const s = String(text ?? '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

export const urlList = (rows) => [...new Set(rows.map((r) => r.url).filter(Boolean))];

export const linkCount = (rows) => urlList(rows).length;
