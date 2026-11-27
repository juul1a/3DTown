import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { makeTextures } from './textures.js';
import { buildTerrain, buildSky, buildGrass, buildTrees, buildRocks, buildFlowers, buildWater, buildParticles, wind } from './world.js';
import { buildVillage, buildSmoke } from './buildings.js';
import { heightAt, SITES } from './layout.js';
import { createGame, ICONS, ITEMS } from './game.js';
import { createAudio } from './audio.js';
import { loadModels } from './models.js';
import { clamp, lerp, smoothstep } from './noise.js';

const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------ settings
const coarse = matchMedia('(pointer: coarse)').matches;
const settings = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem('meadowvale-settings') || '{}'); } catch (e) { s = {}; }
  return { quality: s.quality || (coarse ? 'medium' : 'high'), time: s.time || 'live' };
})();
const saveSettings = () => { try { localStorage.setItem('meadowvale-settings', JSON.stringify(settings)); } catch (e) { /* ignore */ } };
const Q = {
  low:    { grass: 16000, flowers: 900,  shadow: 1024, dpr: 1,   bloom: false, fxaa: false },
  medium: { grass: 38000, flowers: 1800, shadow: 2048, dpr: 1.5, bloom: true,  fxaa: true },
  high:   { grass: 70000, flowers: 2800, shadow: 2048, dpr: 2,   bloom: true,  fxaa: true },
}[settings.quality] || {};

// ------------------------------------------------------------ renderer
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.7;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 12000);

const tex = makeTextures();
const terrain = buildTerrain(scene);
const sky = buildSky(scene, renderer, tex);
sky.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
buildGrass(scene, Q.grass);
const trees = buildTrees(scene, settings.quality);
buildRocks(scene);
buildFlowers(scene, Q.flowers);
const water = buildWater(scene);
const particles = buildParticles(scene, tex);
const village = buildVillage(scene, tex);
const bakeryEmitter = { pos: village.anim.bakery.chimney, active: false };
const smoke = buildSmoke(scene, tex, [bakeryEmitter, ...village.anim.smoke]);

// ------------------------------------------------------------ post-processing
const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
// keep the sun disc from flooding the bloom with extreme HDR values
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float m = max(c.r, max(c.g, c.b)); c.rgb *= min(1.0, 5.0 / max(m, 1e-4)); gl_FragColor = c; }`,
}));
let bloom = null;
if (Q.bloom) { bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.2, 0.5, 1.4); composer.addPass(bloom); }
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.32 }, uSat: { value: 1.16 }, uWarm: { value: 0.5 }, uNight: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uVig; uniform float uSat; uniform float uWarm; uniform float uNight; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      // cool shadows, warm highlights (painterly split-tone)
      vec3 shadowTint = mix(vec3(0.96, 0.99, 1.06), vec3(0.85, 0.92, 1.12), uNight);
      vec3 hiTint = mix(vec3(1.0), vec3(1.05, 1.0, 0.92), uWarm);
      c.rgb *= mix(shadowTint, hiTint, smoothstep(0.05, 0.75, l));
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.22);
      // soft lift so blacks feel airy
      c.rgb = c.rgb * 0.97 + 0.018;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVig * smoothstep(0.25, 0.85, length(d * vec2(1.1, 1.0)) * 1.25);
      gl_FragColor = c;
    }`,
});
composer.addPass(grade);
let fxaa = null;
if (Q.fxaa) { fxaa = new FXAAPass(); composer.addPass(fxaa); }
const resize = () => {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 74 : 62;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  if (fxaa) fxaa.setSize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
};
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------ game + UI
const ui = { coins: $('#coins'), level: $('#level'), inv: $('#inv'), hint: $('#hint') };
const game = createGame(ui);
const audio = createAudio();
game.renderHUD();
if (coarse) document.body.classList.add('touch');

