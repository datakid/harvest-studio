const K = 'config/known-icons/';
const A = 'app/icons/';
const V = '.vercel.app';
const N = '.netlify.app';

export const ICONS = {
  ['slippery-form-2-2' + V]: K + 'ledger-form--tally.png',
  ['slippery-form' + V]: K + 'ledger-form--folio.png',
  ['datakid-github-io' + V]: A + 'ledger-alt.ico',
  ['decant-blush' + V]: K + 'decant.svg',
  ['lx-parser' + V]: K + 'parser.png',
  ['simpledashboard21' + N]: A + 'parser-alt.svg',
  ['desktop-ru4x' + V]: K + 'workspace--lite.png',
  ['searchbar-five-beta' + V]: A + 'drug-free.svg',
  ['lx-search-kappa' + V]: K + 'drug-list--full.png',
  ['ag-search' + V]: A + 'drug-list-alt.svg',
  ['newlist-eta' + V]: K + 'paid-calculator--calc.png',
  ['460-prices' + V]: K + 'paid-calculator--daleel.png',
  ['strong-snickerdoodle-02a92f' + N]: K + 'protocols.ico',
  ['lx-index' + V]: K + 'index-builder.png',
  ['daftar-psi-two' + V]: K + 'dafter--dafter.png',
  ['meterial-tau' + V]: A + 'materia.svg',
  ['lx-id' + V]: K + 'id-dates--id.png',
  ['contact-flow-web-orpin' + V]: K + 'id-dates--contacts.png',
  ['roi-calc-express' + V]: K + 'roi--express.png',
  ['roi-calculator-eight-omega' + V]: K + 'roi--full.png',
  ['roi-calc-lite' + V]: A + 'roi-lite.svg',
  ['survival-mirror' + V]: K + 'survival-mirror.png',
  ['m-izan' + V]: K + 'qisma-mizan--express.png',
  ['shareholders-coral' + V]: K + 'qisma-mizan--full.png',
  ['perfect-cell-tau' + V]: K + 'solver--main.png',
  ['solver-clone' + V]: K + 'solver--alt.png',
  ['pattern-recognition-sooty' + V]: A + 'veritas.svg',
  ['icleaner-woad' + V]: A + 'icleaner.svg',
  ['icleaner-lite' + V]: A + 'icleaner-lite.svg',
  ['plan-maker-tan' + V]: K + 'plan-maker--full.png',
  ['alt-plan-maker' + V]: A + 'codence.svg',
  ['rushed-plan' + V]: K + 'plan-maker--express.png',
  ['rushed-plan-lite' + V]: A + 'mishwar-lite.svg',
  ['facilities-demo-tau' + V]: K + 'criteria-builder--meridian.png',
  ['ranking-builder-demo' + V]: K + 'criteria-builder--rubric.png',
  ['waymark-hazel' + V]: A + 'waymark.svg',
  ['tacit-web-lake' + V]: A + 'tacit.svg',
  ['harvest-studio-phi' + V]: A + 'harvest.svg',
  ['linkexpress2' + V]: A + 'linkbench.svg',
  ['power-query-manager' + V]: K + 'quoin--quoin.png',
  ['quion-launcher' + V]: A + 'quion.svg',
  ['seam-pink' + V]: A + 'seam.svg',
  ['randomizer-lite' + V]: A + 'randomizer-lite.svg',
  ['randomizer-tawny-mu' + V]: A + 'randomizer-full.svg',
  ['typing-practice-wine-eta' + V]: A + 'tarq.svg',
  ['platen-five' + V]: K + 'platen.png',
  ['reaction-time-lite' + V]: A + 'reaction-lite.svg',
  ['reaction-time-lovat-mu' + V]: A + 'reaction.svg',
  ['gitlink-gilt' + V]: A + 'gitlink.svg',
  ['gitlift-five' + V]: A + 'gitlift.svg',
  ['gitpush-eight' + V]: A + 'gitpush.png',
  ['one-api-umber-zeta' + V]: A + 'one-api.svg',
  ['vercraft' + V]: A + 'vercraft.svg',
  ['bitshelf-bice' + V]: A + 'bitshelf.svg',
  ['zombiedash' + V]: A + 'zombiedash.svg',
  ['to-do-cyan-theta' + V]: K + 'to-do.png',
  ['entity-tracker-pi' + V]: K + 'entity-tracker.png',
  ['entity-viewer' + V]: A + 'entity-alt.svg',
  ['pillbug' + V]: K + 'pharmacy-tools--pillbug.png',
  ['bugvert' + V]: A + 'bugvert.svg',
  ['duckbench2' + V]: K + 'prep--prep.png',
  ['polars-desktop-demo' + V]: K + 'prep--floe.png',
  ['duckbench' + V]: A + 'duckbench.svg',
  ['data-cleaner-coral' + V]: K + 'text-tools--weft.png',
  ['text-tools-kohl' + V]: K + 'text-tools--text.png',
  ['draw-gold' + V]: K + 'draw--main.png',
  ['bloody-dashboard' + V]: A + 'bloody-dashboard.svg',
  ['static-store-fr76' + V]: A + 'store.svg',
  ['lawha-umber' + V]: A + 'lawha.svg',
  ['willowy-centaur-417620' + N]: A + 'thread.svg',
  ['visit-tracker-xi' + V]: A + 'adad.svg',
  ['simple-font-maker' + V]: A + 'font-maker.png',
  ['inkwell-lite' + V]: A + 'inkwell.svg',
  ['letters-kohl' + V]: A + 'letters.svg',
  ['msar-seven' + V]: A + 'masar.svg',
  ['bayan-mauve' + V]: A + 'bayan.svg',
  ['basic-cover' + V]: A + 'basic-cover.svg',
  ['alt-app-lanucher' + V]: K + 'alt.png'
};

const PIGMENT = { bone: 90, verdigris: 180, tyrian: 330, lapis: 255, madder: 25, orpiment: 80, indigo: 275, malachite: 155 };

export const iconFor = (url) => {
  try {
    return ICONS[new URL(url).hostname] || null;
  } catch {
    return null;
  }
};

const entry = (set, key, group, name, part, url, hue) => ({ id: set + ':' + key, key, set, group, name, part, url, hue, file: iconFor(url) });

export const readLauncher = (raw, hueOf) => ({
  groups: raw.categories.map((c) => ({ id: c.id, name: c.label })),
  icons: raw.categories.flatMap((c) =>
    c.apps.flatMap((a) => {
      const hue = hueOf(a.gradient ? a.gradient[0] : '#7fa08e');
      return a.variants ? a.variants.map((v) => entry('launcher', a.id + '--' + v.id, c.id, a.title, v.label, v.url, hue)) : [entry('launcher', a.id, c.id, a.title, null, a.url, hue)];
    })
  )
});

export const readFihrist = (raw) => ({
  groups: raw.groups.map((g) => ({ id: g.id, name: { en: g.en, ar: g.ar } })),
  icons: raw.tools.flatMap((t) => {
    const name = { en: t.en, ar: t.ar };
    const hue = PIGMENT[t.pigment] ?? 160;
    return t.variants ? t.variants.map((v) => entry('fihrist', t.id + '--' + v.id, t.group, name, { en: v.en, ar: v.ar }, v.url, hue)) : [entry('fihrist', t.id, t.group, name, null, t.url, hue)];
  })
});
