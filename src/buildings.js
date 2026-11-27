import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, SITES, YARD, PATHS } from './layout.js';
import { rng, lerp } from './noise.js';
import { windify } from './world.js';

const C = (h) => new THREE.Color(h);

function scaleBoxUV(geo, w, h, d, s) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] * s, uv.getY(i) * dims[f][1] * s);
  }
}

export function makeMaterials(tex) {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
  return {
    plaster: std({ map: tex.plaster, color: 0xffffff }),
    plasterWarm: std({ map: tex.plaster, color: 0xffe2c2 }),
    plasterBlue: std({ map: tex.plaster, color: 0xdce8f0 }),
    wood: std({ map: tex.wood, color: 0xa87650 }),
    woodDark: std({ map: tex.wood, color: 0x6b4a33 }),
    woodRed: std({ map: tex.wood, color: 0xc2533d }),
    woodLight: std({ map: tex.wood, color: 0xdab78a }),
    roofTerra: std({ map: tex.roof, color: 0xd9653f, roughness: 0.7 }),
    roofBlue: std({ map: tex.roof, color: 0x6d8fb3, roughness: 0.7 }),
    roofThatch: std({ map: tex.roof, color: 0xd4ad62, roughness: 1 }),
    roofMoss: std({ map: tex.roof, color: 0x7a9a5a, roughness: 0.9 }),
    stone: std({ map: tex.stone, color: 0xd8d2c4 }),
    glass: std({ color: 0x2d3e52, roughness: 0.15, metalness: 0.2, emissive: 0xffb15a, emissiveIntensity: 0 }),
    lantern: std({ color: 0xfff1c9, emissive: 0xffb24d, emissiveIntensity: 0.2 }),
    canvas: std({ map: tex.stripes, color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9 }),
    soil: std({ map: tex.soil, color: 0xffffff, roughness: 1 }),
    metal: std({ color: 0x3f4650, roughness: 0.5, metalness: 0.6 }),
    hay: std({ color: 0xe0c16a, roughness: 1 }),
    sail: std({ color: 0xf6ecd8, roughness: 0.9, side: THREE.DoubleSide }),
  };
}

function box(w, h, d, mat, uvs = 0.5) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleBoxUV(g, w, h, d, uvs);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, mat, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

