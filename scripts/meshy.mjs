// Generates 3D models with the Meshy API for entries in assets/models.json.
// Runs in GitHub Actions (needs the MESHY_API_KEY secret). Resumable: progress is kept in assets/meshy-state.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const KEY = process.env.MESHY_API_KEY;
if (!KEY) { console.log('::warning::MESHY_API_KEY is not set yet. Add it under Settings → Secrets and variables → Actions, then run this workflow again.'); process.exit(0); }
const API = 'https://api.meshy.ai/openapi/v2/text-to-3d';
const H = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const only = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);

const cfg = JSON.parse(readFileSync('assets/models.json', 'utf8'));
const statePath = 'assets/meshy-state.json';
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
const manPath = 'public/models/manifest.json';
mkdirSync('public/models', { recursive: true });
const manifest = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : { models: {} };
const saveAll = () => {
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
  writeFileSync(manPath, JSON.stringify(manifest, null, 2) + '\n');
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, url, body) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 429) { await sleep(10000 * (attempt + 1)); continue; }
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text.slice(0, 500)}`);
    return JSON.parse(text);
  }
  throw new Error('Rate limited too many times');
}

async function waitFor(id, label) {
  const t0 = Date.now();
  while (true) {
    const t = await api('GET', `${API}/${id}`);
    process.stdout.write(`  ${label}: ${t.status} ${t.progress ?? ''}%\n`);
    if (t.status === 'SUCCEEDED') return t;
    if (['FAILED', 'CANCELED', 'EXPIRED'].includes(t.status)) throw new Error(`${label} ${t.status}: ${JSON.stringify(t.task_error || {})}`);
    if (Date.now() - t0 > 25 * 60 * 1000) throw new Error(`${label} timed out`);
    await sleep(15000);
  }
}

let made = 0, failed = 0;
for (const m of cfg.models) {
  if (only.length && !only.includes(m.id)) continue;
  const ver = m.version || 1;
  const file = `${m.id}.glb`;
  if (manifest.models[m.id]?.version === ver && existsSync(`public/models/${file}`)) { console.log(`✓ ${m.id} already done`); continue; }
  console.log(`\n▶ ${m.id}`);
  const st = (state[m.id] && state[m.id].version === ver) ? state[m.id] : (state[m.id] = { version: ver });
  try {
    const prompt = `${m.prompt}. ${cfg.style}`.slice(0, 600);
    if (!st.preview) {
      const r = await api('POST', API, { mode: 'preview', prompt, should_remesh: true, topology: 'triangle', target_polycount: m.polycount || 30000 });
      st.preview = r.result; saveAll();
    }
    await waitFor(st.preview, 'shape');
    if (!st.refine) {
      const r = await api('POST', API, { mode: 'refine', preview_task_id: st.preview, enable_pbr: true, ...(m.texture_prompt ? { texture_prompt: m.texture_prompt } : {}) });
      st.refine = r.result; saveAll();
    }
    const done = await waitFor(st.refine, 'texture');
    const url = done.model_urls?.glb;
    if (!url) throw new Error('No GLB in result');
    const raw = `/tmp/${m.id}.raw.glb`;
    writeFileSync(raw, Buffer.from(await (await fetch(url)).arrayBuffer()));
    if (done.thumbnail_url) writeFileSync(`public/models/${m.id}.thumb.png`, Buffer.from(await (await fetch(done.thumbnail_url)).arrayBuffer()));
    // shrink for phones: meshopt geometry + 1024px WebP textures
    execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'optimize', raw, `public/models/${file}`, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '1024'], { stdio: 'inherit' });
    manifest.models[m.id] = { file, version: ver, footprint: m.footprint, keep: m.keep || [], rotY: m.rotY || 0 };
    saveAll(); made++;
    console.log(`✓ ${m.id} saved`);
  } catch (e) {
    failed++;
    console.error(`✗ ${m.id}: ${e.message}`);
  }
}
saveAll();
console.log(`\nDone: ${made} new model(s), ${failed} failed.`);
if (failed && !made) process.exit(1);
