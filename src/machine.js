// Builds a working typewriter from a model definition. Units are centimetres; +z faces the typist.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KEYS, NCHAR, KEY_INDEX } from './util.js';
import { canvas, clamp, lerp, rng, hash } from './util.js';
import { mat, bodyMaterial, rubber, tex, wood } from './materials.js';
import { PRINT_ANGLE } from './paper.js';

const { PI, sin, cos, abs, sign, hypot } = Math, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const REST = 121 * PI / 180, FAN = 50 * PI / 180, TRAVEL = 1.1;
const U = V(0, cos(PRINT_ANGLE), -sin(PRINT_ANGLE)), N = V(0, sin(PRINT_ANGLE), cos(PRINT_ANGLE)), X = V(1, 0, 0);

// ---- geometry helpers ----
const at = (g, x = 0, y = 0, z = 0) => g.translate(x, y, z);
const box = (w, h, d, x, y, z) => at(new THREE.BoxGeometry(w, h, d), x, y, z);
const cylX = (r, l, x = 0, y = 0, z = 0, s = 32) => at(new THREE.CylinderGeometry(r, r, l, s).rotateZ(PI / 2), x, y, z);
const cylY = (r, h, x = 0, y = 0, z = 0, s = 32) => at(new THREE.CylinderGeometry(r, r, h, s), x, y, z);
const tube = (pts, r, seg = 40, closed = false, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), seg, r, rs, closed);
const rod = (a, b, r) => tube([a, a.clone().lerp(b, .5), b], r, 2);
function merge(list) { return mergeGeometries(list.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); q.clearGroups?.(); q.morphAttributes = {}; return q; })); }
function mesh(g, m, o = {}) { const q = new THREE.Mesh(Array.isArray(g) ? merge(g) : g, m); q.castShadow = o.cast ?? true; q.receiveShadow = true; return q; }
function roundRect(w, h, r, s = new THREE.Shape()) { const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI * 1.5); return s; }
function extrude(shape, d, bevel = .15) { return new THREE.ExtrudeGeometry(shape, { depth: Math.max(.01, d - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -d / 2 + bevel); }
function fillet(pts) { // polyline [a,b,radius] -> smooth dense points
  const out = [];
  pts.forEach((p, i) => {
    const a = pts[i - 1], b = pts[i + 1]; if (!a || !b || !p[2]) { out.push([p[0], p[1]]); return; }
    const la = hypot(a[0] - p[0], a[1] - p[1]), lb = hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(p[2], la * .48, lb * .48), s = [p[0] + (a[0] - p[0]) * r / la, p[1] + (a[1] - p[1]) * r / la], e = [p[0] + (b[0] - p[0]) * r / lb, p[1] + (b[1] - p[1]) * r / lb];
    for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  });
  const den = []; for (let i = 0; i < out.length - 1; i++) { const [a, b] = [out[i], out[i + 1]], n = Math.max(1, Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / .4)); for (let k = 0; k < n; k++) den.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); } den.push(out.at(-1)); return den;
}

