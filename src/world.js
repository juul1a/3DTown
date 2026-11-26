import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, noise2, rng, smoothstep, clamp, lerp } from './noise.js';
import { heightAt, pathDist, pondDist, isBlocked, SITES, WATER_LEVEL } from './layout.js';

export const wind = { uTime: { value: 0 }, uWindAmp: { value: 1 } };

const WIND_GLSL = `
uniform float uTime;
uniform float uWindAmp;
vec2 windOffset(vec3 p, float t) {
  float gust = sin(t * 0.55 + p.x * 0.018 + p.z * 0.011) * 0.5 + 0.5;
  gust = gust * gust;
  float s = sin(t * 1.9 + p.x * 0.33 + p.z * 0.21) + 0.55 * sin(t * 3.3 + p.x * 0.71 - p.z * 0.53);
  return vec2(0.85, 0.45) * (s * 0.16 + gust * 0.55);
}
`;

// Adds world-space wind sway. heightExpr is GLSL using local `position`.
export function windify(mat, heightExpr, amp = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime;
    sh.uniforms.uWindAmp = wind.uWindAmp;
    sh.vertexShader = WIND_GLSL + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 wpos = modelMatrix * mvPosition;
      float hf = ${heightExpr};
      wpos.xz += windOffset(wpos.xyz, uTime) * hf * uWindAmp * ${amp.toFixed(3)};
      mvPosition = viewMatrix * wpos;
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  mat.customProgramCacheKey = () => 'wind' + heightExpr + amp;
  return mat;
}

const C = (h) => new THREE.Color(h);

