import { fbm, noise2, smoothstep } from './noise.js';

// Village layout (world units = meters). Plaza at origin.
export const SITES = {
  well:      { x: 0,   z: 0,   r: 2.2 },
  bakery:    { x: -15, z: -11, w: 8,  d: 7,  r: 5.5 },
  market:    { x: 13,  z: -7,  w: 7,  d: 4.5, r: 4.5 },
  farmhouse: { x: -4,  z: -30, w: 10, d: 8,  r: 6.5 },
  mill:      { x: 27,  z: -27, r: 4.2 },
  coop:      { x: -29, z: 9,   w: 4.5, d: 3.6, r: 3.5 },
  field:     { x: 19,  z: 17,  w: 22, d: 15 },
  pond:      { x: -13, z: 38,  r: 12 },
};

export const YARD = { x: -29, z: 9, w: 13, d: 11 };

export const PATHS = [
  [0, 0, -15, -11], [0, 0, 13, -7], [0, 0, -4, -30], [-4, -30, 27, -27],
  [13, -7, 27, -27], [0, 0, -29, 9], [0, 0, 19, 17], [0, 0, -9, 26], [0, 0, 0, 60],
];

export const WATER_LEVEL = -0.55;

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  const x = ax + dx * t - px, z = az + dz * t - pz;
  return Math.sqrt(x * x + z * z);
}

export function pathDist(x, z) {
  let d = 1e9;
  for (const p of PATHS) d = Math.min(d, segDist(x, z, p[0], p[1], p[2], p[3]));
  return d;
}

export function pondDist(x, z) {
  const p = SITES.pond;
  // slightly irregular shoreline
  const a = Math.atan2(z - p.z, x - p.x);
  const r = p.r * (1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2));
  return Math.hypot(x - p.x, z - p.z) - r;
}

export function heightAt(x, z) {
  const d = Math.hypot(x, z);
  let h = fbm(x * 0.03, z * 0.03, 3) * 0.45;              // gentle village undulation
  const hills = smoothstep(55, 120, d);
  h += hills * (fbm(x * 0.008 + 3, z * 0.008 - 2, 4) * 14 + 9);
  const mountains = smoothstep(170, 330, d);
  h += mountains * (Math.abs(fbm(x * 0.004 - 7, z * 0.004 + 5, 5)) * 120 + 30);
  // windmill knoll
  const md = Math.hypot(x - SITES.mill.x, z - SITES.mill.z);
  h += 1.6 * (1 - smoothstep(0, 16, md));
  // pond basin
  const pd = pondDist(x, z);
  if (pd < 6) { const t = smoothstep(-4, 3, pd); h = h * t + (WATER_LEVEL - 1.4) * (1 - t); }
  // paths are slightly sunken
  const pa = pathDist(x, z);
  h -= 0.06 * (1 - smoothstep(0.6, 2.2, pa));
  return h;
}

export function isBlocked(x, z, pad = 0) {
  // areas where vegetation shouldn't grow
  if (pathDist(x, z) < 1.9 + pad) return true;
  if (Math.hypot(x, z) < 8 + pad) return true;
  if (pondDist(x, z) < 1.0 + pad) return true;
  for (const k of ['bakery', 'market', 'farmhouse', 'coop']) {
    const s = SITES[k];
    if (Math.abs(x - s.x) < s.w / 2 + 2.5 + pad && Math.abs(z - s.z) < s.d / 2 + 2.5 + pad) return true;
  }
  if (Math.hypot(x - SITES.mill.x, z - SITES.mill.z) < 6 + pad) return true;
  const f = SITES.field;
  if (Math.abs(x - f.x) < f.w / 2 + 1.5 + pad && Math.abs(z - f.z) < f.d / 2 + 1.5 + pad) return true;
  // coop yard
  if (Math.abs(x - YARD.x) < YARD.w / 2 + 0.6 + pad && Math.abs(z - YARD.z) < YARD.d / 2 + 0.6 + pad) return true;
  return false;
}

export { noise2 };
