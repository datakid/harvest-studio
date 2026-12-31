import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { writeKnownHosts } from './known-hosts.mjs';
import { WASM_FILES } from '../core/runtime.js';
import { buildTargets, extrasToTargets, mergeTargets, urlIdentity } from '../core/targets.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const copy = (from, to = from) => fs.cp(path.join(root, from), path.join(dist, to), { recursive: true });

await fs.rm(dist, { recursive: true, force: true });
await fs.mkdir(path.join(dist, 'config'), { recursive: true });
for (const name of await fs.readdir(path.join(root, 'public'))) if (name !== 'boot.js') await copy('public/' + name, name);
await copy('index.html');
await copy('app');
await copy('config/catalogue.json');
await copy('config/fihrist.json');
await copy('config/known-icons');
await copy('config/extras.json');
await copy('config/source-pins.json', 'source-pins.json');

const coreDir = path.join(root, 'core');
const coreRequire = createRequire(path.join(coreDir, 'index.js'));
await build({
  entryPoints: { 'launcher-worker': path.join(root, 'launcher/worker.js'), 'launcher-targets': path.join(coreDir, 'targets.js') },
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  minify: true,
  legalComments: 'none',
  alias: { 'wasm-feature-detect': path.join(root, 'launcher/wasm-feature-detect.js') },
  loader: { '.wasm': 'empty' },
  external: ['node:*'],
  nodePaths: [path.join(coreDir, 'node_modules'), path.join(root, 'node_modules')],
  logLevel: 'warning'
});
await fs.mkdir(path.join(dist, 'wasm'));
for (const [id, spec] of Object.entries(WASM_FILES)) await fs.copyFile(coreRequire.resolve(spec), path.join(dist, 'wasm', id + '.wasm'));
await fs.mkdir(path.join(dist, 'fonts'), { recursive: true });
await fs.copyFile(createRequire(path.join(root, 'package.json')).resolve('@expo-google-fonts/readex-pro/400Regular/ReadexPro_400Regular.ttf'), path.join(dist, 'fonts', 'readex-pro-text.ttf'));

const index = {};
for (const file of (await fs.readdir(path.join(root, 'config', 'known-icons'))).sort()) index[file.replace(/\.[a-z0-9]+$/, '')] = file;
await copy('config/known-icons', 'known');
await fs.writeFile(path.join(dist, 'known', 'index.json'), JSON.stringify(index));
const read = async (name) => JSON.parse(await fs.readFile(path.join(root, 'config', name), 'utf8'));
const byUrl = {};
for (const t of mergeTargets(buildTargets(await read('catalogue.json')), extrasToTargets(await read('extras.json')))) {
  const id = urlIdentity(t.url);
  if (id && index[t.key]) byUrl[id] = index[t.key];
}
await fs.writeFile(path.join(dist, 'known', 'urls.json'), JSON.stringify(byUrl));
await build({
  entryPoints: [path.join(root, 'app', 'main.js')],
  outfile: path.join(dist, 'app', 'main.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  external: ['/launcher-targets.js'],
  logLevel: 'warning'
});
await writeKnownHosts(root);
console.log('built', (await fs.readdir(dist)).join(' '));
