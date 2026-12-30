import { save } from './export.js';
import { t } from './text.js';

const SEED = '1f2e3d4c';
const NAME = 'launcher-icons.zip';

export const client = () => {
  const worker = new Worker('/launcher-worker.js', { type: 'module' });
  const jobs = new Map();
  let ticket = 0;
  const drop = (why) => {
    for (const job of jobs.values()) job.reject(new Error(why));
    jobs.clear();
  };
  worker.onmessage = ({ data }) => {
    const job = jobs.get(data.id);
    if (!job) return;
    if (!data.done) return job.progress(data.progress);
    jobs.delete(data.id);
    data.error ? job.reject(new Error(data.error)) : job.resolve(data.value);
  };
  worker.onerror = () => drop('the builder did not start');
  return {
    call: (type, payload, progress = () => {}) =>
      new Promise((resolve, reject) => {
        jobs.set(++ticket, { resolve, reject, progress });
        worker.postMessage({ id: ticket, type, payload });
      }),
    stop: () => {
      drop('stopped');
      worker.terminate();
    }
  };
};

const json = async (name) => {
  const r = await fetch('/config/' + name);
  if (!r.ok) throw new Error(name + ' did not load');
  return r.json();
};

const make = async (worker, target, token, previous, progress) => {
  const { buildTargets, extrasToTargets, mergeTargets } = await import('/launcher-targets.js');
  const targets = mergeTargets(buildTargets(await json('catalogue.json')), extrasToTargets(await json('extras.json')));
  const done = new Set();
  progress(0, targets.length);
  await worker.call('configure', { wasmBase: '/wasm/', settings: { proxyUrl: '/api/fetch', proxyToken: token } });
  return worker.call('launcher', { targets, target, previous }, (e) => progress(done.add(e.key).size, targets.length));
};

let held = null;

export const launcherPanel = (h, { token, start, remember }) => {
  let target = start === 'v4' ? 'v4' : 'v3';
  let worker = null;
  const seg = h('div', { className: 'seg', role: 'group', 'aria-label': t('contract') });
  const go = h('button', { type: 'button', className: 'soft', id: 'launcherGo' }, t('launcherGo'));
  const report = h('div', { className: 'report', role: 'status' });
  const current = h('div', { className: 'current' });
  const say = (...lines) => report.replaceChildren(...lines.filter(Boolean).map((text) => h('p', { className: 'hint' }, text)));
  const picker = h('input', { type: 'file', id: 'launcherFiles', multiple: true, hidden: true, accept: '.zip,.json,.webp,.svg' });
  const draw = () => {
    seg.replaceChildren(
      ...['v3', 'v4'].map((v) =>
        h('button', { type: 'button', 'aria-pressed': String(v === target), disabled: !!worker, onclick: () => ((target = v), remember(v), say(), draw()) }, v)
      )
    );
    current.replaceChildren(
      h('p', { className: 'hint' }, held ? t('setHeld', { n: held.icons, k: held.locked }) : t('setHint')),
      h('button', { type: 'button', className: 'soft', id: 'launcherSet', disabled: !!worker, onclick: () => (held ? ((held = null), say(), draw()) : picker.click()) }, t(held ? 'setDrop' : 'setOpen'))
    );
  };
  picker.addEventListener('change', async () => {
    const reader = client();
    try {
      const files = {};
      for (const file of picker.files) files[file.name] = new Uint8Array(await file.arrayBuffer());
      held = { ...(await reader.call('inspect', { files })), files };
      say();
    } catch (e) {
      say(t('setBad', { why: e.message }));
    }
    reader.stop();
    picker.value = '';
    draw();
  });
  const stop = () => {
    if (worker) worker.stop();
    worker = null;
    go.textContent = t('launcherGo');
    draw();
  };
  go.addEventListener('click', async () => {
    if (worker) return stop(), say();
    const mine = (worker = client());
    go.textContent = t('cancel');
    draw();
    try {
      const r = await make(mine, target, token, held && held.files, (a, b) => say(t('working', { a, b })));
      if (worker !== mine) return;
      if (!r.gate.ok) say(t('launcherGate'), ...r.gate.failures.map((f) => f.message));
      else {
        save(new Blob([r.zip], { type: 'application/zip' }), NAME);
        say(t('launcherDone', { name: NAME, n: r.count }), r.stale ? t('launcherStale', { n: r.stale }) : '', r.copies ? t('launcherCopies', { n: r.copies }) : '', r.lost.length ? t('launcherLost', { list: r.lost.join(', ') }) : '');
      }
    } catch (e) {
      if (worker !== mine) return;
      say(t('launcherFail', { why: e.message }));
    }
    stop();
  });
  draw();
  return { el: h('section', { className: 'launcher' }, h('h3', {}, t('launcher')), h('p', { className: 'hint' }, t('launcherNote')), current, picker, seg, go, report), stop };
};
