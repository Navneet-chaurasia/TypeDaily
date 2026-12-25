// The page as a real 300-dpi US Letter sheet. Strokes are stored as data and rendered deterministically from a seed,
// so a saved page redraws identically, and backspacing over a letter really overstrikes it.
import { rng, hash, canvas, clamp } from './util.js';
import { modelById } from './models.js';
export const PW = 2550, PH = 3300, DPI = 300, CM = DPI / 2.54, LINE = 50;
export const MARGIN = { l: 300, r: 2250, t: 300, b: 3000 };
export const PAPERS = {
  ivory: { name: 'Ivory bond', c: [246, 240, 224], grain: 5, age: .25 }, white: { name: 'White', c: [250, 249, 245], grain: 3, age: 0 },
  aged: { name: 'Aged', c: [231, 214, 178], grain: 8, age: 1 }, airmail: { name: 'Airmail blue', c: [218, 230, 238], grain: 4, age: .1 },
  kraft: { name: 'Kraft', c: [204, 172, 130], grain: 13, age: .4 }, rose: { name: 'Rose', c: [244, 221, 216], grain: 5, age: .15 },
};
export const INKS = { black: '#17161a', red: '#a3161b', blue: '#1d2f78', green: '#17502f', purple: '#51246f' };
const paperCache = new Map();
export function paperBase(kind) {
  if (paperCache.has(kind)) return paperCache.get(kind);
  const p = PAPERS[kind] || PAPERS.ivory, c = canvas(PW, PH), g = c.getContext('2d'), r = rng(hash(kind));
  g.fillStyle = `rgb(${p.c})`; g.fillRect(0, 0, PW, PH);
  const T = 512, t = canvas(T, T), tg = t.getContext('2d'), im = tg.createImageData(T, T);
  for (let i = 0; i < T * T; i++) { const v = r(); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v > .5 ? 255 : 0; im.data[i * 4 + 3] = Math.abs(v - .5) * p.grain; }
  tg.putImageData(im, 0, 0);
  tg.lineWidth = 1;
  for (let i = 0; i < 260; i++) { // fibres
    tg.strokeStyle = `rgba(${r() > .5 ? '90,70,45' : '255,255,255'},${.03 + r() * .012 * p.grain})`; const x = r() * T, y = r() * T, a = r() * 6.28, l = 8 + r() * 26;
    tg.beginPath(); tg.moveTo(x, y); tg.quadraticCurveTo(x + Math.cos(a) * l / 2 + r() * 6, y + Math.sin(a) * l / 2, x + Math.cos(a) * l, y + Math.sin(a) * l); tg.stroke();
  }
  g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, PW, PH);
  for (let i = 0; i < 40; i++) { // broad tonal drift
    const x = r() * PW, y = r() * PH, R = 200 + r() * 700, q = g.createRadialGradient(x, y, 0, x, y, R), a = .012 + p.age * .02;
    q.addColorStop(0, `rgba(${r() > .5 ? '120,85,40' : '255,255,255'},${a})`); q.addColorStop(1, 'rgba(120,85,40,0)'); g.fillStyle = q; g.fillRect(0, 0, PW, PH);
  }
  if (p.age) for (const [x0, y0, x1, y1] of [[0, 0, 260, 0], [PW, 0, PW - 260, 0], [0, 0, 0, 260], [0, PH, 0, PH - 260]]) {
    const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, `rgba(125,85,35,${.16 * p.age})`); q.addColorStop(1, 'rgba(125,85,35,0)'); g.fillStyle = q; g.fillRect(0, 0, PW, PH);
  }
  paperCache.set(kind, c); return c;
}