const toastBox = $('#toasts');
function toast(html, cls = '') {
  const el = document.createElement('div'); el.className = 'toast ' + cls; el.innerHTML = html;
  toastBox.appendChild(el);
  setTimeout(() => el.classList.add('out'), 1800);
  setTimeout(() => el.remove(), 2300);
}
game.on((type, d) => {
  if (type === 'gain') {
    toast(`<span class="ic">${ICONS[d.item === 'coin' ? 'coin' : d.item]}</span> +${d.n} ${d.item === 'coin' ? 'coins' : ITEMS[d.item].name}`);
    audio.sfx(d.item === 'coin' ? 'coin' : 'pop');
  } else if (type === 'levelup') {
    toast(`<span class="ic">${ICONS.star}</span> Level ${d}! ${d === 2 ? 'Cookies unlocked' : d === 3 ? 'Cake unlocked' : 'Your village grows'}`, 'big');
    audio.sfx('level');
  } else if (type === 'sfx') audio.sfx(d);
  else if (type === 'tut') { if (d < 7) setTimeout(() => toast('New goal: ' + $('#hint').textContent, 'goal'), 300); }
});

// panel (bottom sheet)
const panel = $('#panel'), panelBody = $('#panelBody'), panelTitle = $('#panelTitle'), panelSub = $('#panelSub');
let openId = null;
function openPanel(id) {
  const it = village.interact.find((i) => i.id === id); if (!it) return;
  openId = id; panelTitle.textContent = it.name; panel.classList.add('open'); panel.setAttribute('aria-hidden', 'false');
  renderPanel(); audio.sfx('open');
}
function closePanel() { openId = null; panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true'); }
function renderPanel() {
  if (!openId) return;
  panelSub.textContent = game.status(openId).line || '';
  const html = game.panelHTML(openId);
  if (panelBody._last !== html) { panelBody.innerHTML = html; panelBody._last = html; }
}
panelBody.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) { game.act(b); renderPanel(); syncWorld(true); } });
$('#panelClose').addEventListener('click', closePanel);

// settings sheet
const setSheet = $('#settings');
$('#btnSettings').addEventListener('click', () => { setSheet.classList.toggle('open'); refreshSettings(); });
function refreshSettings() {
  setSheet.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === settings.quality));
  setSheet.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === settings.time));
}
setSheet.addEventListener('click', (e) => {
  const q = e.target.closest('[data-q]'), t = e.target.closest('[data-t]');
  if (q && q.dataset.q !== settings.quality) { settings.quality = q.dataset.q; saveSettings(); location.reload(); }
  if (t) { settings.time = t.dataset.t; saveSettings(); refreshSettings(); if (t.dataset.t === 'live') timeOfDay = 0.69; }
  if (e.target.closest('#setClose')) setSheet.classList.remove('open');
  if (e.target.closest('#resetGame')) { const b = e.target.closest('#resetGame'); if (b.dataset.armed) { game.A.reset(); game.save(); game.renderHUD(); b.textContent = 'Farm reset'; syncWorld(true); } else { b.dataset.armed = 1; b.textContent = 'Tap again to confirm'; } }
});
$('#btnSound').addEventListener('click', () => { const m = audio.toggle(); $('#btnSound').classList.toggle('off', m); });

// labels
const labelBox = $('#labels');
for (const it of village.interact) {
  const el = document.createElement('button');
  el.className = 'label'; el.type = 'button';
  el.innerHTML = `<b>${it.name}</b><span class="st"></span><span class="bar"><i></i></span>`;
  el.addEventListener('click', () => openPanel(it.id));
  labelBox.appendChild(el); it.label = el;
}

// ------------------------------------------------------------ player & controls
const player = { x: 0, z: 17, yaw: 0, pitch: -0.04, vx: 0, vz: 0, bob: 0 };
let mode = 'walk', mapT = 0; // 0 = first person, 1 = map
const mapCam = { x: 0, z: 2, h: 78 };
const move = { x: 0, y: 0 }, keys = {};
let started = false;