// ---------------------------------------------------------------- terrain
export function buildTerrain(scene) {
  const size = 760, seg = 300;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const grassA = C('#5f9a35'), grassB = C('#86b43f'), dry = C('#b5ae55'), dirt = C('#9b7a55'),
    dirtDark = C('#7c5e40'), rock = C('#8d8a83'), snow = C('#eef1f4'), sand = C('#c9b588'), forest = C('#3f6e2c'),
    soil = C('#6b4a30');
  const c = new THREE.Color(), t = new THREE.Color();
  const F = SITES.field;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const n = fbm(x * 0.05, z * 0.05, 3);
    const n2 = fbm(x * 0.012 + 9, z * 0.012, 3);
    c.copy(grassA).lerp(grassB, clamp(0.5 + n * 0.9, 0, 1));
    c.lerp(dry, clamp(n2 * 1.4 - 0.15, 0, 0.55));
    const d = Math.hypot(x, z);
    c.lerp(forest, smoothstep(70, 160, d) * 0.6);
    // slopes / mountains
    const hm = smoothstep(25, 70, h);
    c.lerp(rock, hm * 0.85);
    c.lerp(snow, smoothstep(95, 125, h + n * 10));
    // paths & plaza
    const pd = pathDist(x, z) + noise2(x * 0.6, z * 0.6) * 0.35;
    const pathT = 1 - smoothstep(1.0, 2.0, pd);
    t.copy(dirt).lerp(dirtDark, clamp(0.5 + n * 1.5, 0, 1));
    c.lerp(t, pathT);
    const plaza = 1 - smoothstep(6.5, 8.5, d + noise2(x * 0.4, z * 0.4) * 0.8);
    c.lerp(dirt, plaza);
    // pond shore
    const pdd = pondDist(x, z);
    c.lerp(sand, (1 - smoothstep(-1, 1.6, pdd)) * 0.9);
    // tilled field
    if (Math.abs(x - F.x) < F.w / 2 + 0.8 && Math.abs(z - F.z) < F.d / 2 + 0.8) c.lerp(soil, 0.8);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  scene.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- sky + lighting
export function buildSky(scene, renderer, tex) {
  const sky = new Sky();
  sky.scale.setScalar(9000);
  const u = sky.material.uniforms;
  u.turbidity.value = 3.8; u.rayleigh.value = 1.25; u.mieCoefficient.value = 0.0028; u.mieDirectionalG.value = 0.8;
  scene.add(sky);

  // a second sky in its own scene to bake image-based lighting
  const envScene = new THREE.Scene();
  const envSky = new Sky(); envSky.scale.setScalar(9000);
  envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x5d6b33, 0.6);
  scene.add(hemi);

  scene.fog = new THREE.FogExp2(0xd8c7a8, 0.0052);

  // stars
  const sr = rng(99), sp = [];
  for (let i = 0; i < 1600; i++) {
    const th = sr() * Math.PI * 2, ph = Math.acos(sr() * 0.95);
    sp.push(Math.sin(ph) * Math.cos(th) * 3000, Math.cos(ph) * 3000, Math.sin(ph) * Math.sin(th) * 3000);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starMat = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(sg, starMat); scene.add(stars);

  // moon
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.soft, color: 0xdfe8ff, fog: false, transparent: true, depthWrite: false }));
  moon.scale.setScalar(140); scene.add(moon);

  // clouds
  const clouds = [];
  const cr = rng(42);
  for (let i = 0; i < 18; i++) {
    const m = new THREE.SpriteMaterial({ map: tex.cloud, transparent: true, depthWrite: false, fog: false, opacity: 0.85 });
    const s = new THREE.Sprite(m);
    const a = cr() * Math.PI * 2, r = 1100 + cr() * 900;
    s.position.set(Math.cos(a) * r, 220 + cr() * 260, Math.sin(a) * r);
    s.scale.set(700 + cr() * 600, 260 + cr() * 160, 1);
    s.userData.speed = 2 + cr() * 3;
    scene.add(s); clouds.push(s);
  }

  const sunDir = new THREE.Vector3();
  let lastEnvT = -1;
  const keys = {
    sunNight: C('#9db4ff'), sunLow: C('#ff8a3d'), sunGold: C('#ffc27a'), sunDay: C('#fff3e2'),
    fogNight: C('#141b2e'), fogLow: C('#e79a6b'), fogGold: C('#efcfa6'), fogDay: C('#c4d8ea'),
    hemiSkyNight: C('#4a5f9a'), hemiSkyGold: C('#ffd2a8'), hemiSkyDay: C('#bcd6ff'),
    hemiGround: C('#5d6b33'), hemiGroundNight: C('#1c2318'),
    cloudNight: C('#2a3350'), cloudLow: C('#ffb08a'), cloudDay: C('#ffffff'),
  };
  const tmp = new THREE.Color();

  function setTime(t, follow) {
    const phi = (t - 0.25) * Math.PI * 2;
    sunDir.set(Math.cos(phi), Math.sin(phi) * 0.92, 0.32).normalize();
    const s = sunDir.y;
    u.sunPosition.value.copy(sunDir);
    envSky.material.uniforms.sunPosition.value.copy(sunDir);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[k].value = u[k].value;

    const day = smoothstep(-0.08, 0.12, s);       // 0 night .. 1 day
    const gold = 1 - smoothstep(0.05, 0.45, s);    // warmth near horizon
    // sun light
    if (s > -0.02) {
      tmp.copy(keys.sunLow).lerp(keys.sunGold, smoothstep(0.0, 0.12, s)).lerp(keys.sunDay, smoothstep(0.15, 0.55, s));
      sun.color.copy(tmp);
      sun.intensity = lerp(0.0, 1, smoothstep(-0.02, 0.06, s)) * (2.4 + 1.6 * smoothstep(0.05, 0.5, s));
      sun.position.copy(sunDir).multiplyScalar(120);
    } else {
      // moonlight from the opposite side
      sun.color.copy(keys.sunNight);
      sun.intensity = 0.7 * smoothstep(-0.02, -0.2, s);
      sun.position.copy(sunDir).multiplyScalar(-120); sun.position.y = Math.abs(sun.position.y) + 40;
    }
    hemi.color.copy(keys.hemiSkyNight).lerp(keys.hemiSkyGold, day).lerp(keys.hemiSkyDay, day * (1 - gold));
    hemi.groundColor.copy(keys.hemiGroundNight).lerp(keys.hemiGround, day);
    hemi.intensity = lerp(0.7, 0.42, day);
    scene.fog.color.copy(keys.fogNight).lerp(keys.fogLow, day * smoothstep(0.35, 0.0, s))
      .lerp(keys.fogGold, day * smoothstep(0.02, 0.15, s)).lerp(keys.fogDay, day * smoothstep(0.15, 0.5, s));
    starMat.opacity = 1 - smoothstep(-0.15, 0.02, s);
    moon.position.copy(sunDir).multiplyScalar(-2500); moon.position.y = Math.abs(moon.position.y) + 300;
    moon.material.opacity = starMat.opacity;
    tmp.copy(keys.cloudNight).lerp(keys.cloudLow, day).lerp(keys.cloudDay, day * smoothstep(0.08, 0.45, s));
    for (const cl of clouds) cl.material.color.copy(tmp);
    renderer.toneMappingExposure = lerp(0.95, 0.5, day);

    if (follow) {
      // keep the shadow frustum around the viewer, snapped to texels to avoid shimmer
      const step = 90 / sun.shadow.mapSize.x;
      const fx = Math.round(follow.x / step) * step, fz = Math.round(follow.z / step) * step;
      sun.target.position.set(fx, 0, fz);
      sun.position.add(sun.target.position);
    }
    if (Math.abs(t - lastEnvT) > 0.004 || lastEnvT < 0) {
      lastEnvT = t;
      const rt = pmrem.fromScene(envScene, 0.04);
      if (envRT) envRT.dispose();
      envRT = rt;
      scene.environment = rt.texture;
      scene.environmentIntensity = lerp(0.25, 0.4, day);
    }
    return { day, gold, s };
  }

  function update(dt) {
    for (const cl of clouds) {
      const a = Math.atan2(cl.position.z, cl.position.x) + dt * cl.userData.speed * 0.0004;
      const r = Math.hypot(cl.position.x, cl.position.z);
      cl.position.x = Math.cos(a) * r; cl.position.z = Math.sin(a) * r;
    }
  }
  return { sky, sun, hemi, setTime, update, sunDir };
}