let weave; // ribbon weave and ink starvation mask
function weaveTex() {
  if (weave) return weave;
  const T = 512; weave = canvas(T, T); const g = weave.getContext('2d'), im = g.createImageData(T, T), r = rng(77);
  const low = Array.from({ length: 65 * 65 }, r);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const fx = x / 8, fy = y / 8, ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy;
    const n = (low[iy * 65 + ix] * (1 - u) + low[iy * 65 + ix + 1] * u) * (1 - v) + (low[(iy + 1) * 65 + ix] * (1 - u) + low[(iy + 1) * 65 + ix + 1] * u) * v;
    const w = .5 + .25 * Math.sin(x * 1.75) + .25 * Math.sin(y * 1.75);
    const a = clamp((n - .55) * 1.5 + (w - .5) * .3 + (r() - .5) * .5, 0, 1);
    im.data[(y * T + x) * 4 + 3] = a * 255;
  }
  g.putImageData(im, 0, 0); return weave;
}
const sizes = new Map();
function fontFor(m) {
  const key = m.font + m.pitch;
  if (!sizes.has(key)) { const g = canvas(8, 8).getContext('2d'); g.font = `100px "${m.font}"`; sizes.set(key, Math.min(56, (300 / m.pitch) / (g.measureText('n').width / 100))); }
  return `${sizes.get(key)}px "${m.font}"`;
}
const TW = 84, TH = 96, tmp = canvas(TW, TH), tg = tmp.getContext('2d', { willReadFrequently: true });
export function drawStroke(g, s) {
  const r = rng(s.s), m = modelById(s.m);
  if (s.k === '\b') { // correction tape
    g.save(); g.translate(s.x, s.y); g.rotate((r() - .5) * .04); g.globalAlpha = .93; g.fillStyle = '#fbf9f2'; const w = s.w || 30;
    g.beginPath(); g.moveTo(-w / 2 - 2, -36); for (let i = 1; i <= 6; i++) g.lineTo(-w / 2 - 2 + (w + 4) * i / 6, -36 + (r() - .5) * 2.5);
    for (let i = 6; i >= 0; i--) g.lineTo(-w / 2 - 2 + (w + 4) * i / 6, 13 + (r() - .5) * 2.5); g.fill(); g.restore(); return;
  }
  const bar = rng(hash(m.id + s.k)), el = m.arch === 'electric' ? .15 : m.wear + .55; // each slug has its own permanent misalignment
  const dx = ((bar() - .5) * 3 + (r() - .5) * 1.2) * el, dy = ((bar() - .5) * 4 + (r() - .5) * 1.2) * el, rot = ((bar() - .5) * .045 + (r() - .5) * .01) * el, tilt = (bar() - .5) * el;
  tg.globalCompositeOperation = 'source-over'; tg.globalAlpha = 1; tg.clearRect(0, 0, TW, TH);
  tg.save(); tg.translate(TW / 2 + dx, 62 + dy); tg.rotate(rot); tg.font = fontFor(m); tg.textAlign = 'center'; tg.textBaseline = 'alphabetic';
  tg.fillStyle = tg.strokeStyle = INKS[s.c] || INKS.black; tg.shadowColor = tg.fillStyle; tg.shadowBlur = 1.6 + s.p; tg.lineWidth = .5 + s.p * .9; tg.lineJoin = 'round';
  tg.fillText(s.k, 0, 0); tg.strokeText(s.k, 0, 0); tg.restore();
  tg.globalCompositeOperation = 'destination-out'; // starve the ink
  tg.globalAlpha = clamp(.6 - s.p * .48, .1, .5) * (m.arch === 'electric' ? .4 : 1); tg.drawImage(weaveTex(), r() * 420 | 0, r() * 410 | 0, TW, TH, 0, 0, TW, TH);
  const q = tg.createLinearGradient(TW / 2 - 16 * Math.sign(tilt || 1), 20, TW / 2 + 16 * Math.sign(tilt || 1), 74); q.addColorStop(0, `rgba(0,0,0,${Math.abs(tilt) * .8})`); q.addColorStop(.75, 'rgba(0,0,0,0)');
  tg.globalAlpha = 1; tg.fillStyle = q; tg.fillRect(0, 0, TW, TH);
  const x = Math.round(s.x - TW / 2), y = Math.round(s.y - 62);
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = clamp(.86 + s.p * .13, 0, .98); g.drawImage(tmp, x, y); g.restore();
}
export const strokeRect = (s) => { const x = clamp(Math.round(s.x - 44), 0, PW - 88), y = clamp(Math.round(s.y - 64), 0, PH - 100); return [x, y, 88, 100]; };
export function renderPage(page, paper, target) {
  const c = target || canvas(PW, PH), g = c.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.drawImage(paperBase(paper), 0, 0);
  for (const s of page.strokes) drawStroke(g, s); return c;
}
export function pageText(page) {
  const rows = new Map();
  for (const s of page.strokes) {
    const y = Math.round(s.y / 25); if (!rows.has(y)) rows.set(y, new Map());
    const row = rows.get(y), k = Math.round(s.x / 5); if (s.k === '\b') { for (const q of row.keys()) if (Math.abs(q - k) < 3) row.delete(q); } else row.set(k, s);
  }
  return [...rows].sort((a, b) => a[0] - b[0]).map(([, row]) => {
    let out = '', last = null;
    for (const [k, s] of [...row].sort((a, b) => a[0] - b[0])) { const w = 60 / modelById(s.m).pitch; if (last !== null) out += ' '.repeat(Math.max(0, Math.round((k - last) / w) - 1)); out += s.k; last = k; }
    return out;
  }).join('\n');
}