// A cozy gabled house. Front faces +z.
function house(M, o) {
  const { w, d, h, roofH = 2.4, oh = 0.6, wall = M.plaster, roof = M.roofTerra, chimney = null, base = true, timber = true } = o;
  const g = new THREE.Group();
  if (base) g.add(at(box(w + 0.3, 0.9, d + 0.3, M.stone, 0.6), 0, -0.25, 0));
  g.add(at(box(w, h, d, wall, 0.35), 0, h / 2, 0));
  // gable fill
  const sh = new THREE.Shape(); sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(0, roofH); sh.closePath();
  const gg = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
  gg.rotateY(Math.PI / 2); gg.translate(-w / 2, h, 0);
  const gm = new THREE.Mesh(gg, wall); gm.castShadow = gm.receiveShadow = true; g.add(gm);
  // roof panels
  const a = Math.atan2(roofH, d / 2);
  const run = d / 2 + oh, len = run / Math.cos(a);
  for (const sgn of [1, -1]) {
    const p = box(w + oh * 2, 0.22, len, roof, 0.45);
    p.rotation.x = sgn * a;
    p.position.set(0, h + roofH - (run * Math.tan(a)) / 2 + 0.12, sgn * run / 2);
    g.add(p);
  }
  g.add(at(box(w + oh * 2 + 0.1, 0.25, 0.3, M.woodDark), 0, h + roofH + 0.1, 0)); // ridge
  if (timber) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.22, h, 0.22, M.woodDark), sx * (w / 2), h / 2, sz * (d / 2)));
    g.add(at(box(w + 0.1, 0.2, 0.2, M.woodDark), 0, h - 0.1, d / 2 + 0.02));
    g.add(at(box(w + 0.1, 0.2, 0.2, M.woodDark), 0, h - 0.1, -d / 2 - 0.02));
  }
  if (chimney) {
    const c = at(box(0.9, roofH + 1.8, 0.9, M.stone, 0.8), chimney[0], h + roofH * 0.5 + 0.6, chimney[1]);
    g.add(c);
    g.userData.chimneyTop = new THREE.Vector3(chimney[0], h + roofH + 1.6, chimney[1]);
  }
  g.userData.h = h; g.userData.w = w; g.userData.d = d;
  return g;
}
function door(M, g, x, z, h = 2.1, w = 1.2) {
  g.add(at(box(w + 0.3, h + 0.2, 0.12, M.woodDark), x, h / 2, z + 0.02));
  g.add(at(box(w, h, 0.12, M.wood, 0.9), x, h / 2 - 0.05, z + 0.06));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M.metal), x + w * 0.35, h * 0.48, z + 0.15));
}
function windowAt(M, g, x, y, z, rotY = 0, w = 1.0, hh = 1.1) {
  const wg = new THREE.Group();
  wg.add(at(box(w + 0.25, hh + 0.25, 0.1, M.woodDark), 0, 0, 0));
  wg.add(at(new THREE.Mesh(new THREE.PlaneGeometry(w, hh), M.glass), 0, 0, 0.06));
  wg.add(at(box(w, 0.07, 0.06, M.woodDark), 0, 0, 0.09));
  wg.add(at(box(0.07, hh, 0.06, M.woodDark), 0, 0, 0.09));
  wg.add(at(box(w + 0.45, 0.12, 0.28, M.woodDark), 0, -hh / 2 - 0.12, 0.12));
  wg.position.set(x, y, z); wg.rotation.y = rotY;
  g.add(wg);
  return wg;
}
function flowerBox(M, g, x, y, z) {
  g.add(at(box(1.2, 0.25, 0.3, M.woodRed), x, y, z + 0.25));
  const r = rng(Math.floor(x * 100 + z * 7 + 5));
  const cols = [0xff7aa2, 0xffd166, 0xffffff, 0xc59bff];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshStandardMaterial({ color: cols[i % 4], roughness: 0.6 }));
    f.position.set(x - 0.5 + i * 0.17, y + 0.2 + r() * 0.08, z + 0.25 + (r() - 0.5) * 0.12);
    g.add(f);
  }
  const leaf = at(box(1.15, 0.12, 0.22, new THREE.MeshStandardMaterial({ color: 0x4f8a33 })), x, y + 0.15, z + 0.25);
  g.add(leaf);
}
function barrel(M) {
  const g = new THREE.Group();
  g.add(at(cyl(0.38, 0.34, 0.95, M.wood, 12), 0, 0.47, 0));
  g.add(at(cyl(0.385, 0.385, 0.07, M.metal, 12), 0, 0.2, 0));
  g.add(at(cyl(0.385, 0.385, 0.07, M.metal, 12), 0, 0.75, 0));
  return g;
}
function crate(M, fill) {
  const g = new THREE.Group();
  g.add(at(box(0.8, 0.45, 0.6, M.woodLight, 1.2), 0, 0.22, 0));
  if (fill) {
    const r = rng(fill.seed || 3);
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(fill.size || 0.11, 8, 6), new THREE.MeshStandardMaterial({ color: fill.color, roughness: 0.5 }));
      s.position.set(-0.27 + (i % 3) * 0.27 + (r() - 0.5) * 0.05, 0.47 + r() * 0.04, -0.17 + Math.floor(i / 3) * 0.17);
      s.castShadow = true;
      g.add(s);
    }
  }
  return g;
}
function hayBale(M) {
  const m = cyl(0.55, 0.55, 1.0, M.hay, 14); m.rotation.z = Math.PI / 2; m.position.y = 0.55; return m;
}
function lampPost(M) {
  const g = new THREE.Group();
  g.add(at(cyl(0.07, 0.1, 2.6, M.woodDark, 8), 0, 1.3, 0));
  g.add(at(box(0.7, 0.08, 0.08, M.woodDark), 0.3, 2.5, 0));
  const lan = at(box(0.26, 0.36, 0.26, M.lantern), 0.6, 2.25, 0); lan.castShadow = false; g.add(lan);
  g.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 4), M.metal), 0.6, 2.5, 0));
  return g;
}

function placeFacing(obj, x, z, faceX = 0, faceZ = 0, extraRot = 0) {
  const y = heightAt(x, z);
  obj.position.set(x, y, z);
  obj.rotation.y = Math.atan2(faceX - x, faceZ - z) + extraRot;
  return obj;
}