const joy = $('#joy'), knob = $('#knob');
const touches = new Map();
function onDown(id, x, y, isMouse) {
  if (!started) return;
  const t = { x0: x, y0: y, x, y, t0: performance.now(), moved: 0 };
  if (mode === 'walk' && !isMouse && x < innerWidth * 0.45 && ![...touches.values()].some((v) => v.joy)) {
    t.joy = true; joy.style.left = x + 'px'; joy.style.top = y + 'px'; joy.classList.add('on');
  }
  touches.set(id, t);
}
function onMove(id, x, y) {
  const t = touches.get(id); if (!t) return;
  const dx = x - t.x, dy = y - t.y; t.moved += Math.abs(dx) + Math.abs(dy); t.x = x; t.y = y;
  if (t.joy) {
    let jx = x - t.x0, jy = y - t.y0; const L = Math.hypot(jx, jy), R = 52;
    if (L > R) { jx *= R / L; jy *= R / L; }
    knob.style.transform = `translate(${jx}px, ${jy}px)`;
    move.x = jx / R; move.y = -jy / R;
    if (L > 10) document.body.classList.add('moved');
    return;
  }
  if (mode === 'walk' && mapT < 0.01) {
    const k = t.mouse ? 0.0042 : 0.0058;
    player.yaw -= dx * k; player.pitch = clamp(player.pitch - dy * k, -1.25, 1.1);
  } else if (mode === 'map') {
    const pinch = [...touches.values()].filter((v) => !v.joy);
    if (pinch.length >= 2) return; // handled below
    const s = mapCam.h / innerHeight * 1.15;
    mapCam.x = clamp(mapCam.x - dx * s, -90, 90); mapCam.z = clamp(mapCam.z - dy * s, -90, 90);
  }
}
let pinchD = 0;
function pinchUpdate() {
  const p = [...touches.values()];
  if (mode !== 'map' || p.length < 2) { pinchD = 0; return; }
  const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  if (pinchD) mapCam.h = clamp(mapCam.h * (pinchD / d), 45, 230);
  pinchD = d;
}
function onUp(id, x, y) {
  const t = touches.get(id); if (!t) return;
  touches.delete(id);
  if (t.joy) { joy.classList.remove('on'); knob.style.transform = ''; move.x = move.y = 0; return; }
  if (t.moved < 12 && performance.now() - t.t0 < 400) tapAt(x, y);
}
canvas.addEventListener('touchstart', (e) => { e.preventDefault(); for (const c of e.changedTouches) onDown(c.identifier, c.clientX, c.clientY, false); }, { passive: false });
canvas.addEventListener('touchmove', (e) => { e.preventDefault(); for (const c of e.changedTouches) onMove(c.identifier, c.clientX, c.clientY); pinchUpdate(); }, { passive: false });
canvas.addEventListener('touchend', (e) => { e.preventDefault(); for (const c of e.changedTouches) onUp(c.identifier, c.clientX, c.clientY); pinchD = 0; }, { passive: false });
canvas.addEventListener('touchcancel', (e) => { for (const c of e.changedTouches) onUp(c.identifier, -1e4, -1e4); });
canvas.addEventListener('mousedown', (e) => { onDown('m', e.clientX, e.clientY, true); const t = touches.get('m'); if (t) t.mouse = true; });
addEventListener('mousemove', (e) => onMove('m', e.clientX, e.clientY));
addEventListener('mouseup', (e) => onUp('m', e.clientX, e.clientY));
canvas.addEventListener('wheel', (e) => { if (mode === 'map') mapCam.h = clamp(mapCam.h * (1 + e.deltaY * 0.001), 45, 230); }, { passive: true });
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyM') toggleMap();
  if (e.code === 'KeyE' && nearest) openPanel(nearest.id);
  if (e.code === 'Escape') closePanel();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function tapAt(x, y) {
  if (x < -1000) return;
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const objs = village.interact.map((i) => i.obj);
  const hit = ray.intersectObjects(objs, true)[0];
  if (hit) {
    let o = hit.object; while (o && !objs.includes(o)) o = o.parent;
    const it = village.interact.find((i) => i.obj === o);
    if (it && (mode === 'map' || hit.distance < 40)) openPanel(it.id);
  }
}

function toggleMap() {
  mode = mode === 'walk' ? 'map' : 'walk';
  $('#btnMap').classList.toggle('on', mode === 'map');
  $('#btnMap span').textContent = mode === 'map' ? 'Walk' : 'Map';
  document.body.classList.toggle('mapmode', mode === 'map');
  if (mode === 'map') { mapCam.x = clamp(player.x * 0.5, -60, 60); mapCam.z = clamp(player.z * 0.5 + 2, -60, 60); game.passMap(); game.renderHUD(); }
  audio.sfx('open');
}
$('#btnMap').addEventListener('click', toggleMap);
$('#btnUse').addEventListener('click', () => { if (nearest) openPanel(nearest.id); });

