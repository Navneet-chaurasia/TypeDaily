// Documents live only in this browser (IndexedDB). Exports are generated on demand from the stroke data.
import { renderPage, pageText, PW, PH, MARGIN } from './ink.js';
import { canvas } from './util.js';
let dbp; const db = () => (dbp ||= new Promise((ok, no) => { const r = indexedDB.open('typewriter-studio', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const run = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('docs', mode), q = f(t.objectStore('docs')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const saveDoc = (d) => run('readwrite', (s) => s.put(d)), getDoc = (id) => run('readonly', (s) => s.get(id)), deleteDoc = (id) => run('readwrite', (s) => s.delete(id));
export const listDocs = async () => (await run('readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
export const newDoc = (model, paper) => ({ id: crypto.randomUUID?.() || String(Date.now()) + Math.random(), title: '', created: Date.now(), updated: Date.now(), model, paper, pages: [{ strokes: [], x: 0, y: MARGIN.t }] });
export const isEmpty = (d) => d.pages.every((p) => !p.strokes.length);
export const docText = (d) => d.pages.map(pageText).join('\n\n');
export const autoTitle = (d) => docText(d).split('\n').map((s) => s.trim()).find(Boolean)?.slice(0, 60) || 'Untitled page';
export function thumb(src) { const c = canvas(340, 440), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, 340, 440); return c.toDataURL('image/jpeg', .85); }
export const toBlob = (c, type = 'image/jpeg', q = .93) => new Promise((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('Could not encode image')), type, q));
export const pageCanvas = (d, i) => renderPage(d.pages[i], d.paper);
export function half(c) { const o = canvas(PW / 2, PH / 2), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, PW / 2, PH / 2); return o; }
export function socialCard(d, i, woodImg) { // 1080x1350 portrait: the sheet lying on the desk, cropped to what was written
  const pg = pageCanvas(d, i), W = 1080, H = 1350, c = canvas(W, H), g = c.getContext('2d'), st = d.pages[i].strokes, last = st.reduce((a, s) => Math.max(a, s.y), MARGIN.t), wide = st.reduce((a, s) => Math.max(a, s.x), 900); g.drawImage(woodImg, 0, 0, 512, 640, 0, 0, W, H);
  const v = g.createRadialGradient(W * .4, H * .3, 100, W / 2, H / 2, H * .8); v.addColorStop(0, 'rgba(255,220,170,.22)'); v.addColorStop(1, 'rgba(0,0,0,.62)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  // zoom so short notes stay readable in a feed; long letters show the whole sheet
  const k = Math.min(.8, Math.max(940 / PW, Math.min(1010 / (wide + 230), 1260 / (last + 260)))), w = k * PW, h = k * PH; g.translate(w <= 1000 ? W / 2 : 45 + w / 2, h <= 1230 ? H / 2 : 60 + h / 2); g.rotate(-.014); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 50; g.shadowOffsetX = 14; g.shadowOffsetY = 26; g.imageSmoothingQuality = 'high'; g.drawImage(pg, -w / 2, -h / 2, w, h); return c;
}
export async function pdf(d) { // minimal PDF: one JPEG per Letter page
  const enc = new TextEncoder(), parts = [], off = []; let len = 0; const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; }, obj = (n, f) => { off[n] = len; put(`${n} 0 obj\n`); f(); put('\nendobj\n'); }; put('%PDF-1.4\n%\u00e2\u00e3\n'); const n = d.pages.length;
  obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => put(`<</Type/Pages/Count ${n}/Kids[${d.pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`));
  for (let i = 0; i < n; i++) { const jpg = new Uint8Array(await (await toBlob(pageCanvas(d, i))).arrayBuffer()), k = 3 + i * 3, s = 'q 612 0 0 792 0 0 cm /I Do Q'; obj(k, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</XObject<</I ${k + 1} 0 R>>>>/Contents ${k + 2} 0 R>>`)); obj(k + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${PW}/Height ${PH}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`); put(jpg); put('\nendstream'); }); obj(k + 2, () => put(`<</Length ${s.length}>>stream\n${s}\nendstream`)); }
  const x = len, tot = 3 + n * 3; put(`xref\n0 ${tot}\n0000000000 65535 f \n` + Array.from({ length: tot - 1 }, (_, i) => String(off[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size ${tot}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: 'application/pdf' });
}
