import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeKnownHosts } from './known-hosts.mjs';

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
await writeKnownHosts(root);
console.log('built', (await fs.readdir(dist)).join(' '));
