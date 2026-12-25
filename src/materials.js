import * as THREE from 'three';
import { rng, canvas, clamp, lerp } from './util.js';
const tex = (c, { srgb = false, rep = true } = {}) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
export { tex };
const memo = new Map(); const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
function gray(n, f) { const c = canvas(n, n), g = c.getContext('2d'), im = g.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = clamp(f(x / n, y / n) * 255, 0, 255), i = (y * n + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); return c; }
export function tileNoise(seed) { // periodic value noise
  const r = rng(seed), P = 256, t = Float32Array.from({ length: P * P }, r);
  return (x, y, f) => { x *= f; y *= f; const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy, s = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v), at = (a, b) => t[(((b % f) + f) % f) * P + (((a % f) + f) % f)]; return lerp(lerp(at(ix, iy), at(ix + 1, iy), s), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), s), q); };
}
function worley(seed, f) { const r = rng(seed), p = Array.from({ length: f * f }, () => [r(), r()]); return (x, y) => { x *= f; y *= f; const ix = x | 0, iy = y | 0; let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = p[((iy + j + f) % f) * f + ((ix + i + f) % f)], d = Math.hypot(ix + i + q[0] - x, iy + j + q[1] - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return [a, b]; }; }
const crackle = () => once('crackle', () => { const w = worley(5, 40), n = tileNoise(3); return tex(gray(512, (x, y) => { const d = n(x, y, 24) * .02, [a, b] = w((x + d) % 1, (y + d) % 1); return clamp((b - a) * 2.4, 0, 1) * .8 + n(x, y, 128) * .2; })); });
const hammer = () => once('hammer', () => { const w = worley(9, 22); return tex(gray(512, (x, y) => { const [a] = w(x, y); return clamp(1 - a * a * 1.3, 0, 1); })); });
const smudge = () => once('smudge', () => { const n = tileNoise(8); return tex(gray(512, (x, y) => .55 + .3 * n(x, y, 5) + .15 * n(x, y, 30) + (n(x, y, 200) > .93 ? .12 : 0))); });
const brushed = () => once('brushed', () => { const n = tileNoise(12); return tex(gray(256, (x, y) => .55 + .45 * n(x, y * .02, 200))); });
const orange = () => once('orange', () => { const n = tileNoise(4); return tex(gray(256, (x, y) => n(x, y, 40) * .6 + n(x, y, 90) * .4)); });
export const wood = () => once('wood', () => {
  const N = 1024, c = canvas(N, N), g = c.getContext('2d'), im = g.createImageData(N, N), n = tileNoise(21), k = tileNoise(33);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, pl = Math.floor(v * 4), off = pl * .37, w = n(u + off, v, 4) * .6 + n(u + off, v, 9) * .25, ring = .5 + .5 * Math.sin((v * 46 + w * 13 + pl * 2) * 2.2), pore = k(u * .12 + off, v, 230) > .8 ? .8 : 1;
    const e = Math.min((v * 4) % 1, 1 - (v * 4) % 1), seam = e < .006 ? .35 : 1, t = (.6 + ring * .16 + n(u, v, 60) * .12 + (pl % 2) * .07) * pore * seam, i = (y * N + x) * 4;
    im.data[i] = 150 * t + 14; im.data[i + 1] = 104 * t + 9; im.data[i + 2] = 68 * t + 6; im.data[i + 3] = 255;
  } g.putImageData(im, 0, 0); return tex(c, { srgb: true });
});
const P = (o) => new THREE.MeshPhysicalMaterial(o);
const shared = {
  chrome: () => P({ color: '#e4e7ea', metalness: 1, roughness: .16, roughnessMap: smudge() }), nickel: () => P({ color: '#cbc5b8', metalness: 1, roughness: .34, roughnessMap: smudge() }),
  brass: () => P({ color: '#c99a45', metalness: 1, roughness: .32, roughnessMap: smudge() }), gold: () => P({ color: '#e6b14a', metalness: 1, roughness: .2, roughnessMap: smudge() }),
  steel: () => P({ color: '#c3c6c9', metalness: 1, roughness: .42, roughnessMap: brushed() }), darksteel: () => P({ color: '#45474b', metalness: 1, roughness: .5, roughnessMap: smudge() }),
  black: () => P({ color: '#131315', metalness: .1, roughness: .45, clearcoat: .3 }), inside: () => P({ color: '#0a0a0b', metalness: .3, roughness: .85, side: THREE.DoubleSide }),
  ribbon: () => P({ color: '#0d0c10', roughness: .95, side: THREE.DoubleSide, sheen: .4 }), clear: () => P({ color: '#fff', roughness: .05, transparent: true, opacity: .16, clearcoat: 1 }), felt: () => P({ color: '#26322b', roughness: 1 }),
  bellred: () => P({ color: '#a11d1d', roughness: .8 }),
};
export const mat = (n) => once('m:' + n, shared[n]);
export function rubber(color) { return P({ color, roughness: .78, bumpMap: orange(), bumpScale: .4 }); }
export function bodyMaterial(m) {
  const color = m.color, ch = (t) => { const c = t.clone(); c.channel = 1; c.needsUpdate = true; return c; };
  const o = { gloss: { roughness: .3, metalness: .15, clearcoat: 1, clearcoatRoughness: .07 }, satin: { roughness: .46, metalness: .22, clearcoat: .35, clearcoatRoughness: .35 },
    crackle: { roughness: .5, metalness: .2, clearcoat: .5, clearcoatRoughness: .3 }, hammer: { roughness: .32, metalness: .65, clearcoat: .6, clearcoatRoughness: .15 },
    metal: { roughness: .17, metalness: 1 }, plastic: { roughness: .36, metalness: 0, clearcoat: .25, clearcoatRoughness: .2 } }[m.finish];
  const mt = P({ color, ...o, side: THREE.DoubleSide });
  mt.roughnessMap = ch(smudge());
  if (m.finish === 'crackle') { mt.bumpMap = ch(crackle()); mt.bumpScale = 3; } else if (m.finish === 'hammer') { mt.bumpMap = ch(hammer()); mt.bumpScale = 5; } else if (m.finish !== 'metal') { mt.bumpMap = ch(orange()); mt.bumpScale = m.finish === 'gloss' ? .05 : .2; }
  return mt;
}
export const paperBump = () => once('pbump', () => { const n = tileNoise(14), t = tex(gray(256, (x, y) => n(x, y, 60) * .5 + n(x, y, 128) * .5)); t.repeat.set(9, 12); return t; });