function collide(px, pz) {
  const pr = 0.45;
  for (const b of village.boxes) {
    const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
    let lx = (px - b.x) * c - (pz - b.z) * s, lz = (px - b.x) * s + (pz - b.z) * c;
    const ex = b.hw + pr, ez = b.hd + pr;
    if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
      const ox = ex - Math.abs(lx), oz = ez - Math.abs(lz);
      if (ox < oz) lx = Math.sign(lx) * ex; else lz = Math.sign(lz) * ez;
      const ci = Math.cos(b.rot), si = Math.sin(b.rot);
      px = b.x + lx * ci - lz * si; pz = b.z + lx * si + lz * ci;
    }
  }
  for (const t of trees.colliders) {
    const dx = px - t.x, dz = pz - t.z, d = Math.hypot(dx, dz), m = t.r + pr;
    if (d < m && d > 1e-4) { px = t.x + (dx / d) * m; pz = t.z + (dz / d) * m; }
  }
  const R = Math.hypot(px, pz), LIM = 115;
  if (R > LIM) { px *= LIM / R; pz *= LIM / R; }
  return [px, pz];
}

// ------------------------------------------------------------ world sync (game state -> 3D)
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
const green = new THREE.Color('#8fbf4c'), gold = new THREE.Color('#d9a93e');
function syncWorld(force) {
  const S = game.state, t = Date.now() / 1000, GT = game.consts.GROW_TIME;
  village.anim.field.plots.forEach((pl, i) => {
    const p = S.plots[i];
    let g = -1;
    if (p.owned && p.planted) g = Math.min(1, (t - p.planted) / GT);
    const qg = g < 0 ? -1 : Math.round(g * 40) / 40;
    if (!force && qg === pl.growth) return;
    pl.growth = qg;
    const base = pl.mesh.userData.base;
    base.forEach(([x, y, z, e, s], k) => {
      const h = qg < 0 ? 0.0001 : (0.12 + 0.88 * qg) * s;
      tmpQ.setFromEuler(e); tmpV.set(x, y, z); tmpS.set(s, h, s);
      tmpM.compose(tmpV, tmpQ, tmpS); pl.mesh.setMatrixAt(k, tmpM);
    });
    pl.mesh.instanceMatrix.needsUpdate = true;
    pl.mesh.visible = qg >= 0;
    pl.mat.color.copy(green).lerp(gold, qg >= 1 ? 1 : Math.max(0, qg - 0.6) * 1.6);
    pl.soil = pl.soil || pl.mesh.parent.children.find((c) => c.isMesh && !c.isInstancedMesh && Math.abs(c.position.x - pl.x) < 0.01 && Math.abs(c.position.z - pl.z) < 0.01);
    if (pl.soil) pl.soil.visible = p.owned;
  });
  // hens & eggs
  const { chickens, eggs } = village.anim.coop;
  chickens.forEach((c, i) => { c.visible = S.hens[i].owned; });
  const ready = S.hens.filter((h) => h.owned && h.fedAt && t - h.fedAt >= game.consts.LAY_TIME).length + Math.min(3, S.inv.egg > 0 ? 1 : 0);
  eggs.forEach((e, i) => { e.visible = i < ready; });
  // production
  const ms = game.status('mill'), bs = game.status('bakery');
  village.anim.mill.speed = ms.busy ? 1.6 : 0.25;
  bakeryEmitter.active = !!bs.busy;
}