// ---------------------------------------------------------------- grass
function bladeGeometry() {
  const w = 0.065;
  const ys = [0, 0.42, 0.78, 1.0], ws = [w, w * 0.78, w * 0.42, 0];
  const p = [], col = [], nrm = [], idx = [];
  ys.forEach((y, i) => {
    const bend = y * y * 0.18;
    if (i < 3) { p.push(-ws[i] / 2, y, bend, ws[i] / 2, y, bend); }
    else p.push(0, y, bend);
  });
  const vcount = p.length / 3;
  for (let i = 0; i < vcount; i++) {
    const y = p[i * 3 + 1];
    const l = lerp(0.42, 1.12, y);
    col.push(l, l, l * 0.95);
    nrm.push(0, 1, 0.15);
  }
  idx.push(0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

export function buildGrass(scene, count) {
  const geo = bladeGeometry();
  const mat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), 'position.y * position.y', 1.0);
  const r = rng(5);
  const CH = 24; // chunk size
  const chunks = new Map();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const greenA = C('#4f8f2c'), greenB = C('#8cc04a'), yel = C('#c2bb52'), col = new THREE.Color();
  let placed = 0, tries = 0;
  const R = 100;
  while (placed < count && tries < count * 6) {
    tries++;
    const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * R;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad + 4;
    const d = Math.hypot(x, z);
    const keep = 1 - smoothstep(28, 100, d) * 0.88;
    if (r() > keep) continue;
    if (isBlocked(x, z, -0.6)) continue;
    const y = heightAt(x, z);
    if (y < WATER_LEVEL + 0.05) continue;
    const meadow = clamp(0.5 + fbm(x * 0.04 + 4, z * 0.04, 2) * 1.2, 0, 1);
    const pd = pathDist(x, z);
    const hgt = (0.24 + r() * 0.26 + meadow * 0.36) * smoothstep(1.4, 3.5, pd) + 0.12;
    p.set(x, y - 0.02, z);
    e.set((r() - 0.5) * 0.35, r() * Math.PI * 2, (r() - 0.5) * 0.35);
    q.setFromEuler(e);
    const ws = 0.8 + r() * 0.7;
    s.set(ws, hgt, ws);
    m.compose(p, q, s);
    const key = Math.floor(x / CH) + ',' + Math.floor(z / CH);
    if (!chunks.has(key)) chunks.set(key, { mats: [], cols: [] });
    const ch = chunks.get(key);
    ch.mats.push(m.clone());
    col.copy(greenA).lerp(greenB, clamp(0.5 + fbm(x * 0.07, z * 0.07, 2) * 1.3 + (r() - 0.5) * 0.3, 0, 1));
    col.lerp(yel, clamp(fbm(x * 0.015 + 9, z * 0.015, 3) * 1.4 - 0.1, 0, 0.5) + r() * 0.08);
    ch.cols.push(col.clone());
    placed++;
  }
  const group = new THREE.Group();
  for (const ch of chunks.values()) {
    const im = new THREE.InstancedMesh(geo, mat, ch.mats.length);
    ch.mats.forEach((mm, i) => { im.setMatrixAt(i, mm); im.setColorAt(i, ch.cols[i]); });
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  scene.add(group);
  return group;
}

// ---------------------------------------------------------------- trees, rocks, flowers
function canopyGeo(seed, kind) {
  const r = rng(seed);
  const parts = [];
  const center = new THREE.Vector3(0, kind === 'tall' ? 5.2 : 4.3, 0);
  const n = kind === 'tall' ? 6 : 5;
  for (let i = 0; i < n; i++) {
    const rad = kind === 'tall' ? 1.0 + r() * 0.6 : 1.25 + r() * 0.7;
    const g = new THREE.IcosahedronGeometry(rad, 2);
    const a = r() * Math.PI * 2, off = i === 0 ? 0 : 0.9 + r() * 0.5;
    const yOff = kind === 'tall' ? (i / n - 0.5) * 3.2 : (r() - 0.3) * 1.3;
    g.translate(Math.cos(a) * off, center.y + yOff, Math.sin(a) * off);
    parts.push(g);
  }
  const geo = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
  const pos = geo.attributes.position;
  const nrm = new Float32Array(pos.count * 3), col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = 1 + noise2(v.x * 1.3 + seed, v.y * 1.3 + v.z) * 0.12;
    v.sub(center).multiplyScalar(k).add(center);
    pos.setXYZ(i, v.x, v.y, v.z);
    const nn = v.clone().sub(center).normalize();
    nrm[i * 3] = nn.x; nrm[i * 3 + 1] = nn.y; nrm[i * 3 + 2] = nn.z;
    const l = lerp(0.5, 1.15, clamp((v.y - center.y + 2) / 4, 0, 1)) + noise2(v.x * 2, v.z * 2) * 0.06;
    col[i * 3] = l; col[i * 3 + 1] = l; col[i * 3 + 2] = l;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function pineGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.ConeGeometry(2.2 - i * 0.45, 2.6, 9, 1);
    g.translate(0, 2.4 + i * 1.35, 0);
    parts.push(g);
  }
  const geo = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const l = lerp(0.55, 1.1, clamp((y - 1) / 7, 0, 1));
    col[i * 3] = l; col[i * 3 + 1] = l; col[i * 3 + 2] = l;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildTrees(scene, quality) {
  const r = rng(77);
  const spots = [];
  const tryAdd = (x, z, kind, scale) => {
    if (isBlocked(x, z, 1.5)) return;
    const y = heightAt(x, z);
    if (y < WATER_LEVEL + 0.3 || y > 70) return;
    for (const s of spots) if ((s.x - x) ** 2 + (s.z - z) ** 2 < 10) return;
    spots.push({ x, y, z, kind, scale });
  };
  // hand-placed accents around the village
  [[-8, 12], [9, 9], [-21, -2], [6, -17], [-16, 25], [-26, 30], [3, 37], [-33, -12], [16, -40], [-20, -36], [36, -10], [36, 4], [-40, 22], [8, 48], [-30, 48]]
    .forEach(([x, z], i) => tryAdd(x, z, i % 3 === 0 ? 'tall' : 'round', 0.85 + r() * 0.35));
  const total = quality === 'low' ? 380 : quality === 'medium' ? 650 : 950;
  let tries = 0;
  while (spots.length < total && tries < total * 20) {
    tries++;
    const a = r() * Math.PI * 2, rad = 42 + Math.pow(r(), 0.7) * 230;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const dens = smoothstep(40, 90, rad) * (0.45 + 0.55 * clamp(fbm(x * 0.02, z * 0.02, 3) * 1.6 + 0.5, 0, 1));
    if (r() > dens) continue;
    const kind = rad > 120 && r() < 0.6 ? 'pine' : r() < 0.3 ? 'tall' : 'round';
    tryAdd(x, z, kind, 0.8 + r() * 0.7);
  }

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 4.2, 7, 1); trunkGeo.translate(0, 2.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6e5038, roughness: 1 });
  const leafMat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'max(position.y - 2.5, 0.0) * 0.06', 1);
  const pineMat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 'max(position.y - 2.0, 0.0) * 0.03', 1);
  const geos = { round: [canopyGeo(1, 'round'), canopyGeo(2, 'round')], tall: [canopyGeo(3, 'tall')], pine: [pineGeo()] };
  const leafCols = { round: ['#5e9b38', '#78ad3c', '#8fb83f', '#4f8a33', '#a6b843'], tall: ['#4c8a3a', '#6aa140', '#c9a63c'], pine: ['#2f5e34', '#3b6d3a', '#2c5730'] };

  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const buckets = new Map();
  for (const sp of spots) {
    const vi = Math.floor(r() * geos[sp.kind].length);
    const near = Math.hypot(sp.x, sp.z) < 75;
    const key = `${sp.kind}|${vi}|${near}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(sp);
  }
  const colliders = [];
  for (const [key, list] of buckets) {
    const [kind, vi, near] = key.split('|');
    const cg = geos[kind][+vi];
    const leaves = new THREE.InstancedMesh(cg, kind === 'pine' ? pineMat : leafMat, list.length);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    list.forEach((sp, i) => {
      q.setFromAxisAngle(up, r() * Math.PI * 2);
      s.setScalar(sp.scale);
      p.set(sp.x, sp.y - 0.15, sp.z);
      m.compose(p, q, s);
      leaves.setMatrixAt(i, m); trunks.setMatrixAt(i, m);
      const cl = leafCols[kind];
      leaves.setColorAt(i, C(cl[Math.floor(r() * cl.length)]).lerp(C('#ffffff'), r() * 0.08));
      if (near === 'true') colliders.push({ x: sp.x, z: sp.z, r: 0.5 * sp.scale });
    });
    const cast = near === 'true';
    leaves.castShadow = trunks.castShadow = cast;
    leaves.receiveShadow = trunks.receiveShadow = true;
    leaves.computeBoundingSphere(); trunks.computeBoundingSphere();
    group.add(leaves, trunks);
  }
  scene.add(group);
  return { group, colliders };
}

export function buildRocks(scene) {
  const r = rng(13);
  const g = new THREE.DodecahedronGeometry(1, 1);
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + noise2(v.x * 2, v.y * 2 + v.z) * 0.18);
    v.y *= 0.65;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.95, flatShading: true });
  const list = [];
  for (let i = 0; i < 400 && list.length < 60; i++) {
    const a = r() * Math.PI * 2, rad = 30 + r() * 130;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (isBlocked(x, z, 1)) continue;
    list.push([x, heightAt(x, z), z, 0.3 + r() * (rad > 60 ? 2.2 : 0.8)]);
  }
  // shore stones
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + r();
    const P = SITES.pond;
    const x = P.x + Math.cos(a) * (P.r + 1.2 + r() * 1.5), z = P.z + Math.sin(a) * (P.r + 1.2 + r() * 1.5);
    list.push([x, heightAt(x, z), z, 0.25 + r() * 0.5]);
  }
  const im = new THREE.InstancedMesh(g, mat, list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  list.forEach(([x, y, z, sc], i) => {
    q.setFromEuler(e.set(r() * 0.3, r() * 6, r() * 0.3));
    m.compose(new THREE.Vector3(x, y - sc * 0.15, z), q, new THREE.Vector3(sc * (0.8 + r() * 0.6), sc, sc * (0.8 + r() * 0.6)));
    im.setMatrixAt(i, m);
    im.setColorAt(i, C('#ffffff').lerp(C('#c9b99a'), r() * 0.5));
  });
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  scene.add(im);
  return im;
}

export function buildFlowers(scene, count) {
  const head = new THREE.IcosahedronGeometry(0.05, 1); head.scale(1, 0.6, 1);
  const mat = windify(new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: 0x000000 }), '0.35', 1);
  const r = rng(31);
  const palette = ['#ffffff', '#fff2a8', '#ffc0d6', '#c9b6ff', '#ffd27a', '#ffffff', '#ff8f8f'];
  const list = [];
  let tries = 0;
  while (list.length < count && tries < count * 10) {
    tries++;
    const a = r() * Math.PI * 2, rad = 6 + Math.sqrt(r()) * 80;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad + 4;
    if (fbm(x * 0.035 + 2, z * 0.035 - 5, 2) < 0.12) continue;
    if (isBlocked(x, z, 0)) continue;
    const y = heightAt(x, z);
    if (y < WATER_LEVEL + 0.2) continue;
    list.push([x, y + 0.32 + r() * 0.25, z, palette[Math.floor(r() * palette.length)]]);
  }
  const im = new THREE.InstancedMesh(head, mat, list.length);
  const m = new THREE.Matrix4();
  list.forEach(([x, y, z, c], i) => {
    const sc = 0.8 + r() * 0.8;
    m.makeScale(sc, sc, sc).setPosition(x, y, z);
    im.setMatrixAt(i, m); im.setColorAt(i, C(c));
  });
  im.computeBoundingSphere();
  scene.add(im);
  return im;
}

// ---------------------------------------------------------------- water
export function buildWater(scene) {
  const P = SITES.pond;
  const geo = new THREE.CircleGeometry(P.r * 1.35, 64);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: wind.uTime,
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: new THREE.Color('#9cc3e6') },
      uDeep: { value: new THREE.Color('#123a44') },
      uShallow: { value: new THREE.Color('#3a7f74') },
      uFog: { value: new THREE.Color() },
      uFogDensity: { value: 0.005 },
      uCenter: { value: new THREE.Vector2(P.x, P.z) },
      uR: { value: P.r },
    },
    vertexShader: `
      varying vec3 vW; varying float vDist;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSky; uniform vec3 uDeep; uniform vec3 uShallow;
      uniform vec3 uFog; uniform float uFogDensity; uniform vec2 uCenter; uniform float uR;
      varying vec3 vW; varying float vDist;
      float wave(vec2 p, vec2 d, float f, float s){ return sin(dot(p,d)*f + uTime*s); }
      void main(){
        vec2 p = vW.xz;
        vec2 g = vec2(0.0);
        vec2 dirs[4]; dirs[0]=normalize(vec2(1.0,0.3)); dirs[1]=normalize(vec2(-0.4,1.0)); dirs[2]=normalize(vec2(0.7,-0.8)); dirs[3]=normalize(vec2(-1.0,-0.2));
        float fr[4]; fr[0]=1.3; fr[1]=2.1; fr[2]=3.7; fr[3]=5.3;
        for(int i=0;i<4;i++){ g += dirs[i] * cos(dot(p,dirs[i])*fr[i] + uTime*(1.2+float(i)*0.6)) * (0.06/(1.0+float(i))); }
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        float r = length(p - uCenter) / uR;
        vec3 base = mix(uDeep, uShallow, smoothstep(0.35, 1.05, r));
        vec3 col = mix(base, uSky, 0.06 + fres * 0.55);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 220.0) * 6.0 + pow(max(dot(N, H), 0.0), 30.0) * 0.25;
        col += uSunColor * spec * step(0.0, uSunDir.y);
        float edge = smoothstep(0.92, 1.02, r);
        col = mix(col, vec3(0.95,0.93,0.85), edge * 0.35 * (0.6 + 0.4*sin(uTime*1.5 + r*40.0)));
        float alpha = mix(0.88, 0.0, smoothstep(1.02, 1.12, r));
        float fogF = 1.0 - exp(-uFogDensity*uFogDensity*vDist*vDist);
        col = mix(col, uFog, fogF);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(P.x, WATER_LEVEL, P.z);
  mesh.renderOrder = 2;
  scene.add(mesh);

  // lily pads and reeds
  const r = rng(8);
  const pad = new THREE.CylinderGeometry(0.45, 0.45, 0.03, 12, 1, false, 0.3, Math.PI * 2 - 0.6);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x4f8c3a, roughness: 0.7 });
  const pads = new THREE.InstancedMesh(pad, padMat, 22);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < 22; i++) {
    const a = r() * Math.PI * 2, rad = P.r * (0.4 + r() * 0.5);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
    const sc = 0.6 + r() * 0.8;
    mm.compose(new THREE.Vector3(P.x + Math.cos(a) * rad, WATER_LEVEL + 0.02, P.z + Math.sin(a) * rad), q, new THREE.Vector3(sc, 1, sc));
    pads.setMatrixAt(i, mm);
  }
  pads.receiveShadow = true;
  scene.add(pads);
  const bloom = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: 0xffb3cf, roughness: 0.5 }), 8);
  for (let i = 0; i < 8; i++) {
    const a = r() * Math.PI * 2, rad = P.r * (0.4 + r() * 0.5);
    mm.makeTranslation(P.x + Math.cos(a) * rad, WATER_LEVEL + 0.1, P.z + Math.sin(a) * rad);
    bloom.setMatrixAt(i, mm);
  }
  scene.add(bloom);

  // reeds = tall dark grass along the shore
  const reedGeo = bladeGeometry();
  const reedMat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8, color: 0x6f8f3a }), 'position.y * position.y', 0.6);
  const reeds = [];
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2;
    const x = P.x + Math.cos(a) * (P.r * (0.85 + r() * 0.5)), z = P.z + Math.sin(a) * (P.r * (0.85 + r() * 0.5));
    const pd = pondDist(x, z);
    if (pd < -1.2 || pd > 1.8) continue;
    reeds.push([x, Math.max(heightAt(x, z), WATER_LEVEL - 0.1), z]);
  }
  const ri = new THREE.InstancedMesh(reedGeo, reedMat, reeds.length);
  reeds.forEach(([x, y, z], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
    mm.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1.4, 1.0 + r() * 1.1, 1.4));
    ri.setMatrixAt(i, mm);
  });
  scene.add(ri);
  return mesh;
}