// ---- shells ---- side silhouettes as [z, y, cornerRadius], front to back
const DECK = [[17.6, .9, 0], [17.9, 2.4, .9], [16.6, 3.1, .5], [8.0, 6.1, .8]];
const PROFILES = {
  classic: [...DECK, [6.7, 8.6, 1.5], [-1.1, 9.1, .8], [-1.7, 8.0, .4], [-7.6, 7.8, 1.6], [-8.8, .9, 0]],
  low: [[17.3, .9, 0], [17.5, 2.6, .5], [16.5, 3.1, .3], [8.0, 6.1, .4], [6.9, 7.9, .7], [-1.1, 8.5, .5], [-1.6, 7.9, .3], [-6.8, 7.6, 1.2], [-7.4, .9, 0]],
  hood: [[18, .9, 0], [18.6, 2.3, 1.4], [16.8, 3.2, .8], [8.1, 6.1, .9], [6.7, 8.9, 2.2], [1.5, 9.8, 2.5], [-1.3, 9.0, 1], [-7.8, 8.0, 3.4], [-9.4, .9, 0]],
  stream: [[18.2, .9, 0], [18.8, 2.0, 1.2], [16.8, 3.2, 1], [8.1, 6.1, 1], [6.5, 8.5, 1.9], [0, 9.6, 2.6], [-1.5, 8.8, .6], [-8.6, 7.2, 4], [-10.2, .9, 0]],
  slab: [[18.2, .9, 0], [18.6, 1.9, .7], [16.8, 3.0, .4], [8.0, 6.1, .4], [6.9, 8.2, .6], [-1.2, 8.7, .5], [-1.7, 8.1, .3], [-8.8, 7.9, .7], [-9.2, .9, 0]],
  bubble: [[18.4, .9, 0], [19.2, 2.4, 1.6], [16.9, 3.3, 1.1], [8.2, 6.1, 1], [6.8, 8.9, 2.4], [2, 9.9, 3], [-1.4, 9.0, 1.2], [-8, 8.2, 4], [-10.4, .9, 0]],
  desk: [[17.9, .9, 0], [18.2, 2.6, .7], [16.7, 3.2, .4], [8.0, 6.1, .6], [6.9, 9.0, 1.1], [-1.1, 9.8, .8], [-1.8, 8.4, .4], [-9.4, 8.2, 1.6], [-10.6, .9, 0]],
  wedge: [[19.0, .9, 0], [19.2, 1.7, .4], [16.9, 2.9, .3], [8.0, 6.1, .3], [7.0, 7.8, .35], [-1.1, 8.5, .3], [-1.7, 8.0, .2], [-8.0, 7.9, .5], [-8.3, .9, 0]],
  electric: [[18.8, .9, 0], [19.6, 2.4, 1.6], [16.9, 3.2, 1], [8.1, 6.1, 1], [6.4, 9.0, 2.2], [3.5, 9.9, 1.6], [-1.3, 9.4, .8], [-7.4, 9.7, 2.6], [-11.4, 7.6, 3], [-12.2, .9, 0]],
  electric2: [[18.8, .9, 0], [19.2, 2.5, .7], [16.9, 3.1, .5], [8.0, 6.1, .5], [6.8, 8.9, .9], [3.5, 9.7, .7], [-1.3, 9.3, .5], [-7.6, 9.6, .8], [-12, 8.6, 1.2], [-12.4, .9, 0]],
};
const PX0 = -21, PXW = 42, PZ0 = -14, PZW = 36; // planar area covered by the cut-out mask
class Shell {
  constructor(m) {
    this.m = m; this.pts = fillet(PROFILES[m.profile]); this.zF = Math.max(...this.pts.map((p) => p[0])); this.zB = Math.min(...this.pts.map((p) => p[0]));
  }
  halfW(z) { const t = clamp((z - this.zB) / (this.zF - this.zB), 0, 1) * 2 - 1; return this.m.W / 2 * Math.pow(1 - Math.pow(abs(t) * .965, this.m.plan), 1 / this.m.plan); }
  topY(z) { let y = .9; const p = this.pts; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; if ((a[0] - z) * (b[0] - z) <= 0 && a[0] !== b[0]) y = Math.max(y, lerp(a[1], b[1], (z - a[0]) / (b[0] - a[0]))); } return y; }
  y(x, z) { const c = clamp(abs(x) / this.halfW(z), 0, 1); return .9 + (this.topY(z) - .9) * Math.pow(1 - Math.pow(c, this.m.n), 1 / this.m.n); }
  normal(x, z) { const e = .15; return V(this.y(x - e, z) - this.y(x + e, z), 2 * e, this.y(x, z - e) - this.y(x, z + e)).normalize(); }
  geometry() {
    const NU = 88, p = this.pts, pos = [], uv = [], uv1 = [], idx = []; let L = 0;
    p.forEach(([z, y], j) => {
      if (j) L += hypot(z - p[j - 1][0], y - p[j - 1][1]); const hw = this.halfW(z); let s = 0, lx, ly;
      for (let i = 0; i <= NU; i++) {
        const t = PI * i / NU, c = cos(t), q = 2 / this.m.n, x = -hw * sign(c) * Math.pow(abs(c), q), yy = .9 + (y - .9) * Math.pow(abs(sin(t)), q);
        if (i) s += hypot(x - lx, yy - ly); lx = x; ly = yy; pos.push(x, yy, z); uv.push((x - PX0) / PXW, (z - PZ0) / PZW); uv1.push(s / 9, L / 9);
        if (i && j) { const a = (j - 1) * (NU + 1) + i - 1, b = a + 1, d = a + NU + 1; idx.push(a, b, d, b, d + 1, d); }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
}
const holeRect = (x0, x1, z0, z1, r) => { const s = roundRect(x1 - x0, z1 - z0, r); return s.getSpacedPoints(120).slice(0, -1).map((p) => [p.x + (x0 + x1) / 2, p.y + (z0 + z1) / 2]); };
const holeArch = (a, z0, z1) => { const o = [], d = z1 - z0; for (let i = 0; i <= 80; i++) { const t = PI * i / 80, c = cos(t); o.push([a * sign(c) * Math.pow(abs(c), .55), z0 + d * Math.pow(sin(t), .75)]); } for (let i = 1; i < 30; i++) o.push([lerp(-a, a, i / 30), z0]); return o; };
const holeCircle = (x, z, r) => Array.from({ length: 64 }, (_, i) => [x + r * cos(i / 32 * PI), z + r * sin(i / 32 * PI)]);

// ---- key caps ----
function outline(a, b, r) { const p = roundRect(a * 2, b * 2, Math.min(r, a, b) * .999).getPoints(4).map((q) => [q.x, q.y]); return p.filter(([x, y], i) => { const [u, v] = p[(i + p.length - 1) % p.length]; return hypot(x - u, y - v) > .01; }); }
function capGeometry(ol, { h, flare, dish, rect }) { // returns {top, side}; top is UV-mapped into the legend atlas
  const n = ol.length, R = 6, tp = [], tu = [], ti = [], ax = Math.max(...ol.map((p) => p[0])), az = Math.max(...ol.map((p) => p[1]));
  for (let j = 0; j <= R; j++) for (let i = 0; i < n; i++) { const f = j / R, x = ol[i][0] * f, z = -ol[i][1] * f; tp.push(x, -dish * (1 - f * f), z); tu.push(rect[0] + rect[2] * (x / ax * .5 + .5), rect[1] + rect[3] * (.5 - z / az * .5)); if (j) { const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n; ti.push(a, a + n, b, b, a + n, b + n); } }
  const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); top.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2)); top.setIndex(ti); top.computeVertexNormals();
  const sp = [], si = [], lv = [[1, 0], [1.03, -.05], [1.03 + (flare - 1) * .5, -h * .5], [flare, -h], [.2, -h]];
  lv.forEach(([f, y], j) => { for (let i = 0; i < n; i++) { const d = (f - 1) * Math.min(ax, az); const [x, z] = ol[i], l = hypot(x, z) || 1; sp.push(f < 1 ? x * f : x + x / l * d, y, -(f < 1 ? z * f : z + z / l * d)); if (j) { const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n; si.push(a, a + n, b, b, a + n, b + n); } } });
  const side = new THREE.BufferGeometry(); side.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); side.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(sp.length / 3 * 2), 2)); side.setIndex(si); side.computeVertexNormals();
  return { top, side };
}
function legendAtlas(m) {
  const c = canvas(1024, 1024), g = c.getContext('2d'), k = m.keys, rects = []; g.textAlign = 'center'; g.textBaseline = 'middle';
  const face = k.ring || k.shape === 'round' ? '"Cutive Mono","CutiveMono",Georgia,serif' : '"Helvetica Neue",Arial,sans-serif', wt = k.ring ? '700' : '500';
  KEYS.forEach((q, i) => {
    const f = i - NCHAR, x = q.fn ? (f % 4) * 256 : (i % 8) * 128, y = q.fn ? 768 + (f >> 2) * 128 : (i >> 3) * 128, w = q.fn ? 256 : 128; rects.push([x / 1024 + .002, 1 - (y + 128) / 1024 + .002, w / 1024 - .004, .121]);
    g.fillStyle = q.id === 'space' ? k.space : q.fn ? (k.fnAccent?.[q.id] || k.fn) : k.color; g.fillRect(x, y, w, 128); g.fillStyle = q.fn ? (k.fnAccent?.[q.id] ? '#fff' : k.fnLegend) : k.legend;
    const cx = x + w / 2, cy = y + 64;
    if (q.fn) { const sx = 2 / (q.hw / .69) * .8, ws = q.label.split(' '); ws.forEach((t, j) => { g.save(); g.translate(cx, cy + (j - (ws.length - 1) / 2) * 30); g.scale(sx, 1); g.font = `600 ${q.hw < .7 ? 23 : q.hw < 1 ? 30 : 36}px ${face}`; g.fillText(t, 0, 2); g.restore(); }); }
    else if (/[a-z]/.test(q.lo)) { g.font = `${wt} 70px ${face}`; g.fillText(q.hi, cx, cy + 5); }
    else { g.font = `${wt} 44px ${face}`; g.fillText(q.hi, cx, cy - 23); g.fillText(q.lo, cx, cy + 29); }
  });
  return { t: tex(c, { srgb: true, rep: false }), rects };
}
function slugAtlas() { // raised, mirrored type: capital above, lower case below
  const c = canvas(1024, 1024), g = c.getContext('2d'); g.fillStyle = '#5d5f62'; g.fillRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.font = '700 58px CourierPrime'; g.fillStyle = '#e8e8e8';
  for (let i = 0; i < NCHAR; i++) { g.save(); g.translate((i % 8) * 128 + 64, (i >> 3) * 128); g.scale(-1.5, 1); g.fillText(KEYS[i].hi, 0, 50); g.fillText(KEYS[i].lo, 0, 108); g.restore(); } return tex(c, { srgb: true, rep: false });
}
function ballTexture() { const c = canvas(1024, 512), g = c.getContext('2d'); g.fillStyle = '#8d9094'; g.fillRect(0, 0, 1024, 512); g.font = '700 64px CourierPrime'; g.fillStyle = '#1d1e20'; g.textAlign = 'center'; const s = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz'; for (let r = 0; r < 4; r++) for (let i = 0; i < 22; i++) { g.save(); g.translate(i * 46.5 + 23, 165 + r * 72); g.scale(-1, 1); g.fillText(s[(r * 22 + i * 7) % s.length], 0, 0); g.restore(); } return tex(c, { srgb: true }); }
function label(text, { w, h, bg, fg, font = 'italic 700 Georgia', border }) { const c = canvas(1024, Math.round(1024 * h / w)), g = c.getContext('2d'), H = c.height; if (bg) { g.fillStyle = bg; g.fillRect(0, 0, 1024, H); } if (border) { g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(14, 14, 996, H - 28); } g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const [st, wt, ...f] = font.split(' '); let s = H * .66; g.font = `${st} ${wt} ${s}px ${f.join(' ')}`; const tw = g.measureText(text).width; if (tw > 900) { s *= 900 / tw; g.font = `${st} ${wt} ${s}px ${f.join(' ')}`; } g.fillText(text, 512, H * .54); return tex(c, { srgb: true, rep: false }); }

export class Machine {
  constructor(m) {
    this.m = m; this.electric = m.arch === 'electric'; this.frame = m.arch === 'frame';
    this.group = new THREE.Group(); this.carriage = new THREE.Group(); this.group.add(this.carriage); this.own = [];
    this.py = this.frame ? 13.1 : this.electric ? 11.9 : 11.4; this.pz = -3; this.R = this.frame ? 6.4 : 6.2; this.Rp = this.frame ? 1.85 : this.electric ? 1.75 : 1.6; this.PL = this.electric ? 26 : this.frame ? 27 : 24.6;
    this.P = V(0, this.py + this.Rp * sin(PRINT_ANGLE), this.pz + this.Rp * cos(PRINT_ANGLE));
    this.body = this.mine(bodyMaterial(m)); this.trim = mat(m.trim); this.accent = m.stripes ? this.mine(new THREE.MeshPhysicalMaterial({ color: m.stripes, metalness: .75, roughness: .35 })) : this.trim;
    this.keyY = new Float32Array(KEYS.length); this.ballYaw = 0; this.ballTilt = 0; this.headX = 0;
    this.buildKeys(); if (this.frame) this.buildFrame(); else this.buildShell();
    if (this.electric) this.buildBall(); else { 
      this.basket = new THREE.Group(); const n0 = this.group.children.length; this.buildTypebars(); const made = this.group.children.slice(n0, -3); this.group.add(this.basket); this.basket.add(...made); this.buildRibbon();
    }
    this.buildCarriage(); this.pose({ carX: 0, lift: 0, A: 0, lever: 0, bars: null, vib: 0, spool: 0 });
  }
  mine(x) { this.own.push(x); return x; }
  add(g, m, o) { const q = mesh(g, m, o); this.group.add(q); return q; }

  buildKeys() {
    const k = this.m.keys, { t, rects } = legendAtlas(this.m), glass = k.shape === 'round'; this.own.push(t);
    const top = this.mine(new THREE.MeshPhysicalMaterial({ map: t, roughness: glass ? .25 : .42, clearcoat: glass ? 1 : .35, clearcoatRoughness: glass ? .03 : .3 }));
    const side = this.mine(new THREE.MeshPhysicalMaterial({ color: k.color, roughness: .42, clearcoat: .3 })), sideFn = this.mine(new THREE.MeshPhysicalMaterial({ color: k.fn, roughness: .42, clearcoat: .3 }));
    this.levers = KEYS.map((q, i) => {
      const g = new THREE.Group(), PVY = 2.4, PVZ = -3, y = q.y - PVY, z = q.z - PVZ, space = q.id === 'space', hz = space ? .62 : k.shape === 'square' ? .72 : .69;
      const sq = k.shape === 'square', ol = outline(space ? q.hw : q.hw + (sq ? .06 : 0), hz, space ? .5 : sq ? .24 : .69), h = space ? .55 : glass ? .16 : k.shape === 'barrel' ? .75 : .55;
      const { top: tg, side: sg } = capGeometry(ol, { h, flare: glass ? 1 : k.shape === 'barrel' ? .98 : 1.16, dish: space ? -.14 : glass ? -.03 : sq ? .06 : .11, rect: rects[i] });
      const tilt = space ? 0 : .12; for (const a of [tg, sg]) { a.rotateX(tilt); a.translate(q.x, y, z); }
      const tm = mesh(tg, top); const sm = mesh(sg, q.fn ? sideFn : side); g.add(tm, sm); tm.userData.key = sm.userData.key = i;
      const steel = []; const bot = .35;
      for (const sx of space ? [-5, 5] : [0]) steel.push(box(.16, y - bot - h + .1, .42, q.x + sx, (y - h + bot) / 2 + .02, z));
      steel.push(box(space ? 10.2 : .16, .5, space ? .3 : z, q.x, bot, space ? z - .1 : z / 2)); if (space) steel.push(box(.18, .5, z, 0, bot, z / 2));
      if (k.ring && !space) steel.length; g.add(mesh(steel, mat('steel')));
      if (k.ring && !space) { const rg = tube(roundRect(q.hw * 2, hz * 2, Math.min(q.hw, hz) * .999).getSpacedPoints(40).slice(0, -1).map((p) => V(p.x, 0, -p.y)), .075, 48, true, 8); rg.rotateX(tilt); rg.translate(q.x, y - .01, z); const cup = capGeometry(outline(q.hw * .98, hz * .98, .67), { h: .2, flare: .55, dish: 0, rect: [0, 0, 0, 0] }).side; cup.rotateX(tilt); cup.translate(q.x, y - .1, z); const r = mesh([rg, cup], mat(k.ring)); r.userData.key = i; g.add(r); }
      g.position.set(0, PVY, PVZ); g.userData.reach = z; this.group.add(g); return g;
    });
  }

  buildShell() {
    const m = this.m, s = this.shell = new Shell(m), holes = [];
    const kx = 14.05; holes.push(holeRect(-kx, kx, 6.98, 16.55, .8));
    if (this.electric) holes.push(holeRect(-14.2, 14.2, -5.5, 4.1, 1)); else holes.push(holeArch(7.6, -.95, 5.5));
    if (m.spoolHoles) for (const x of [-11, 11]) holes.push(holeCircle(x, 2.1, 2.45));
    const c = canvas(2048, Math.round(2048 * PZW / PXW)), g = c.getContext('2d'), sx = c.width / PXW, sz = c.height / PZW; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (const h of holes) { g.beginPath(); h.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x - PX0) * sx, c.height - (z - PZ0) * sz)); g.fill(); }
    this.body.alphaMap = this.mine(tex(c, { rep: false })); this.body.alphaTest = .5; this.body.shadowSide = THREE.DoubleSide;
    this.add(s.geometry(), this.body);
    const solid = this.mine(this.body.clone()); solid.alphaMap = null; solid.alphaTest = 0; for (const k of ['bumpMap', 'roughnessMap']) if (solid[k]) { solid[k] = solid[k].clone(); solid[k].channel = 0; solid[k].repeat.setScalar(.12); solid[k].needsUpdate = true; this.own.push(solid[k]); } this.solid = solid;
    const rimM = m.rim === 'trim' ? this.trim : solid, rims = [], skirts = [];
    for (const h of holes) { const pts = h.map(([x, z]) => V(x, s.y(x, z) - .03, z)); rims.push(tube(pts, .13, pts.length * 2, true, 8));
      const p = [], q = []; pts.forEach((v, i) => { p.push(v.x, v.y, v.z, v.x, v.y - 1.3, v.z); const a = i * 2, b = ((i + 1) % pts.length) * 2; q.push(a, a + 1, b, b, a + 1, b + 1); }); const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); sg.setIndex(q); sg.computeVertexNormals(); skirts.push(sg); }
    this.add(rims, rimM); this.add(skirts, mat('inside'), { cast: false });
    const fl = new THREE.Shape(), fz = Array.from({ length: 41 }, (_, i) => lerp(s.zB + .12, s.zF - .3, i / 40)); fz.forEach((z, i) => fl[i ? 'lineTo' : 'moveTo'](s.halfW(z) - .15, -z)); fz.reverse().forEach((z) => fl.lineTo(-s.halfW(z) + .15, -z)); // floor pan follows the plan outline
    this.add(extrude(fl, .3, .02).rotateX(-PI / 2).translate(0, 1.05, 0), mat('inside'));
    const feet = []; for (const x of [-1, 1]) for (const z of [s.zF - 3, s.zB + 3]) feet.push(cylY(1, 1, x * (m.W / 2 - 3), .5, z)); this.add(feet, mat('black'));
    this.surfacePlate(label(m.name, { w: 5.4, h: .95, fg: m.trim === 'black' ? '#f4f2ec' : '#1b1b1d', bg: m.trim === 'black' ? '#161617' : m.trim === 'gold' || m.trim === 'brass' ? '#d9b05c' : '#cfd2d4', border: m.trim === 'black' ? null : '#55575a', font: m.year > 1949 ? 'normal 600 "Helvetica Neue",Arial' : 'italic 700 Georgia' }), this.electric ? 9.2 : 0, 6.05, 5.4, .95, 1);
    // hairline mouldings that follow the bodywork
    if (m.stripes) { const l = []; for (const dx of [0, .55, 1.1]) for (const sd of [-1, 1]) l.push(tube(Array.from({ length: 24 }, (_, i) => { const z = lerp(5.9, -.4, i / 23), x = sd * ((m.spoolHoles ? 13.75 : 9) + (m.spoolHoles ? dx * .45 : dx * 1.4)); return V(x, s.y(x, z) + .015, z); }), .055, 40)); this.add(l, this.accent); }
    if (['stream', 'hood', 'bubble', 'electric'].includes(m.profile)) { const e = []; for (const sd of [-1, 1]) e.push(tube(Array.from({ length: 40 }, (_, i) => { const z = lerp(s.zF - 1.2, s.zB + 1.5, i / 39); return V(sd * (s.halfW(z) + .02), 2.1, z); }), .1, 60)); e.push(tube(Array.from({ length: 30 }, (_, i) => { const x = lerp(-12.5, 12.5, i / 29); let z = s.zF; return V(x, 2.05, z - .02); }), .1, 30)); this.add(e, this.trim); }
    if (m.profile === 'slab' || m.profile === 'wedge') { const l = []; for (let i = 0; i < 9; i++) for (const sd of [-1, 1]) if (!m.spoolHoles) l.push(box(3.2, .06, .16, sd * 11.4, s.y(sd * 11.4, 1 + i * .45) + .01, 1 + i * .45)); if (l.length) this.add(l, mat('black')); }
    // levers and small controls either side of the keyboard
    const cl = [], cb = []; for (const [x, z] of [[-14.6, 9], [14.6, 9], [14.6, 11.5]]) { const y = s.y(x, z); cl.push(box(.22, .9, .3, x, y + .3, z)); cb.push(at(new THREE.SphereGeometry(.3, 16, 12), x, y + .85, z)); } this.add(cl, mat('steel')); this.add(cb, m.trim === 'black' ? mat('black') : this.trim);
  }
  surfacePlate(t, x, z, w, h, up = 0) {
    this.own.push(t); const s = this.shell, n = s.normal(x, z), g = extrude(roundRect(w, h, .15), .14, .04); const p = new THREE.Group();
    const plate = mesh(g, this.trim), face = mesh(new THREE.PlaneGeometry(w - .12, h - .12), this.mine(new THREE.MeshPhysicalMaterial({ map: t, metalness: .55, roughness: .35 })), { cast: false }); face.position.z = .075; p.add(plate, face);
    p.position.set(x, s.y(x, z), z).addScaledVector(n, .1 * up); const yv = V(0, 1, 0).addScaledVector(n, -n.y).normalize().negate(); const zz = n, xx = X.clone().addScaledVector(n, -n.x).normalize(), yy = zz.clone().cross(xx); p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, yy, zz)); this.group.add(p);
  }

  buildFrame() {
    const m = this.m, solid = this.solid = this.body; for (const k of ['bumpMap', 'roughnessMap']) if (solid[k]) { solid[k] = solid[k].clone(); solid[k].channel = 0; solid[k].repeat.setScalar(.12); solid[k].needsUpdate = true; this.own.push(solid[k]); }
    // cast base tray round the keyboard
    const base = roundRect(31, 28.5, 2.2); base.holes.push(roundRect(28.6, 25.6, 1.2, new THREE.Path())); const bg = extrude(base, 1.7, .3); bg.rotateX(-PI / 2); bg.translate(0, 1.75, 4); this.add(bg, solid);
    this.add([box(29, .25, 26.4, 0, 1.05, 4)], mat('inside'));
    // side plates, each with the big window onto the works
    const side = new THREE.Shape(); fillet([[10.2, 2.2, 0], [9.2, 4.2, 1.6], [7.7, 6.2, 1.2], [7.3, 10.6, 1.2], [5, 11.0, .8], [-2.2, 11.0, .6], [-8.6, 10.6, 1.6], [-9.2, 2.2, 0]]).forEach(([z, y], i) => side[i ? 'lineTo' : 'moveTo'](z, y)); side.closePath();
    const win = new THREE.Path(); win.absellipse(-.4, 6.3, 5.6, 2.9, 0, PI * 2); side.holes.push(win);
    for (const sd of [-1, 1]) { const g = extrude(side, .8, .18); g.rotateY(-PI / 2); g.translate(sd * 14.2, 0, 0); this.add(g, solid);
      const e = tube(Array.from({ length: 60 }, (_, i) => V(sd * 14.65, 6.3 + 3.02 * sin(i / 30 * PI), -.4 + 5.72 * cos(i / 30 * PI))), .07, 120, true); this.add(e, this.accent); }
    // front plate with the arch the typebars rise through
    const f = new THREE.Shape(); f.moveTo(-14.2, 0); f.lineTo(14.2, 0); f.lineTo(14.2, 4.3); f.lineTo(9.3, 4.3); f.absellipse(0, 4.3, 9.0, 2.2, 0, -PI, true); f.lineTo(-14.2, 4.3); f.closePath();
    const fg = extrude(f, .5, .12); fg.rotateX(-.1); fg.translate(0, 6.6, 6.75); this.add(fg, solid);
    const arch = tube(Array.from({ length: 50 }, (_, i) => { const t = -PI * i / 49; const h = 4.3 + 2.2 * sin(t); return V(8.98 * cos(t), 6.6 + h, 7.02 - h * .1); }), .09, 90); arch.translate(0, 0, .0); this.add(arch, this.trim);
    // deck carrying the spools
    const dk = []; for (const sd of [-1, 1]) dk.push(at(extrude(roundRect(5.4, 8.6, .8), .4, .1).rotateX(-PI / 2), sd * 11.6, 10.75, 3)); this.add(dk, solid);
    this.add([box(28, .5, 1.2, 0, 10.6, -7.9)], solid);
    const lab = (txt, w, h, x, y, z, font) => { const t = this.mine(label(txt, { w, h, fg: m.decal, font })); const q = mesh(new THREE.PlaneGeometry(w, h), this.mine(new THREE.MeshPhysicalMaterial({ map: t, transparent: true, metalness: .8, roughness: .35, depthWrite: false })), { cast: false }); q.position.set(x, y, z); q.rotation.x = -.1; this.group.add(q); };
    lab(m.name, 6.5, 1.0, 0, 8.1, 6.9, 'italic 700 Georgia'); lab('❦', 2, 1.6, -11.7, 8.9, 6.82, 'normal 400 Georgia'); lab('❦', 2, 1.6, 11.7, 8.9, 6.82, 'normal 400 Georgia');
    if (m.stripes) { const l = []; const y0 = 2.62; const rr = roundRect(30, 27.4, 1.8).getSpacedPoints(160); l.push(tube(rr.slice(0, -1).map((p) => V(p.x, y0, 4 - p.y)), .05, 320, true, 6)); for (const sd of [-1, 1]) l.push(tube([V(sd * 9.7, 10.4, 6.66), V(sd * 13.7, 10.4, 6.66), V(sd * 13.7, 7.9, 6.91), V(sd * 9.7, 7.9, 6.91)].flatMap((p, i, a) => { const n = a[(i + 1) % 4]; return Array.from({ length: 12 }, (_, k) => p.clone().lerp(n, k / 12)); }), .04, 200, true, 6)); this.add(l, this.accent); }
    const feet = []; for (const x of [-12.5, 12.5]) for (const z of [-7.5, 15.5]) feet.push(cylY(1.1, 1, x, .5, z)); this.add(feet, mat('black'));
  }

  buildTypebars() {
    const R = this.R, P = this.P, steel = mat('steel'), sa = this.mine(slugAtlas()), sm = this.mine(new THREE.MeshPhysicalMaterial({ map: sa, metalness: .9, roughness: .38 })); this.bars = [];
    const arm = merge([box(.1, R * .78, .34, 0, R * .40, .3), box(.09, R * .24, .2, 0, R * .86, .3), cylX(.2, .14, 0, 0, .3, 12)]);
    for (let i = 0; i < NCHAR; i++) {
      const row = KEYS[i].row; // bars interleave by keyboard column, as the linkages demand
      const order = this.order || (this.order = KEYS.slice(0, NCHAR).map((k, j) => [k.x + k.row * .01, j]).sort((a, b) => a[0] - b[0]).map((q) => q[1])), slot = order.indexOf(i), th = lerp(-FAN, FAN, slot / (NCHAR - 1));
      const piv = P.clone().addScaledVector(X, R * sin(th)).addScaledVector(U, -R * cos(th)), e = X.clone().multiplyScalar(-sin(th)).addScaledVector(U, cos(th)), hold = new THREE.Group();
      hold.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(e.clone().cross(N), e, N)); hold.position.copy(piv);
      const g = new THREE.Group(); g.add(mesh(arm, steel)); const s = new THREE.BoxGeometry(.27, .84, .32).translate(0, .21, 0), uv = s.attributes.uv; // the -Z side carries the type
      for (let v = 0; v < uv.count; v++) { const back = v >= 20, u = uv.getX(v), w = uv.getY(v); uv.setXY(v, ((i % 8) + (back ? u : .02)) / 8, 1 - ((i >> 3) + (back ? 1 - w : .02)) / 8); }
      const sl = mesh(s, sm); sl.position.set(0, R, .17); sl.rotation.z = -th * 1; g.add(sl); hold.add(g); this.group.add(hold); this.bars.push(g); g.rotation.x = REST; void row;
    }
    // slotted segment the bars pivot in
    const seg = new THREE.Shape(), a0 = -PI / 2 - FAN - .07, a1 = -PI / 2 + FAN + .07; seg.absarc(0, 0, R + 1.1, a0, a1, false); seg.absarc(0, 0, R - .35, a1, a0, true); const sg = extrude(seg, .55, .08), basis = new THREE.Matrix4().makeBasis(X, U, N).setPosition(P.clone().addScaledVector(N, -.45)); sg.applyMatrix4(basis); this.add(sg, mat('nickel'));
    const fins = []; for (let i = 0; i <= NCHAR; i++) { const th = lerp(-FAN, FAN, (i - .5) / (NCHAR - 1)), f = box(.07, 1.3, .55, 0, 0, 0); f.rotateZ(th); f.translate(R * sin(th) * 1.055, -R * cos(th) * 1.055, .1); fins.push(f); } const fg = merge(fins); fg.applyMatrix4(basis); this.add(fg, steel);
    // felt-topped rest the bars fall back on
    const rest = new THREE.Shape(); rest.absarc(0, 0, 1, 0, .001); const rp = Array.from({ length: 30 }, (_, i) => { const th = lerp(-FAN, FAN, i / 29), r = R * .55, piv = P.clone().addScaledVector(X, R * sin(th)).addScaledVector(U, -R * cos(th)), e = X.clone().multiplyScalar(-sin(th)).addScaledVector(U, cos(th)); return piv.addScaledVector(e, cos(REST) * r - .3 * sin(REST) - .22).addScaledVector(N, sin(REST) * r); }); this.add(tube(rp, .26, 60), mat('felt'));
    // type guide and alignment scale
    const gd = [], pl = P.clone().addScaledVector(U, -.62).addScaledVector(N, .12); for (const sd of [-1, 1]) { const b = box(.14, 1.1, .34, sd * .3, -.55, .1); gd.push(b); } const gm = merge(gd); gm.applyMatrix4(new THREE.Matrix4().makeBasis(X, U, N).setPosition(pl)); this.add(gm, mat('chrome'));
    const sc = canvas(1024, 128), q = sc.getContext('2d'); q.fillStyle = '#c9cccd'; q.fillRect(0, 0, 1024, 128); q.fillStyle = '#17181a'; for (let i = 0; i < 24; i++) q.fillRect(i * 1024 / 24 + 20, 0, 5, i % 5 ? 45 : 75); const st = this.mine(tex(sc, { srgb: true, rep: false }));
    for (const sd of [-1, 1]) { const g = extrude(roundRect(2.6, .5, .1), .06, .02), a = new THREE.Mesh(new THREE.PlaneGeometry(2.5, .42), this.mine(new THREE.MeshPhysicalMaterial({ map: st, metalness: .6, roughness: .4 }))), h = new THREE.Group(); a.position.z = .035; h.add(mesh(g, mat('chrome')), a); h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, U, N)); h.position.copy(P).addScaledVector(U, -.62).addScaledVector(N, .14); h.position.x = sd * 1.75; this.group.add(h); }
  }

  buildRibbon() {
    const m = this.m, sy = this.frame ? 11.5 : m.spoolHoles ? this.shell.y(11, 2.1) + .15 : 5.5, sx = this.frame ? 11.4 : m.spoolHoles ? 11 : 10, sz = this.frame ? 3 : 2.1; this.spools = []; this.sp = [sx, sy, sz];
    const cap = m.spoolCap ? this.mine(new THREE.MeshPhysicalMaterial({ color: m.spoolCap, roughness: .35, clearcoat: .3 })) : mat(m.trim === 'black' ? 'steel' : m.trim);
    for (const sd of [-1, 1]) { const g = new THREE.Group(), fl = new THREE.Shape(); fl.absarc(0, 0, 2.15, 0, PI * 2); if (!m.spoolCap) for (let i = 0; i < 5; i++) { const h = new THREE.Path(), a = i / 5 * PI * 2; h.absarc(1.35 * cos(a), 1.35 * sin(a), .42, 0, PI * 2); fl.holes.push(h); } const f = extrude(fl, .08, .02).rotateX(-PI / 2);
      g.add(mesh([f.clone().translate(0, .72, 0), f.translate(0, -.72, 0), cylY(.42, 1.75, 0, .12, 0), box(.95, .12, .16, 0, 1.0, 0)], cap)); const w = mesh(cylY(1, 1.3), mat('ribbon')); g.add(w); g.position.set(sd * sx, sy, sz); g.userData.wound = w; this.group.add(g); this.spools.push(g); }
    const n = 48, g = this.rib = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3)); const ix = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(ix);
    const rm = mat('ribbon'); this.ribMesh = mesh(g, rm); this.ribMesh.frustumCulled = false; this.group.add(this.ribMesh);
    this.vib = new THREE.Group(); const vb = [box(.12, 1.7, .08, -.75, 0, .1), box(.12, 1.7, .08, .75, 0, .1), box(1.62, .14, .08, 0, -.85, .1), box(.3, 2.2, .1, 0, -1.9, .1)]; this.vib.add(mesh(vb, mat('chrome'))); this.vib.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, U, N)); this.group.add(this.vib);
    this.gp = [5.2, this.P.y - 1.5, this.P.z + .85]; const gp = []; for (const sd of [-1, 1]) { gp.push(cylY(.11, 1.9, sd * 5.2, this.gp[1], this.gp[2] + .13, 12), cylY(.2, .1, sd * 5.2, this.gp[1] + .95, this.gp[2] + .13, 12), box(.16, 3, .16, sd * 5.2, this.gp[1] - 2.2, this.gp[2] + .13)); } this.add(gp, mat('chrome'));
    this.lastVib = -1;
  }
  poseRibbon(v, spool) {
    if (abs(v - this.lastVib) > 1e-4) {
      this.lastVib = v; const P = this.P, up = -1.5 + 1.42 * v, vp = P.clone().addScaledVector(U, up).addScaledVector(N, .16), hs = .62, [sx, sy, sz] = this.sp, [gx, gy, gz] = this.gp; this.vib.position.copy(vp).addScaledVector(N, .04);
      const half = [[.0, vp.y, vp.z, 1], [.75, vp.y, vp.z, 1], [gx, gy, gz, .3], [sx - .3, sy, sz - 1.7, 0]], a = this.rib.attributes.position.array, no = this.rib.attributes.normal.array, n = 48;
      for (let i = 0; i < n; i++) { const s = i / (n - 1) * 2 - 1, d = abs(s) * 3, k = Math.min(2, d | 0), f = d - k, p = half[k], q = half[k + 1], x = lerp(p[0], q[0], f) * sign(s), sag = k ? -.06 * sin(f * PI) : 0, y = lerp(p[1], q[1], f) + sag, z = lerp(p[2], q[2], f), t = lerp(p[3], q[3], f), uy = lerp(1, U.y, t), uz = U.z * t; a.set([x, y + hs * uy, z + hs * uz, x, y - hs * uy, z - hs * uz], i * 6); no.set([0, .1, 1, 0, .1, 1], i * 6); }
      this.rib.attributes.position.needsUpdate = this.rib.attributes.normal.needsUpdate = true;
    }
    this.spools.forEach((g, i) => { const f = i ? 1 - spool : spool, r = lerp(.7, 1.85, Math.sqrt(clamp(f, 0, 1))); g.rotation.y = -spool * 160; g.userData.wound.scale.set(r, 1, r); });
  }

  buildBall() {
    const P = this.P, h = this.head = new THREE.Group(), r = 1.62; this.group.add(h); this.ball = new THREE.Group(); this.ballR = r;
    const bt = this.mine(ballTexture()), bm = this.mine(new THREE.MeshPhysicalMaterial({ map: bt, metalness: .95, roughness: .28, bumpMap: bt, bumpScale: -2 }));
    const sp = new THREE.SphereGeometry(r, 48, 32, 0, PI * 2, .55, PI * .62), cap = cylY(.62, .55, 0, r * .93, 0), lev = box(1.5, .12, .3, .2, r * 1.12, 0); this.ball.add(mesh([sp], bm), mesh([cylY(r * .53, .1, 0, r * .85, 0)], mat('nickel')), mesh([cap, lev], mat('black')));
    this.ballHold = new THREE.Group(); this.ballHold.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, U, N)); this.ballHold.add(this.ball); h.add(this.ballHold);
    h.add(mesh([box(3.6, .5, 4.4, 0, P.y - 3.6, 2.2), box(.4, 2.8, .5, -1.5, P.y - 2.2, .9), box(.4, 2.8, .5, 1.5, P.y - 2.2, .9), cylX(.45, 3.4, 0, P.y - 2.3, 1.2)], mat('steel')), mesh([at(extrude(roundRect(4.6, 2.2, .3), .7, .1).rotateX(-PI / 2 + .2), 0, P.y - 2.55, 3.3)], mat('black')));
    const lb = this.mine(label('CARBON FILM', { w: 3, h: .6, fg: '#d8d8d2', bg: '#7c1c18', font: 'normal 700 Arial' })), lp = new THREE.Mesh(new THREE.PlaneGeometry(3, .6), this.mine(new THREE.MeshStandardMaterial({ map: lb, roughness: .6 }))); lp.rotation.x = -PI / 2 + .2; lp.position.set(0, P.y - 2.17, 3.3); h.add(lp);
    this.ribArm = new THREE.Group(); const ra = [box(.08, .5, 3, -2.0, 0, 1.6), box(.08, .5, 3, 2.0, 0, 1.6)]; this.ribArm.add(mesh(ra, mat('chrome'))); const rb = mesh(new THREE.BoxGeometry(4, .48, .03), mat('ribbon')); this.ribArm.add(rb); this.ribArm.quaternion.copy(this.ballHold.quaternion); h.add(this.ribArm);
    h.add(mesh([box(.05, .42, .05, -.55, P.y - .75, P.z + .22), box(.05, .42, .05, .55, P.y - .75, P.z + .22), box(3, .34, .05, 0, P.y - 1.05, P.z + .28)], mat('clear'), { cast: false }));
    this.add([cylX(.28, 27, 0, P.y - 3.9, 1), cylX(.28, 27, 0, P.y - 3.9, 3.4), cylX(.16, 27, 0, P.y - 4.4, 2.2)], mat('chrome')); this.add([box(27, .3, 6, 0, P.y - 5.4, 1.4)], mat('inside'));
  }

  buildCarriage() {
    const m = this.m, C = this.carriage, py = this.py, pz = this.pz, R = this.Rp, PL = this.PL, H = PL / 2, solid = this.solid, el = this.electric, add = (g, mt, o) => { const q = mesh(g, mt, o); C.add(q); return q; };
    const plat = this.platen = new THREE.Group(); plat.position.set(0, py, pz); C.add(plat); plat.add(mesh(cylX(R, PL, 0, 0, 0, 64), this.mine(rubber(m.platen))));
    plat.add(mesh([cylX(R * .97, .12, -H - .05, 0, 0, 48), cylX(R * .97, .12, H + .05, 0, 0, 48), cylX(.32, PL + 5, 0, 0, 0, 20)], mat('steel')));
    const kx = H + (el ? 2.6 : 2.2), knob = []; for (const sd of [-1, 1]) { const s = new THREE.Shape(); for (let i = 0; i < 72; i++) { const a = i / 72 * PI * 2, r = i % 2 ? 1.42 : 1.5; s[i ? 'lineTo' : 'moveTo'](r * cos(a), r * sin(a)); } knob.push(extrude(s, 1.35, .18).rotateY(PI / 2).translate(sd * kx, 0, 0)); } const kn = mesh(knob, mat('black')); kn.userData.knob = true; plat.add(kn); plat.add(mesh([cylX(.75, .1, -kx - .7, 0, 0), cylX(.75, .1, kx + .7, 0, 0)], this.trim));
    // ends and chassis
    const e = new THREE.Shape(); fillet([[pz + R + .3, py - 2.2, 0], [pz + R + .75, py + .6, 1.2], [pz + .4, py + R + .55, 1.4], [pz - R - 1.4, py + R + .1, 1.4], [pz - R - 2.6, py - 2.2, 0]]).forEach(([z, y], i) => e[i ? 'lineTo' : 'moveTo'](-z, y)); e.closePath();
    const ends = []; for (const sd of [-1, 1]) ends.push(extrude(e, .75, .16).rotateY(PI / 2).translate(sd * (H + .65), 0, 0)); add(ends, solid);
    if (!el) { add([box(PL + 2, .5, 1, 0, py - 2.35, pz - 2.6), box(PL + 2, .35, .5, 0, py - 2.35, pz + .1)], solid); this.add([box(30, .5, .7, 0, py - 2.95, pz - 3), box(30, .35, .5, 0, py - 2.95, pz - .3)], mat('steel')); const rk = []; for (let i = 0; i < 90; i++) rk.push(box(.12, .22, .3, -H + i * PL / 90, py - 2.68, pz - 3.3)); add(rk, mat('steel')); }
    // paper table and its rest arms
    const w = PL - 2, tb = new THREE.Shape(); roundRect(w, 6.4, m.year < 1930 ? .7 : 1.6, tb); const tg = extrude(tb, .22, .07), lean = 25 * PI / 180, d = [0, cos(lean), -sin(lean)], by = py - .05, bz = pz - R * .906 - .75; tg.translate(0, 3.1, 0); tg.rotateX(-lean); tg.translate(0, by, bz); add(tg, solid);
    const arms = []; for (const x of [-3.2, 3.2]) arms.push(rod(V(x, by + d[1] * 5, bz + d[2] * 5 - .3), V(x, by + d[1] * 11.5, bz + d[2] * 11.5 - 1), .09)); arms.push(rod(V(-3.2, by + d[1] * 11.5, bz + d[2] * 11.5 - 1), V(3.2, by + d[1] * 11.5, bz + d[2] * 11.5 - 1), .09)); add(arms, mat('chrome'));
    // bail: seated on the outgoing sheet a few lines above the print point
    const OUT = 34 * PI / 180, q = 1.35, off = .19, bY = py + R * sin(OUT) + cos(OUT) * q + sin(OUT) * off, bZ = pz + R * cos(OUT) - sin(OUT) * q + cos(OUT) * off; add([cylX(.11, PL + 1, 0, bY, bZ, 12), rod(V(-H - .3, bY, bZ), V(-H - .3, py, pz + .5), .12), rod(V(H + .3, bY, bZ), V(H + .3, py, pz + .5), .12)], mat('chrome')); add([cylX(.3, 1, -7.4, bY, bZ + .08, 20), cylX(.3, 1, 7.4, bY, bZ + .08, 20)], mat('black'));
    // carriage-return lever
    if (!el) { const L = this.lever = new THREE.Group(); L.position.set(-H - .7, py + 1.1, pz + .6); const old = this.frame; const pts = old ? [V(0, 0, 0), V(-1.4, .5, .8), V(-2.4, 1.6, 2.4), V(-2.9, 2.6, 4.6)] : [V(0, 0, 0), V(-1.6, .4, 1), V(-3.3, 1.0, 2.6), V(-4.4, 1.7, 5)]; const g = [tube(pts, .19, 40), cylY(.55, .5)], end = pts.at(-1); L.add(mesh(g, this.trim)); const tab = mesh(at(extrude(roundRect(.8, 2.2, .38), .24, .08).rotateX(-PI / 2 + .35), end.x, end.y + .1, end.z + .6), this.trim); L.add(tab); L.traverse((o) => { o.userData.lever = true; }); C.add(L); }
    // margin rail and stops
    add([box(PL, .16, .3, 0, py + R + .1, pz - R - 1.35)], mat('steel')); add([box(.5, .5, .5, -H * .72, py + R + .3, pz - R - 1.35), box(.5, .5, .5, H * .72, py + R + .3, pz - R - 1.35)], this.trim);
  }

  // Applies a full mechanical state. bars[i] runs 0 (rest) to 1 (on the platen).
  pose(s) {
    if (this.electric) {
      this.head.position.x = s.carX; const P = this.P, gap = (1 - s.vib) * .75, r = this.ballR; this.ballHold.position.set(0, P.y, P.z).addScaledVector(N, r + .05 + gap).addScaledVector(U, -gap * .5); this.ballHold.rotation.z = 0; this.ball.rotation.set(this.ballTilt, this.ballYaw, 0); this.ribArm.position.set(0, P.y, P.z).addScaledVector(N, .1).addScaledVector(U, -1.0 + s.vib * .95);
    } else { this.carriage.position.x = s.carX; if (this.lever) this.lever.rotation.y = s.lever * .75; this.poseRibbon(s.vib, s.spool); if (s.bars) for (let i = 0; i < NCHAR; i++) this.bars[i].rotation.x = REST * (1 - s.bars[i]); }
    if (this.m.shift === 'carriage') this.carriage.position.y = s.lift * .42; else if (this.basket) this.basket.position.set(0, -.42 * s.lift * U.y, -.42 * s.lift * U.z); this.platen.rotation.x = -s.A / this.Rp;
  }
  poseKey(i, d) { if (this.keyY[i] === d) return; this.keyY[i] = d; const g = this.levers[i]; g.rotation.x = d * TRAVEL / g.userData.reach; }
  dispose() { this.group.traverse((o) => o.geometry?.dispose()); this.own.forEach((x) => x.dispose()); this.group.removeFromParent(); }
}
export { hash, rng, wood, KEY_INDEX };
