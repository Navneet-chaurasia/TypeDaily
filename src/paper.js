// A sheet threaded round the platen: down behind it, underneath, up past the print point, under the bail, then free and bending under gravity.
import * as THREE from 'three';
import { PW, PH, CM } from './ink.js';
import { paperBump } from './materials.js';
import { clamp } from './util.js';
export const SHEET_W = PW / CM, SHEET_H = PH / CM, PRINT_ANGLE = 15 * Math.PI / 180;
const OUT = 34 * Math.PI / 180, IN = -155 * Math.PI / 180, NX = 14, NY = 150, DS = .25;
export class Paper {
  constructor(texture) {
    const g = this.geo = new THREE.PlaneGeometry(1, 1, NX, NY); // the front face reads from its own flipped texture (canvas row 0 = v 0)
    for (let j = 0, i = 0; j <= NY; j++) for (let k = 0; k <= NX; k++, i++) g.attributes.uv.setXY(i, k / NX, j / NY);
    g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    this.mat = new THREE.MeshStandardMaterial({ map: texture, roughness: .93, bumpMap: paperBump(), bumpScale: .13 });
    this.backMat = new THREE.MeshStandardMaterial({ color: '#e6dfcd', roughness: .95, side: THREE.BackSide, shadowSide: THREE.DoubleSide });
    this.mesh = new THREE.Group(); const f = new THREE.Mesh(g, this.mat), b = new THREE.Mesh(g, this.backMat); f.receiveShadow = b.receiveShadow = b.castShadow = true; f.frustumCulled = b.frustumCulled = false; this.mesh.add(f, b);
    this.A = 0; this.wob = 0; this.wv = 0; this.dirty = true; this.table = new Float32Array(400);
  }
  setGeometry(R) { this.R = R + .025; this.dirty = true; }
  kick(v) { this.wv += v; }
  step(dt) { // tip flutter: a lightly damped spring
    if (Math.abs(this.wob) + Math.abs(this.wv) * .01 < 1e-4) return false;
    this.wv += (-900 * this.wob - 9 * this.wv) * dt; this.wob += this.wv * dt; this.dirty = true; return true;
  }
  update() {
    if (!this.dirty) return; this.dirty = false;
    const R = this.R, L1 = (OUT - PRINT_ANGLE) * R, L2 = (PRINT_ANGLE - IN) * R, pos = this.geo.attributes.position.array, nor = this.geo.attributes.normal.array, free = Math.max(0, Math.min(this.A, SHEET_H + 4) - L1);
    let psi = OUT, y = R * Math.sin(OUT), z = R * Math.cos(OUT); const n = Math.ceil(36 / DS), T = this.table;
    for (let i = 0; i < n; i++) { // integrate the free curve
      const q = i * DS; T[i * 3] = y; T[i * 3 + 1] = z; T[i * 3 + 2] = psi; const left = Math.max(0, free - q);
      psi += (-.04 * Math.exp(-q / 3.5) + 1.3e-4 * left * left * Math.sin(psi) + this.wob * .02 * q / 10) * DS; y += Math.cos(psi) * DS; z -= Math.sin(psi) * DS;
    }
    for (let j = 0, i = 0; j <= NY; j++) {
      const p = this.A - SHEET_H * j / NY; let py, pz, ny, nz;
      if (p > L1) { const f = (p - L1) / DS, a = clamp(f | 0, 0, n - 2), u = f - a, b = a * 3; py = T[b] + (T[b + 3] - T[b]) * u; pz = T[b + 1] + (T[b + 4] - T[b + 1]) * u; const s = T[b + 2] + (T[b + 5] - T[b + 2]) * u; ny = Math.sin(s); nz = Math.cos(s); }
      else { const f = PRINT_ANGLE + Math.max(p, -L2) / R; ny = Math.sin(f); nz = Math.cos(f); py = R * ny; pz = R * nz; if (p < -L2) { const q = -L2 - p; py += .906 * q; pz -= .423 * q + .006 * q * q; } }
      for (let k = 0; k <= NX; k++, i++) { const c = (k / NX - .5); pos[i * 3] = c * SHEET_W; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz + (p > L1 ? .012 * (p - L1) * (c * c * 4) : 0); nor[i * 3] = 0; nor[i * 3 + 1] = ny; nor[i * 3 + 2] = nz; }
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
  }
  // Point on the outgoing path, used to seat the bail against the sheet.
  outPoint(p, off) { const R = this.R, L1 = (OUT - PRINT_ANGLE) * R, q = p - L1; const s = OUT - .04 * 1.5; return [R * Math.sin(OUT) + Math.cos(s) * q + Math.sin(s) * off, R * Math.cos(OUT) - Math.sin(s) * q + Math.cos(s) * off]; }
}
