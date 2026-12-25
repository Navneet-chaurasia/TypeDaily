export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// US-layout key bank: 47 character keys, each driving its own typebar.
const ROWS = [['`1234567890-=', '~!@#$%^&*()_+', -11.1, 8], ['qwertyuiop[]\\', 'QWERTYUIOP{}|', -10.2, 9.9], ["asdfghjkl;'", 'ASDFGHJKL:"', -9.75, 11.8], ['zxcvbnm,./', 'ZXCVBNM<>?', -8.8, 13.7]];
const ROW_Y = [7.5, 6.6, 5.7, 4.8];
export const PITCH = 1.85;
export const KEYS = [];
export const CHAR = new Map();
ROWS.forEach(([lo, hi, x0, z], r) => [...lo].forEach((c, i) => {
  const k = KEYS.length; KEYS.push({ id: c, lo: c, hi: hi[i], x: x0 + i * PITCH, z, y: ROW_Y[r], hw: .68, row: r });
  CHAR.set(c, { k, shift: false }); CHAR.set(hi[i], { k, shift: true });
}));
export const NCHAR = KEYS.length;
[['release', 'MAR REL', -13, 0, .68], ['backspace', 'BACK SPACE', 13, 0, .68], ['tab', 'TAB', -12.15, 1, .78], ['lock', 'LOCK', -11.85, 2, .9],
  ['return', 'RETURN', 11.5, 2, 1.6], ['shiftL', 'SHIFT', -11.5, 3, 1.45], ['shiftR', 'SHIFT', 10.9, 3, 1.75]]
  .forEach(([id, label, x, r, hw]) => KEYS.push({ id, label, x, z: ROWS[r][3], y: ROW_Y[r], hw, row: r, fn: true }));
KEYS.push({ id: 'space', label: '', x: -.6, z: 15.6, y: 4.0, hw: 7.6, row: 4, fn: true });
export const KEY_INDEX = Object.fromEntries(KEYS.map((k, i) => [k.id, i]));
// Curly quotes and dashes from smart keyboards map to what a typewriter would have used.
for (const [a, b] of [['‘', "'"], ['’', "'"], ['“', '"'], ['”', '"'], ['–', '-'], ['—', '-']]) CHAR.set(a, { ...CHAR.get(b), as: b });