// ----------------------------------------------------------------- chickens
function chickenMesh(M, color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  body.scale.set(1, 0.85, 1.25); body.position.y = 0.32; body.castShadow = true; g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.25, 6), body.material);
  tail.position.set(0, 0.45, -0.25); tail.rotation.x = -0.9; tail.castShadow = true; g.add(tail);
  const head = new THREE.Group(); head.position.set(0, 0.5, 0.2); g.add(head);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), body.material); hm.castShadow = true; head.add(hm);
  const red = new THREE.MeshStandardMaterial({ color: 0xe0362c, roughness: 0.6 });
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.12), red); comb.position.set(0, 0.11, 0.0); head.add(comb);
  const wat = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), red); wat.position.set(0, -0.06, 0.1); head.add(wat);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 5), new THREE.MeshStandardMaterial({ color: 0xf2a33a })); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0, 0.13); head.add(beak);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x111111 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), eyeM); e.position.set(s * 0.08, 0.03, 0.07); head.add(e); }
  const legM = new THREE.MeshStandardMaterial({ color: 0xe8a23a });
  const legs = [];
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4), legM); l.position.set(s * 0.07, 0.1, 0.02); g.add(l); legs.push(l); }
  g.userData = { head, legs, body };
  return g;
}

// ----------------------------------------------------------------- wheat
function wheatGeo() {
  const stalk = new THREE.CylinderGeometry(0.01, 0.014, 0.8, 4); stalk.translate(0, 0.4, 0);
  const ear = new THREE.SphereGeometry(0.028, 6, 4); ear.scale(1, 3.4, 1); ear.translate(0, 0.86, 0);
  const leaf = new THREE.PlaneGeometry(0.035, 0.32); leaf.translate(0.03, 0.26, 0); leaf.rotateZ(-0.5);
  const geo = mergeGeometries([stalk, ear, leaf].map((g) => { g.deleteAttribute('uv'); return g; }));
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const l = lerp(0.5, 1.0, Math.min(1, y / 0.9)); col[i * 3] = l; col[i * 3 + 1] = l; col[i * 3 + 2] = l; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// ================================================================= village
export function buildVillage(scene, tex) {
  const M = makeMaterials(tex);
  const r = rng(101);
  const root = new THREE.Group(); scene.add(root);
  const interact = [];
  const boxes = [];   // oriented colliders {x,z,rot,hw,hd}
  const anim = { smoke: [], lights: [] };
  const addCollider = (obj, hw, hd) => boxes.push({ x: obj.position.x, z: obj.position.z, rot: obj.rotation.y, hw, hd });
  const blobShadow = (x, z, s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: tex.blob, transparent: true, depthWrite: false, opacity: 0.7 }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, heightAt(x, z) + 0.03, z); root.add(m);
  };

  // ---------- Bakery
  {
    const S = SITES.bakery;
    const g = house(M, { w: S.w, d: S.d, h: 3.6, roofH: 2.6, wall: M.plasterWarm, roof: M.roofTerra, chimney: [2.4, -1.4] });
    door(M, g, 0, S.d / 2);
    windowAt(M, g, -2.4, 1.8, S.d / 2 + 0.02); windowAt(M, g, 2.4, 1.8, S.d / 2 + 0.02);
    windowAt(M, g, S.w / 2 + 0.02, 1.8, 0, Math.PI / 2); windowAt(M, g, -S.w / 2 - 0.02, 1.8, 0, -Math.PI / 2);
    flowerBox(M, g, -2.4, 1.0, S.d / 2); flowerBox(M, g, 2.4, 1.0, S.d / 2);
    // striped awning over door
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), M.canvas); aw.position.set(0, 2.75, S.d / 2 + 0.55); aw.rotation.x = -1.0; aw.castShadow = true; g.add(aw);
    // sign
    const sign = new THREE.Group(); sign.position.set(-1.6, 3.0, S.d / 2 + 0.7); g.add(sign);
    sign.add(at(box(0.06, 0.06, 1.0, M.woodDark), 0, 0.2, -0.4));
    const board = at(box(0.9, 0.6, 0.08, M.woodLight), 0, -0.2, 0); sign.add(board);
    const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc98a43, roughness: 0.6 })); loaf.scale.set(1.3, 0.7, 0.4); loaf.position.set(0, -0.2, 0.07); sign.add(loaf);
    const c1 = crate(M, { color: 0xc98a43, size: 0.13, seed: 4 }); c1.position.set(2.4, 0, S.d / 2 + 0.8); g.add(c1);
    const b1 = barrel(M); b1.position.set(-3.4, 0, S.d / 2 + 0.7); g.add(b1);
    placeFacing(g, S.x, S.z); root.add(g);
    addCollider(g, S.w / 2 + 0.3, S.d / 2 + 0.3);
    const top = g.userData.chimneyTop.clone(); g.localToWorld(top);
    anim.bakery = { group: g, chimney: top };
    interact.push({ id: 'bakery', name: 'Bakery', x: S.x, z: S.z, r: 8.5, y: 7.5, obj: g });
  }

  // ---------- Market stall
  {
    const S = SITES.market;
    const g = new THREE.Group();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.18, 2.8, 0.18, M.wood), sx * S.w / 2, 1.4, sz * S.d / 2));
    g.add(at(box(S.w, 1.0, 1.0, M.woodLight, 0.9), 0, 0.5, S.d / 2 - 0.6));
    g.add(at(box(S.w + 0.1, 0.1, 1.2, M.woodDark), 0, 1.02, S.d / 2 - 0.6));
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(S.w + 0.8, S.d + 1.2), M.canvas);
    aw.rotation.x = -Math.PI / 2 + 0.25; aw.position.set(0, 2.95, 0.1); aw.castShadow = true; g.add(aw);
    // scalloped edge
    for (let i = 0; i < 9; i++) {
      const fl = new THREE.Mesh(new THREE.CircleGeometry(0.42, 10, Math.PI, Math.PI), M.canvas);
      fl.position.set(-S.w / 2 - 0.4 + i * ((S.w + 0.8) / 8.4) + 0.4, 2.62, S.d / 2 + 0.68); g.add(fl);
    }
    const produce = [[0xe2483d, 1], [0xf2b33d, 2], [0x8cc04a, 3], [0xf6efe0, 4]];
    produce.forEach(([c, s], i) => { const cr = crate(M, { color: c, seed: s }); cr.position.set(-2.4 + i * 1.6, 1.07, S.d / 2 - 0.6); cr.scale.setScalar(0.85); g.add(cr); });
    const b = barrel(M); b.position.set(S.w / 2 + 0.7, 0, 0.6); g.add(b);
    const b2 = barrel(M); b2.position.set(S.w / 2 + 0.9, 0, -0.4); g.add(b2);
    const cr = crate(M, { color: 0xffcf5a, seed: 9 }); cr.position.set(-S.w / 2 - 0.8, 0, 0.5); g.add(cr);
    const cr2 = crate(M); cr2.position.set(-S.w / 2 - 0.8, 0.45, 0.5); cr2.rotation.y = 0.3; g.add(cr2);
    // order board
    const ob = at(box(1.6, 1.2, 0.1, M.woodDark), 0, 2.0, -S.d / 2); g.add(ob);
    for (let i = 0; i < 3; i++) { const n = at(box(0.36, 0.45, 0.02, M.plaster), -0.5 + i * 0.5, 2.0, -S.d / 2 + 0.07); n.rotation.z = (r() - 0.5) * 0.2; g.add(n); }
    placeFacing(g, S.x, S.z); root.add(g);
    addCollider(g, S.w / 2 + 0.2, S.d / 2 + 0.2);
    interact.push({ id: 'market', name: 'Market', x: S.x, z: S.z, r: 8, y: 5, obj: g });
  }

  // ---------- Farmhouse (home + land office)
  {
    const S = SITES.farmhouse;
    const g = house(M, { w: S.w, d: S.d, h: 5.0, roofH: 3.2, wall: M.plaster, roof: M.roofBlue, chimney: [-3, 0.5] });
    door(M, g, 0, S.d / 2, 2.3, 1.4);
    for (const x of [-3, 3]) { windowAt(M, g, x, 1.6, S.d / 2 + 0.02); windowAt(M, g, x, 3.8, S.d / 2 + 0.02, 0, 0.9, 0.9); flowerBox(M, g, x, 0.85, S.d / 2); }
    windowAt(M, g, 0, 3.8, S.d / 2 + 0.02, 0, 0.9, 0.9);
    windowAt(M, g, S.w / 2 + 0.02, 2, 0, Math.PI / 2); windowAt(M, g, -S.w / 2 - 0.02, 2, 0, -Math.PI / 2);
    // porch
    g.add(at(box(4.2, 0.2, 2.2, M.wood, 0.8), 0, 0.05, S.d / 2 + 1.1));
    for (const sx of [-1, 1]) g.add(at(box(0.16, 2.6, 0.16, M.woodDark), sx * 1.9, 1.35, S.d / 2 + 2.0));
    const pr = at(box(4.6, 0.18, 2.6, M.roofBlue, 0.5), 0, 2.75, S.d / 2 + 1.2); pr.rotation.x = 0.2; g.add(pr);
    const bench = at(box(1.6, 0.12, 0.45, M.wood), -0.8 + 2.6, 0.55, S.d / 2 + 0.4); g.add(bench);
    placeFacing(g, S.x, S.z); root.add(g);
    addCollider(g, S.w / 2 + 0.3, S.d / 2 + 0.3);
    interact.push({ id: 'farmhouse', name: 'Farmhouse', x: S.x, z: S.z, r: 9.5, y: 10, obj: g });
  }

  // ---------- Windmill (feed mill)
  {
    const S = SITES.mill;
    const g = new THREE.Group();
    g.add(at(cyl(3.0, 3.4, 1.4, M.stone, 10), 0, 0.2, 0));
    const tower = at(cyl(2.1, 3.0, 8.5, M.plaster, 10), 0, 4.95, 0); g.add(tower);
    for (let i = 0; i < 3; i++) g.add(at(cyl(2.95 - i * 0.3, 3.0 - i * 0.3, 0.2, M.woodDark, 10), 0, 2.5 + i * 2.6, 0));
    const cap = at(new THREE.Mesh(new THREE.ConeGeometry(2.7, 3.2, 10), M.roofThatch), 0, 10.8, 0); cap.castShadow = true; g.add(cap);
    door(M, g, 0, 3.0, 2.2, 1.2);
    windowAt(M, g, 0, 6.2, 2.45, 0, 0.7, 0.9);
    const hub = new THREE.Group(); hub.name = 'sails'; hub.position.set(0, 8.4, 2.6); g.add(hub);
    { const ax = cyl(0.35, 0.35, 0.8, M.woodDark, 10); ax.rotation.x = Math.PI / 2; hub.add(ax); }
    const sails = new THREE.Group(); sails.position.z = 0.45; hub.add(sails);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group(); arm.rotation.z = (i * Math.PI) / 2; sails.add(arm);
      arm.add(at(box(0.18, 7, 0.14, M.woodDark), 0, 3.5, 0));
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 5.4), M.sail); sail.position.set(0.8, 4.1, 0.05); sail.castShadow = true; arm.add(sail);
      for (let k = 0; k < 6; k++) arm.add(at(box(1.5, 0.06, 0.06, M.wood), 0.8, 1.6 + k * 1.0, 0.08));
    }
    const h1 = hayBale(M); h1.position.set(3.6, 0, 1.8); h1.rotation.y = 0.4; g.add(h1);
    const h2 = hayBale(M); h2.position.set(-3.5, 0, 2.2); h2.rotation.y = -0.3; g.add(h2);
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 1 })); sack.scale.set(1, 1.2, 0.8); sack.position.set(1.4, 0.4, 3.1); sack.castShadow = true; g.add(sack);
    placeFacing(g, S.x, S.z); root.add(g);
    boxes.push({ x: S.x, z: S.z, rot: 0, hw: 3.2, hd: 3.2 });
    anim.mill = { sails };
    interact.push({ id: 'mill', name: 'Feed Mill', x: S.x, z: S.z, r: 9, y: 14, obj: g });
  }

  // ---------- Chicken coop + yard
  {
    const S = SITES.coop;
    const g = new THREE.Group();
    const hut = house(M, { w: S.w, d: S.d, h: 2.0, roofH: 1.4, oh: 0.35, wall: M.woodRed, roof: M.roofMoss, base: false, timber: true });
    hut.position.y = 0.6; g.add(hut);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.18, 0.7, 0.18, M.woodDark), sx * (S.w / 2 - 0.2), 0.3, sz * (S.d / 2 - 0.2)));
    const hole = at(box(0.6, 0.7, 0.05, M.woodDark), 0.9, 1.0, S.d / 2 + 0.02); g.add(hole);
    const ramp = at(box(0.6, 0.06, 1.6, M.wood), 0.9, 0.4, S.d / 2 + 0.7); ramp.rotation.x = 0.4; g.add(ramp);
    windowAt(M, g, -0.9, 1.9, S.d / 2 + 0.02, 0, 0.6, 0.5);
    // nests with eggs
    const nestG = new THREE.Group(); nestG.name = 'nests'; nestG.position.set(-S.w / 2 - 0.6, 0, 0.4); g.add(nestG);
    nestG.add(at(box(0.9, 0.55, 1.8, M.woodLight, 1), 0, 0.28, 0));
    for (let i = 0; i < 3; i++) nestG.add(at(cyl(0.3, 0.25, 0.12, M.hay, 10), 0, 0.6, -0.55 + i * 0.55));
    const eggs = [];
    const eggGeo = new THREE.SphereGeometry(0.07, 10, 8); eggGeo.scale(1, 1.3, 1);
    const eggMat = new THREE.MeshStandardMaterial({ color: 0xfaf3e6, roughness: 0.4 });
    for (let i = 0; i < 9; i++) { const e = new THREE.Mesh(eggGeo, eggMat); e.position.set((i % 3 - 1) * 0.1, 0.72, -0.55 + Math.floor(i / 3) * 0.55 + (i % 2) * 0.05); e.visible = false; e.castShadow = true; nestG.add(e); eggs.push(e); }
    const trough = at(box(1.6, 0.25, 0.4, M.wood), 2.5, 0.12, S.d / 2 + 2.6); g.add(trough);
    const h1 = hayBale(M); h1.position.set(-2.8, 0, -1.8); g.add(h1);
    placeFacing(g, S.x, S.z); root.add(g);
    addCollider(g, S.w / 2 + 0.2, S.d / 2 + 0.2);

    // fence around the yard with a gate facing the plaza (east)
    const fence = new THREE.Group(); root.add(fence);
    const Y = YARD;
    const postGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);
    const posts = [];
    const segs = [
      [Y.x - Y.w / 2, Y.z - Y.d / 2, Y.x + Y.w / 2, Y.z - Y.d / 2],
      [Y.x - Y.w / 2, Y.z + Y.d / 2, Y.x + Y.w / 2, Y.z + Y.d / 2],
      [Y.x - Y.w / 2, Y.z - Y.d / 2, Y.x - Y.w / 2, Y.z + Y.d / 2],
      [Y.x + Y.w / 2, Y.z - Y.d / 2, Y.x + Y.w / 2, Y.z - 1.4],
      [Y.x + Y.w / 2, Y.z + 1.4, Y.x + Y.w / 2, Y.z + Y.d / 2],
    ];
    for (const [ax, az, bx, bz] of segs) {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.8));
      for (let i = 0; i <= n; i++) { const x = lerp(ax, bx, i / n), z = lerp(az, bz, i / n); posts.push([x, z]); }
      for (const hy of [0.4, 0.8]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.06), M.woodLight);
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        rail.position.set(mx, heightAt(mx, mz) + hy, mz);
        rail.rotation.y = -Math.atan2(bz - az, bx - ax);
        rail.castShadow = true; fence.add(rail);
      }
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      boxes.push({ x: mx, z: mz, rot: -Math.atan2(bz - az, bx - ax), hw: len / 2, hd: 0.15 });
    }
    const pim = new THREE.InstancedMesh(postGeo, M.woodLight, posts.length);
    const mm = new THREE.Matrix4();
    posts.forEach(([x, z], i) => { mm.makeTranslation(x, heightAt(x, z) + 0.45, z); pim.setMatrixAt(i, mm); });
    pim.castShadow = true; fence.add(pim);

    const chickens = [];
    const cols = [0xfbf7ef, 0xc8743a, 0xfbf7ef, 0x8a5a33, 0xfbf7ef, 0xe2b17a];
    for (let i = 0; i < 6; i++) {
      const c = chickenMesh(M, cols[i]);
      const x = Y.x + (r() - 0.5) * (Y.w - 3), z = Y.z + (r() - 0.5) * (Y.d - 3);
      c.position.set(x, heightAt(x, z), z);
      c.userData.target = new THREE.Vector2(x, z);
      c.userData.wait = r() * 3;
      c.userData.phase = r() * 10;
      root.add(c); chickens.push(c);
    }
    anim.coop = { chickens, eggs, yard: Y };
    interact.push({ id: 'coop', name: 'Chicken Coop', x: S.x, z: S.z, r: 9, y: 5, obj: g });
  }

  // ---------- Wheat field
  {
    const F = SITES.field;
    const g = new THREE.Group(); root.add(g);
    const cols = 3, rows = 2, gap = 1.2;
    const pw = (F.w - gap * (cols + 1)) / cols, pd = (F.d - gap * (rows + 1)) / rows;
    const wg = wheatGeo();
    const plots = [];
    for (let rr = 0; rr < rows; rr++) for (let cc = 0; cc < cols; cc++) {
      const x = F.x - F.w / 2 + gap + pw / 2 + cc * (pw + gap);
      const z = F.z - F.d / 2 + gap + pd / 2 + rr * (pd + gap);
      const y = heightAt(x, z);
      const soilM = box(pw, 0.35, pd, M.soil, 0.25); soilM.position.set(x, y, z); soilM.castShadow = false; g.add(soilM);
      const mat = windify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, color: 0x9ccc55 }), 'position.y * position.y * 0.5', 1);
      const n = 720;
      const im = new THREE.InstancedMesh(wg, mat, n);
      const base = [];
      const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (let i = 0; i < n; i++) {
        const row = i % 12;
        const px = x - pw / 2 + 0.3 + (row / 11) * (pw - 0.6) + (r() - 0.5) * 0.25;
        const pz = z - pd / 2 + 0.3 + r() * (pd - 0.6);
        base.push([px, y + 0.15, pz, e.set((r() - 0.5) * 0.3, r() * 6, (r() - 0.5) * 0.3).clone(), 0.8 + r() * 0.4]);
      }
      im.userData.base = base;
      im.castShadow = true; im.receiveShadow = true;
      g.add(im);
      // a little sign post per plot
      plots.push({ mesh: im, mat, x, z, y, growth: -1 });
    }
    // fence posts around the field
    const posts = [];
    for (let i = 0; i <= 12; i++) { posts.push([F.x - F.w / 2 - 0.6 + (i / 12) * (F.w + 1.2), F.z + F.d / 2 + 0.6]); posts.push([F.x - F.w / 2 - 0.6 + (i / 12) * (F.w + 1.2), F.z - F.d / 2 - 0.6]); }
    for (let i = 1; i < 8; i++) { posts.push([F.x + F.w / 2 + 0.6, F.z - F.d / 2 - 0.6 + (i / 8) * (F.d + 1.2)]); }
    const pim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), M.woodLight, posts.length);
    const mm = new THREE.Matrix4();
    posts.forEach(([x, z], i) => { mm.makeTranslation(x, heightAt(x, z) + 0.35, z); pim.setMatrixAt(i, mm); });
    pim.castShadow = true; g.add(pim);
    const sc = hayBale(M); sc.position.set(F.x + F.w / 2 + 2, heightAt(F.x + F.w / 2 + 2, F.z), F.z + 3); root.add(sc);
    // scarecrow
    const scare = new THREE.Group();
    scare.add(at(cyl(0.06, 0.06, 2.4, M.woodDark, 6), 0, 1.2, 0));
    scare.add(at(box(1.6, 0.08, 0.08, M.woodDark), 0, 1.8, 0));
    scare.add(at(box(0.6, 0.8, 0.3, new THREE.MeshStandardMaterial({ color: 0x5b7fb0 })), 0, 1.6, 0));
    scare.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), M.hay), 0, 2.25, 0));
    scare.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.4, 10), M.roofThatch), 0, 2.55, 0));
    scare.position.set(F.x, heightAt(F.x, F.z), F.z); scare.rotation.y = -0.6;
    root.add(scare);
    anim.field = { plots };
    interact.push({ id: 'field', name: 'Wheat Field', x: F.x, z: F.z, r: 13, y: 3.5, obj: g });
  }

  // ---------- Plaza well
  {
    const S = SITES.well;
    const g = new THREE.Group();
    g.add(at(cyl(1.3, 1.4, 0.9, M.stone, 14), 0, 0.45, 0));
    g.add(at(cyl(1.05, 1.05, 0.05, new THREE.MeshStandardMaterial({ color: 0x1c3640, roughness: 0.1 }), 14), 0, 0.7, 0));
    for (const s of [-1, 1]) g.add(at(box(0.16, 2.2, 0.16, M.woodDark), s * 1.15, 1.6, 0));
    { const ax = at(cyl(0.08, 0.08, 2.4, M.wood, 8), 0, 2.2, 0); ax.rotation.z = Math.PI / 2; g.add(ax); }
    const rf = house(M, { w: 2.8, d: 2.6, h: 0.01, roofH: 0.9, oh: 0.2, wall: M.wood, roof: M.roofTerra, base: false, timber: false });
    rf.position.y = 2.55; g.add(rf);
    const bucket = at(cyl(0.18, 0.14, 0.3, M.wood, 10), 0.4, 1.4, 0); g.add(bucket);
    g.position.set(S.x, heightAt(S.x, S.z), S.z);
    root.add(g);
    boxes.push({ x: 0, z: 0, rot: 0, hw: 1.5, hd: 1.5 });
    // benches around plaza
    for (const a of [0.6, 2.4, 3.9, 5.4]) {
      const b = new THREE.Group();
      b.add(at(box(1.8, 0.1, 0.5, M.wood), 0, 0.5, 0));
      b.add(at(box(1.8, 0.4, 0.08, M.wood), 0, 0.8, -0.22));
      for (const s of [-1, 1]) b.add(at(box(0.1, 0.5, 0.45, M.woodDark), s * 0.75, 0.25, 0));
      const x = Math.cos(a) * 5.6, z = Math.sin(a) * 5.6;
      placeFacing(b, x, z); root.add(b);
    }
  }

  // ---------- Lamp posts along paths
  {
    const spots = [];
    for (const [ax, az, bx, bz] of PATHS) {
      const len = Math.hypot(bx - ax, bz - az);
      for (let d = 9; d < len - 3; d += 14) {
        const t = d / len, nx = -(bz - az) / len, nz = (bx - ax) / len;
        const x = lerp(ax, bx, t) + nx * 2.2, z = lerp(az, bz, t) + nz * 2.2;
        if (spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 7)) continue;
        spots.push([x, z, Math.atan2(nx, nz)]);
      }
    }
    for (const [x, z, a] of spots) {
      const lp = lampPost(M); lp.position.set(x, heightAt(x, z), z); lp.rotation.y = a + Math.PI / 2; root.add(lp);
    }
    // a few warm point lights for the evening
    for (const [x, z] of [[0, 4], [-12, -6], [-2, -24], [10, -4]]) {
      const L = new THREE.PointLight(0xffb066, 0, 16, 1.6);
      L.position.set(x, heightAt(x, z) + 2.6, z); root.add(L); anim.lights.push(L);
    }
  }

  // ---------- Extra cozy houses (decor) on the outskirts
  {
    const spots = [[-36, -26, M.plasterBlue, M.roofTerra], [38, 18, M.plasterWarm, M.roofMoss], [-44, -4, M.plaster, M.roofThatch], [10, -46, M.plasterWarm, M.roofBlue]];
    for (const [x, z, wall, roof] of spots) {
      const g = house(M, { w: 6, d: 5, h: 3.2, roofH: 2.2, wall, roof, chimney: [1.5, -0.8] });
      door(M, g, 0, 2.5); windowAt(M, g, -1.8, 1.7, 2.52); windowAt(M, g, 1.8, 1.7, 2.52); flowerBox(M, g, 1.8, 0.95, 2.5);
      placeFacing(g, x, z); root.add(g);
      addCollider(g, 3.3, 2.8);
      const top = g.userData.chimneyTop.clone(); g.localToWorld(top);
      anim.smoke.push({ pos: top, always: true });
    }
  }

  // contact shadows under key objects
  for (const k of ['bakery', 'farmhouse', 'market']) { const s = SITES[k]; blobShadow(s.x, s.z, Math.max(s.w, s.d) * 1.6); }
  blobShadow(SITES.mill.x, SITES.mill.z, 10);

  return { M, interact, boxes, anim, root };
}

// ----------------------------------------------------------------- smoke
export function buildSmoke(scene, tex, emitters) {
  const sprites = [];
  const mat = new THREE.SpriteMaterial({ map: tex.soft, color: 0xe8e2da, transparent: true, depthWrite: false, opacity: 0.4 });
  for (const em of emitters) {
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(mat.clone());
      s.userData = { em, life: i / 10 };
      scene.add(s); sprites.push(s);
    }
  }
  function update(dt, t) {
    for (const s of sprites) {
      const { em } = s.userData;
      const active = em.always || em.active;
      s.userData.life += dt * 0.18;
      if (s.userData.life > 1) s.userData.life -= 1;
      const L = s.userData.life;
      s.visible = active;
      if (!active) continue;
      s.position.set(em.pos.x + Math.sin(L * 6 + t * 0.5) * 0.4 + L * 1.6, em.pos.y + L * 6, em.pos.z + L * 0.8);
      s.scale.setScalar(0.6 + L * 3.2);
      s.material.opacity = (em.always ? 0.22 : 0.42) * Math.sin(L * Math.PI);
    }
  }
  return { update };
}
