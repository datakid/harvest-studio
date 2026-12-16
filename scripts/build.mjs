import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildTargets, extrasToTargets, mergeTargets, urlIdentity } from '../core/targets.js';
import { writeKnownHosts } from './known-hosts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dist = path.join(root, 'dist');
const coreDir = path.resolve(root, 'core');
const coreRequire = createRequire(path.join(coreDir, 'index.js'));
const studioRequire = createRequire(path.join(root, 'package.json'));

await fs.rm(dist, { recursive: true, force: true });
await fs.mkdir(path.join(dist, 'wasm'), { recursive: true });
await fs.mkdir(path.join(dist, 'fonts'), { recursive: true });

const coreResolve = {
  name: 'core-resolve',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.importer.startsWith(coreDir + path.sep) && !args.importer.includes('node_modules')) {
        try {
          return { path: coreRequire.resolve(args.path) };
        } catch {
          return null;
        }
      }
      return null;
    });
  }
};

const common = {
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  alias: { 'wasm-feature-detect': path.join(root, 'src/shims/wasm-feature-detect.js') },
  loader: { '.wasm': 'empty' },
  external: ['node:*'],
  define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [path.join(coreDir, 'node_modules'), path.join(root, 'node_modules')],
  plugins: [coreResolve],
  logLevel: 'warning'
};

await build({ ...common, external: ['node:*', '/search.js', '/palette.js', '/ar.js', '/links-ui.js', '/studio-tools.js'], entryPoints: { app: path.join(root, 'src/main.js'), worker: path.join(root, 'src/worker.js') }, outdir: dist });
await build({ ...common, external: ['node:*', '/app.js'], entryPoints: { search: path.join(root, 'src/search.js'), palette: path.join(root, 'src/palette.js'), ar: path.join(root, 'src/i18n-ar.js'), 'links-ui': path.join(root, 'src/links-ui.js'), 'studio-tools': path.join(root, 'src/studio-tools.js') }, outdir: dist });

const { WASM_FILES } = await import('../core/runtime.js');
for (const [id, spec] of Object.entries(WASM_FILES)) await fs.copyFile(coreRequire.resolve(spec), path.join(dist, 'wasm', id + '.wasm'));

const fontDir = path.dirname(studioRequire.resolve('@fontsource-variable/readex-pro/package.json'));
for (const sub of ['arabic', 'latin', 'latin-ext']) {
  await fs.copyFile(path.join(fontDir, 'files', 'readex-pro-' + sub + '-wght-normal.woff2'), path.join(dist, 'fonts', 'readex-pro-' + sub + '.woff2'));
}

await fs.copyFile(studioRequire.resolve('@expo-google-fonts/readex-pro/400Regular/ReadexPro_400Regular.ttf'), path.join(dist, 'fonts', 'readex-pro-text.ttf'));

await fs.mkdir(path.join(dist, 'known'), { recursive: true });
const knownIndex = {};
for (const f of (await fs.readdir(path.join(root, 'config', 'known-icons'))).sort()) {
  await fs.copyFile(path.join(root, 'config', 'known-icons', f), path.join(dist, 'known', f));
  knownIndex[f.replace(/\.[a-z0-9]+$/, '')] = f;
}
await fs.writeFile(path.join(dist, 'known', 'index.json'), JSON.stringify(knownIndex));
const shipped = JSON.parse(await fs.readFile(path.join(root, 'config', 'catalogue.json'), 'utf8'));
const shippedExtras = JSON.parse(await fs.readFile(path.join(root, 'config', 'extras.json'), 'utf8'));
const knownByUrl = {};
for (const t of mergeTargets(buildTargets(shipped), extrasToTargets(shippedExtras))) {
  const id = urlIdentity(t.url);
  if (id && knownIndex[t.key]) knownByUrl[id] = knownIndex[t.key];
}
await fs.writeFile(path.join(dist, 'known', 'urls.json'), JSON.stringify(knownByUrl));
await fs.mkdir(path.join(dist, 'marks'), { recursive: true });
for (const f of await fs.readdir(path.join(root, 'config', 'marks'))) await fs.copyFile(path.join(root, 'config', 'marks', f), path.join(dist, 'marks', f));
await fs.copyFile(path.join(root, 'config', 'catalogue.json'), path.join(dist, 'catalogue.json'));
await fs.copyFile(path.join(root, 'config', 'fihrist.json'), path.join(dist, 'fihrist.json'));
await fs.copyFile(path.join(root, 'config', 'extras.json'), path.join(dist, 'extras.json'));
await fs.copyFile(path.join(root, 'config', 'source-pins.json'), path.join(dist, 'source-pins.json'));
await writeKnownHosts(root);

let css = '';
for (const name of ['ui/fonts.css', 'ui/tokens.css', 'ui/components.css', 'ui/controls.css', 'views/views.css', 'views/home.css']) css += (await fs.readFile(path.join(root, 'src', name), 'utf8')) + '\n';
await fs.writeFile(path.join(dist, 'app.css'), css);
await fs.copyFile(path.join(root, 'src/index.html'), path.join(dist, 'index.html'));
for (const f of await fs.readdir(path.join(root, 'public'))) {
  const stat = await fs.stat(path.join(root, 'public', f));
  if (stat.isFile()) await fs.copyFile(path.join(root, 'public', f), path.join(dist, f));
}
console.log('built', (await fs.readdir(dist)).join(' '));