// ---------------------------------------------------------------- particles
export function buildParticles(scene, tex) {
  const N = 450, B = 36, H = 10;
  const pos = new Float32Array(N * 3), r = rng(3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (r() - 0.5) * B; pos[i * 3 + 1] = r() * H; pos[i * 3 + 2] = (r() - 0.5) * B; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ size: 0.07, map: tex.soft, color: 0xfff0c0, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  const pollen = new THREE.Points(g, mat);
  pollen.frustumCulled = false;
  scene.add(pollen);
  const seeds = Array.from({ length: N }, () => r() * 100);

  const FN = 170;
  const fpos = new Float32Array(FN * 3), fcol = new Float32Array(FN * 3), fbase = [];
  for (let i = 0; i < FN; i++) {
    let x, z, k = 0;
    do { const a = r() * Math.PI * 2, rad = 8 + r() * 55; x = Math.cos(a) * rad; z = Math.sin(a) * rad + 6; k++; } while (isBlocked(x, z, 0) && k < 20);
    fbase.push([x, heightAt(x, z) + 0.6 + r() * 1.6, z, r() * 10]);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  fg.setAttribute('color', new THREE.BufferAttribute(fcol, 3));
  const fmat = new THREE.PointsMaterial({ size: 0.22, map: tex.soft, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const flies = new THREE.Points(fg, fmat);
  flies.frustumCulled = false;
  scene.add(flies);

  function update(t, dt, cam, light) {
    const { day } = light;
    mat.opacity = 0.55 * day * (0.6 + 0.4 * light.gold);
    for (let i = 0; i < N; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const sd = seeds[i];
      x += (Math.sin(t * 0.3 + sd) * 0.15 + 0.12) * dt;
      y += Math.sin(t * 0.5 + sd * 2) * 0.08 * dt;
      z += Math.cos(t * 0.27 + sd) * 0.15 * dt;
      // wrap around the camera
      const rx = x - cam.x, rz = z - cam.z;
      if (rx > B / 2) x -= B; if (rx < -B / 2) x += B;
      if (rz > B / 2) z -= B; if (rz < -B / 2) z += B;
      const ground = cam.y - 1.7;
      if (y < ground) y += H; if (y > ground + H) y -= H;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    g.attributes.position.needsUpdate = true;
    const night = 1 - day;
    flies.visible = night > 0.02;
    if (flies.visible) {
      for (let i = 0; i < FN; i++) {
        const b = fbase[i];
        fpos[i * 3] = b[0] + Math.sin(t * 0.4 + b[3]) * 1.2;
        fpos[i * 3 + 1] = b[1] + Math.sin(t * 0.7 + b[3] * 2) * 0.4;
        fpos[i * 3 + 2] = b[2] + Math.cos(t * 0.33 + b[3]) * 1.2;
        const blink = Math.max(0, Math.sin(t * 1.6 + b[3] * 5)) ** 3 * night;
        fcol[i * 3] = 0.85 * blink; fcol[i * 3 + 1] = 1.0 * blink; fcol[i * 3 + 2] = 0.35 * blink;
      }
      fg.attributes.position.needsUpdate = true; fg.attributes.color.needsUpdate = true;
    }
  }
  return { update };
}
