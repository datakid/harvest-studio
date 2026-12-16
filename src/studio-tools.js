import { studioKit } from '/app.js';

const { state, h, icon, t, sheet, parseUrls, addFiles, startHarvest, replaceImage, setCards } = studioKit;

const DESIGNS = {
  Orbit: '<g fill="none" stroke="currentColor" stroke-width="8"><ellipse cx="50" cy="50" rx="43" ry="17" transform="rotate(-38 50 50)"/><ellipse cx="50" cy="50" rx="43" ry="17" transform="rotate(38 50 50)"/></g>',
  Fold: '<path d="M4 85 37 15h24L28 85zM49 85l21-46 26 46H72l-2-5-2 5z"/>',
  Pulse: '<path d="M8 54h17l13-34 22 60 14-36h18" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="12" fill="none"/>',
  Bloom: Array.from({ length: 8 }, (_, i) => '<ellipse cx="50" cy="24" rx="9" ry="20" transform="rotate(' + 45 * i + ' 50 50)"/>').join(''),
  Arc: '<path d="M7 90V49a43 43 0 0 1 86 0v41H75V49a25 25 0 0 0-50 0v41zm26 0V49a17 17 0 0 1 34 0v41H50V49l-1 41z"/>',
  Spark: '<path d="M50 2Q55 45 98 50 55 55 50 98 45 55 2 50 45 45 50 2Z"/>',
  Signal: '<g transform="skewX(-12) translate(10 0)"><rect x="11" y="49" width="21" height="41" rx="8"/><rect x="39" y="28" width="21" height="62" rx="8"/><rect x="67" y="7" width="21" height="83" rx="8"/></g>',
  Initials: ''
};

const HEX = /^#[\da-f]{6}$/i;
const safe = (s) => s.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 36);

export const logoSvg = (data, shape = data.shape, mini = false) => {
  const body = DESIGNS[shape] || '<text x="50" y="72" text-anchor="middle" font-family="Readex Pro" font-size="61" font-weight="700">' + (safe(data.name).trim().slice(0, 2).toUpperCase() || 'A') + '</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512" color="' + data.color + '" fill="' + data.color + '"><g transform="translate(50 50) rotate(' + (mini ? 0 : data.angle) + ') scale(' + (mini ? 1 : data.scale / 100) + ') translate(-50 -50)">' + body + '</g></svg>';
};

export const logoFile = (data) => new File([logoSvg(data)], (safe(data.name).trim() || 'logo') + '.svg', { type: 'image/svg+xml' });

export const logoEditor = (host, data, submit, { replace = false } = {}) => {
  data.name ||= 'Nova';
  data.shape ||= 'Orbit';
  data.angle ??= 0;
  data.scale ??= 92;
  if (!HEX.test(data.color || '')) data.color = '#147557';
  const preview = h('div', { class: 'logo-preview', 'aria-hidden': 'true' });
  const name = h('input', { type: 'text', maxLength: 36, 'aria-label': t('logoName'), value: data.name });
  const colour = h('input', { type: 'color', 'aria-label': t('logoColor'), value: data.color });
  const angle = h('input', { type: 'range', min: -180, max: 180, step: 5, value: data.angle });
  const scale = h('input', { type: 'range', min: 36, max: 100, value: data.scale });
  const designs = h('div', { class: 'logo-designs' });
  const draw = () => {
    Object.assign(data, { name: name.value, color: colour.value, angle: +angle.value, scale: +scale.value });
    preview.innerHTML = logoSvg(data);
    for (const b of designs.children) {
      b.setAttribute('aria-pressed', String(b.title === data.shape));
      b.innerHTML = logoSvg(data, b.title, true);
    }
  };
  for (const shape of Object.keys(DESIGNS)) {
    designs.append(h('button', { type: 'button', title: shape, 'aria-label': shape, onClick: () => { data.shape = shape; draw(); } }));
  }
  const download = () => {
    const file = logoFile(data);
    const a = h('a', { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 15000);
  };
  const form = h(
    'div',
    { class: 'logo-form', onInput: draw },
    preview,
    h(
      'div',
      { class: 'logo-controls' },
      h('div', { class: 'logo-name' }, name, colour),
      designs,
      h('label', null, t('logoRotate'), angle),
      h('label', null, t('logoSize'), scale)
    ),
    h(
      'footer',
      null,
      h('button', { class: 'btn small', type: 'button', onClick: download }, t('logoSvg')),
      h('button', { class: 'btn primary', type: 'button', onClick: () => submit(logoFile(data)) }, replace ? t('logoReplace') : t('logoOpen'), icon('arrow', { size: 16 }))
    )
  );
  host.append(form);
  draw();
  return form;
};

const GROUPS = [
  ['groupDesign', ['figma.com', 'framer.com', 'dribbble.com', 'linear.app']],
  ['groupDev', ['github.com', 'gitlab.com', 'docker.com', 'vercel.com', 'cloudflare.com']],
  ['groupWork', ['notion.so', 'slack.com', 'linear.app', 'figma.com', 'github.com']],
  ['groupMedia', ['spotify.com', 'youtube.com', 'vimeo.com', 'soundcloud.com']],
  ['groupSocial', ['reddit.com', 'instagram.com', 'facebook.com', 'x.com', 'discord.com']]
];

export const designFor = (rec) => sheet({
  id: 'design-logo',
  title: t('designReplace'),
  build: (api) => {
    const host = h('div', { class: 'sheet-section' });
    api.body.append(api.head(t('designReplace')), host);
    logoEditor(host, { name: rec.name, color: rec.tint && rec.tint[0] }, async (file) => {
      api.close();
      await replaceImage(rec, file);
    }, { replace: true });
  }
});

export const designSite = (entry, area) => {
  if (!entry) return;
  const host = new URL(entry.url).hostname;
  sheet({
    id: 'design-site-sheet',
    title: t('logoFor', { name: host }),
    build: (api) => {
      const body = h('div', { class: 'sheet-section' });
      api.body.append(api.head(t('logoFor', { name: host })), body);
      logoEditor(body, { name: host.replace(/^www\./, '').split('.')[0] }, async (file) => {
        api.close();
        file.studioSite = entry.url;
        area.value = state.pending.urlText = '';
        await addFiles([file]);
        await startHarvest();
      });
    }
  });
};

export const allPresets = ({ addSites, card }) => sheet({
  id: 'presets-sheet',
  title: t('allPresetsTitle'),
  build: (api) => {
    const list = h('div', { class: 'preset-list' }, setCards(false, api.close), GROUPS.map(([key, sites]) => card('grid', t(key), sites.length, { onClick: () => {
      api.close();
      addSites(sites);
    } })));
    api.body.append(api.head(t('allPresetsTitle')), h('div', { class: 'sheet-section' }, list));
  }
});
