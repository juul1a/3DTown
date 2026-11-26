import * as THREE from 'three';
import { rng } from './noise.js';

function canvasTex(size, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function speckle(g, s, n, alpha, r, light = true) {
  const rand = rng(n);
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${rand() * alpha})`;
    g.beginPath();
    g.arc(rand() * s, rand() * s, rand() * r + 0.5, 0, Math.PI * 2);
    g.fill();
  }
}

export function makeTextures() {
  const plaster = canvasTex(256, (g, s) => {
    g.fillStyle = '#f4ead6'; g.fillRect(0, 0, s, s);
    const rand = rng(7);
    for (let i = 0; i < 40; i++) {
      const x = rand() * s, y = rand() * s, r = 20 + rand() * 50;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(${200 + rand() * 30},${180 + rand() * 30},${150},0.12)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
    speckle(g, s, 900, 0.12, 1.2, false);
    speckle(g, s, 500, 0.25, 1.0, true);
  });

  const wood = canvasTex(256, (g, s) => {
    const rand = rng(3);
    const planks = 6, w = s / planks;
    for (let i = 0; i < planks; i++) {
      const l = 165 + rand() * 50;
      g.fillStyle = `rgb(${l},${l * 0.93},${l * 0.85})`;
      g.fillRect(i * w, 0, w, s);
      g.strokeStyle = 'rgba(60,40,25,0.18)';
      for (let k = 0; k < 9; k++) {
        g.lineWidth = rand() * 1.5 + 0.4;
        g.beginPath();
        const x0 = i * w + rand() * w;
        g.moveTo(x0, 0);
        g.bezierCurveTo(x0 + rand() * 6 - 3, s * 0.3, x0 + rand() * 6 - 3, s * 0.7, x0 + rand() * 4 - 2, s);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,25,15,0.55)';
      g.fillRect(i * w, 0, 2, s);
    }
  });

  const roof = canvasTex(256, (g, s) => {
    g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, s, s);
    const rows = 8, cols = 6, rh = s / rows, cw = s / cols;
    const rand = rng(11);
    for (let r = 0; r < rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + (r % 2 ? cw / 2 : 0), y = r * rh;
        const l = 185 + rand() * 60;
        const grd = g.createLinearGradient(0, y, 0, y + rh);
        grd.addColorStop(0, `rgb(${l * 0.82},${l * 0.82},${l * 0.82})`);
        grd.addColorStop(1, `rgb(${l},${l},${l})`);
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(x + 1, y);
        g.lineTo(x + cw - 1, y);
        g.lineTo(x + cw - 1, y + rh * 0.65);
        g.quadraticCurveTo(x + cw / 2, y + rh * 1.15, x + 1, y + rh * 0.65);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.2; g.stroke();
      }
    }
  });

  const stone = canvasTex(256, (g, s) => {
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, s, s);
    const rand = rng(5);
    const rows = 6, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rand() * 30;
      while (x < s) {
        const w = 30 + rand() * 40;
        const l = 150 + rand() * 80;
        g.fillStyle = `rgb(${l},${l * 0.98},${l * 0.94})`;
        const rr = 7;
        const y = r * rh + 2, h = rh - 4;
        g.beginPath();
        g.roundRect(x + 2, y, w - 4, h, rr);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.fillRect(x + 4, y + 2, w - 8, 3);
        x += w;
      }
    }
    speckle(g, s, 600, 0.2, 1, false);
  });

  const soil = canvasTex(256, (g, s) => {
    g.fillStyle = '#6b4a30'; g.fillRect(0, 0, s, s);
    const rows = 8, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const grd = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
      grd.addColorStop(0, 'rgba(30,18,10,0.55)');
      grd.addColorStop(0.5, 'rgba(160,120,80,0.25)');
      grd.addColorStop(1, 'rgba(30,18,10,0.55)');
      g.fillStyle = grd; g.fillRect(0, r * rh, s, rh);
    }
    speckle(g, s, 1500, 0.3, 1.3, true);
    speckle(g, s, 1500, 0.3, 1.3, false);
  });

  const stripes = canvasTex(128, (g, s) => {
    const n = 6, w = s / n;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#fbf1dc' : '#d9543f'; g.fillRect(i * w, 0, w, s); }
    speckle(g, s, 200, 0.08, 1, false);
  });

  const soft = canvasTex(64, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  }, { repeat: false });

  const cloud = canvasTex(256, (g, s) => {
    const rand = rng(21);
    for (let i = 0; i < 26; i++) {
      const x = s * (0.18 + rand() * 0.64), y = s * (0.4 + rand() * 0.25), r = s * (0.08 + rand() * 0.16);
      const grd = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.6, 'rgba(255,255,255,0.45)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
  }, { repeat: false });

  const blob = canvasTex(128, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0.25)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  }, { repeat: false, srgb: false });

  return { plaster, wood, roof, stone, soil, stripes, soft, cloud, blob };
}