// ------------------------------------------------------------ main loop
const clock = new THREE.Clock();
let elapsed = 0, timeOfDay = settings.time === 'live' ? 0.69 : 0.7, nearest = null, lastPanel = 0, lastSync = 0, millAngle = 0;
const fixedTimes = { golden: 0.715, noon: 0.5, night: 0.93, dawn: 0.265 };
const walkPos = new THREE.Vector3(), walkQuat = new THREE.Quaternion(), mapPos = new THREE.Vector3(), mapQuat = new THREE.Quaternion();
const eul = new THREE.Euler(0, 0, 0, 'YXZ'), look = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
let light = { day: 1, gold: 0.5 };
syncWorld(true);

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  wind.uTime.value = elapsed;

  // time of day
  if (settings.time === 'live') {
    const s = Math.sin((timeOfDay - 0.25) * Math.PI * 2);
    timeOfDay = (timeOfDay + dt / (30 * 60) * (s < -0.05 ? 4 : 1)) % 1;
  } else timeOfDay = lerp(timeOfDay, fixedTimes[settings.time], 1 - Math.exp(-dt * 1.5));
  light = sky.setTime(timeOfDay, { x: mode === 'map' ? mapCam.x : player.x, z: mode === 'map' ? mapCam.z : player.z });
  sky.update(dt);
  const night = 1 - light.day;
  village.M.glass.emissiveIntensity = 0.05 + night * 2.2;
  village.M.lantern.emissiveIntensity = 0.3 + night * 4.5;
  for (const L of village.anim.lights) L.intensity = night * 6;
  grade.uniforms.uWarm.value = light.gold * light.day;
  grade.uniforms.uNight.value = night;
  if (bloom) bloom.strength = 0.16 + night * 0.45 + light.gold * 0.08;
  water.material.uniforms.uSunDir.value.copy(sky.sunDir);
  water.material.uniforms.uSunColor.value.copy(sky.sun.color).multiplyScalar(light.day);
  water.material.uniforms.uSky.value.copy(scene.fog.color).lerp(sky.hemi.color, 0.4);
  water.material.uniforms.uFog.value.copy(scene.fog.color);
  water.material.uniforms.uFogDensity.value = scene.fog.density;

  // movement
  if (started && mode === 'walk') {
    let mx = move.x, my = move.y;
    if (keys.KeyW || keys.ArrowUp) my += 1; if (keys.KeyS || keys.ArrowDown) my -= 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1; if (keys.KeyD || keys.ArrowRight) mx += 1;
    if (!coarse) { if (keys.KeyQ) player.yaw += dt * 1.8; }
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    const speed = (keys.ShiftLeft || keys.ShiftRight ? 7.5 : 4.3);
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    const tx = (fx * my + rx * mx) * speed, tz = (fz * my + rz * mx) * speed;
    const k = 1 - Math.exp(-dt * 9);
    player.vx += (tx - player.vx) * k; player.vz += (tz - player.vz) * k;
    [player.x, player.z] = collide(player.x + player.vx * dt, player.z + player.vz * dt);
    const sp = Math.hypot(player.vx, player.vz);
    player.bob += dt * sp * 1.9;
  }
  const ground = heightAt(player.x, player.z);
  const bobAmt = Math.min(1, Math.hypot(player.vx, player.vz) / 4) * 0.045;
  walkPos.set(player.x, ground + 1.65 + Math.sin(player.bob * 2) * bobAmt, player.z);
  if (!started) { // gentle intro drift
    const a = elapsed * 0.04;
    walkPos.set(Math.sin(a) * 4, ground + 2.2, 17 + Math.cos(a) * 2);
    eul.set(-0.06, a * 0.25 + Math.sin(elapsed * 0.1) * 0.15, 0);
  } else eul.set(player.pitch, player.yaw, Math.sin(player.bob) * bobAmt * 0.15);
  walkQuat.setFromEuler(eul);

  // map camera
  mapT = clamp(mapT + (mode === 'map' ? dt : -dt) * 1.4, 0, 1);
  const e = mapT * mapT * (3 - 2 * mapT);
  if (mapT > 0) {
    mapPos.set(mapCam.x, mapCam.h, mapCam.z + mapCam.h * 0.62);
    look.lookAt(mapPos, new THREE.Vector3(mapCam.x, 0, mapCam.z), up);
    mapQuat.setFromRotationMatrix(look);
    camera.position.lerpVectors(walkPos, mapPos, e);
    camera.quaternion.slerpQuaternions(walkQuat, mapQuat, e);
  } else { camera.position.copy(walkPos); camera.quaternion.copy(walkQuat); }
  scene.fog.density = lerp(0.0036, 0.0012, e);

  // animate village
  millAngle += dt * (village.anim.mill.speed || 0.25);
  village.anim.mill.sails.rotation.z = millAngle;
  for (const c of village.anim.coop.chickens) {
    if (!c.visible) continue;
    const u = c.userData; const Y = village.anim.coop.yard;
    const dx = u.target.x - c.position.x, dz = u.target.y - c.position.z, d = Math.hypot(dx, dz);
    if (u.wait > 0) {
      u.wait -= dt;
      u.head.rotation.x = Math.max(0, Math.sin(elapsed * 6 + u.phase)) * 0.9; // pecking
      if (u.wait <= 0) u.target.set(Y.x + (Math.random() - 0.5) * (Y.w - 2.5), Y.z + (Math.random() - 0.5) * (Y.d - 2.5));
    } else if (d < 0.15) { u.wait = 1 + Math.random() * 4; }
    else {
      const sp = 0.9 * dt;
      c.position.x += (dx / d) * sp; c.position.z += (dz / d) * sp;
      const want = Math.atan2(dx, dz);
      let diff = want - c.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      c.rotation.y += diff * Math.min(1, dt * 8);
      u.head.rotation.x = 0;
      u.legs[0].rotation.x = Math.sin(elapsed * 14 + u.phase) * 0.6; u.legs[1].rotation.x = -u.legs[0].rotation.x;
      u.body.position.y = 0.32 + Math.abs(Math.sin(elapsed * 14 + u.phase)) * 0.03;
    }
    c.position.y = heightAt(c.position.x, c.position.z);
  }
  smoke.update(dt, elapsed);
  particles.update(elapsed, dt, camera.position, light);
  audio.update(light.day);

  // proximity + labels
  nearest = null; let nd = 1e9;
  if (mode === 'walk' && started) {
    for (const it of village.interact) {
      const d = Math.hypot(player.x - it.x, player.z - it.z);
      if (d < it.r && d < nd) { nd = d; nearest = it; }
    }
  }
  const useBtn = $('#btnUse');
  if (nearest && !openId) { useBtn.hidden = false; useBtn.querySelector('span').textContent = nearest.name; } else useBtn.hidden = true;
  const tut = game.tutTarget();
  for (const it of village.interact) {
    const el = it.label;
    tmpV.set(it.x, heightAt(it.x, it.z) + it.y * (0.75 + 0.25 * (1 - e)), it.z).project(camera);
    const dist = camera.position.distanceTo(new THREE.Vector3(it.x, 0, it.z));
    const show = started && tmpV.z < 1 && Math.abs(tmpV.x) < 1.15 && Math.abs(tmpV.y) < 1.2 && (mapT > 0.6 || (dist < 34 && dist > 3));
    el.classList.toggle('hide', !show);
    if (!show) continue;
    el.style.transform = `translate(${(tmpV.x * 0.5 + 0.5) * innerWidth}px, ${(-tmpV.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%) scale(${mapT > 0.6 ? 1 : clamp(18 / dist, 0.62, 1)})`;
    el.classList.toggle('full', mapT > 0.6);
    el.classList.toggle('goal', tut === it.id);
  }
  if (elapsed - lastSync > 0.25) {
    lastSync = elapsed;
    for (const it of village.interact) {
      const st = game.status(it.id);
      it.label.querySelector('.st').textContent = st.line || '';
      it.label.querySelector('.bar i').style.width = `${(st.pct || 0) * 100}%`;
      it.label.classList.toggle('ready', !!st.ready); it.label.classList.toggle('idle', !!st.idle); it.label.classList.toggle('busy', !!st.busy);
    }
    syncWorld(false);
  }
  if (openId && elapsed - lastPanel > 0.5) { lastPanel = elapsed; renderPanel(); }

  composer.render(dt);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ start
$('#start').addEventListener('click', () => {
  started = true; audio.start(); document.body.classList.add('playing');
  $('#intro').classList.add('gone');
  player.yaw = 0; player.pitch = -0.05;
  setTimeout(() => toast('Goal: ' + $('#hint').textContent, 'goal'), 900);
});
$('#loading').remove();
loadModels(village).then((ids) => { if (ids.length) console.log('Meshy models:', ids.join(', ')); });
requestAnimationFrame(frame);
window.__game = { game, camera, player, scene, setTime: (t) => { settings.time = 'live'; timeOfDay = t; }, toggleMap, openPanel, start: () => $('#start').click() };
