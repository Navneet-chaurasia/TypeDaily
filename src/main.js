import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MODELS, modelById } from './models.js';
import { Machine } from './machine.js';
import { Paper, SHEET_W, SHEET_H } from './paper.js';
import { Engine } from './engine.js';
import { Sound } from './audio.js';
import { wood, mat } from './materials.js';
import { PW, PH, PAPERS, INKS, drawStroke, strokeRect, renderPage, paperBase, MARGIN } from './ink.js';
import { KEYS, NCHAR, KEY_INDEX, canvas } from './util.js';
import * as D from './docs.js';
const $ = (id) => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const store = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem('tw') || '{}'); } catch {} return { get: (k, d) => o[k] ?? d, set: (k, v) => { o[k] = v; try { localStorage.setItem('tw', JSON.stringify(o)); } catch {} } }; })();

// ---- scene ----
function envScene() { // a dark room with a tall window, a lamp and overhead softboxes, so metal has something to reflect
  const s = new THREE.Scene(), b = (c, i, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: '#40362d', side: THREE.BackSide }))); b('#fff1dc', 9, 9, 4, 0, 13, 4); b('#cfe2ff', 7, 5, 11, -15, 5, 3); b('#ffd9a6', 5, 4, 7, 14, 6, 6); b('#fff', 2.5, 16, 1.2, 0, 5, 17); b('#ffe9cf', 3, 12, 2, 0, 8, -14); b('#5c4a3e', 1, 40, 40, 0, -7, .01); return s;
}
function setup(cv, dpr) {
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); r.setPixelRatio(dpr); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(envScene(), .015).texture; s.environmentIntensity = 1.05; s.background = new THREE.Color('#1a1410'); s.fog = new THREE.Fog('#1a1410', 95, 230); pm.dispose();
  const k = new THREE.SpotLight('#ffe3bd', 9500, 0, .62, .6, 2); k.position.set(-24, 46, 26); k.target.position.set(0, 5, 3); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.camera.near = 20; k.shadow.camera.far = 110; k.shadow.bias = -.0004; k.shadow.normalBias = .04; k.shadow.radius = 4; s.add(k, k.target);
  const f = new THREE.DirectionalLight('#bcd2f2', .5); f.position.set(30, 25, 10); s.add(f);
  const w = wood().clone(); w.repeat.set(3, 3); w.needsUpdate = true; const desk = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshPhysicalMaterial({ map: w, color: '#a5968c', roughness: .48, clearcoat: .25, clearcoatRoughness: .4 })); desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; s.add(desk); return { r, s, k };
}
const { r: renderer, s: scene } = setup($('stage'), Math.min(devicePixelRatio, 2)), camera = new THREE.PerspectiveCamera(25, 1, 1, 500), orbit = new OrbitControls(camera, renderer.domElement);
Object.assign(orbit, { enableDamping: true, dampingFactor: .08, minDistance: 9, maxDistance: 130, maxPolarAngle: 1.5, enablePan: true, enableKeys: false });
const VIEWS = { Typist: [[0, 51, 61], [0, 8.6, 4.6]], 'Print point': [[0, 26, 23], [0, 12.6, -1.6]], Keys: [[0, 37, 36], [0, 5, 9]], Side: [[-58, 32, 40], [0, 8.6, 1]], Above: [[0, 88, 16], [0, 6, 2]] }; let fly = null, needs = 3;
function view(n, now) { const [p, t] = VIEWS[n].map((q) => new THREE.Vector3(...q)); if (n !== 'Print point' && camera.aspect < 1.35) p.sub(t).multiplyScalar(1.35 / camera.aspect).add(t); if (now) { camera.position.copy(p); orbit.target.copy(t); } else fly = { t0: performance.now(), a: camera.position.clone(), b: orbit.target.clone(), p, t }; [...$('views').children].forEach((b) => b.classList.toggle('on', b.textContent === n)); store.set('view', n); needs = 3; }

// ---- the sheet ----
const pageCv = canvas(PW, PH), pg = pageCv.getContext('2d'), patch = canvas(88, 100), patchG = patch.getContext('2d'), pageTex = new THREE.CanvasTexture(pageCv); Object.assign(pageTex, { colorSpace: THREE.SRGBColorSpace, flipY: false, anisotropy: 16 });
function upload(s) { // push only the touched 88x100 patch; re-sending 33 MB per keystroke would stutter
  const g = renderer.getContext(), h = renderer.properties.get(pageTex).__webglTexture; if (!h) { pageTex.needsUpdate = true; return; } const [x, y, w, hh] = strokeRect(s); patchG.drawImage(pageCv, x, y, w, hh, 0, 0, w, hh);
  const st = renderer.state; st.activeTexture(g.TEXTURE0); st.bindTexture(g.TEXTURE_2D, h); st.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); st.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.pixelStorei(g.UNPACK_ALIGNMENT, 4); g.texSubImage2D(g.TEXTURE_2D, 0, x, y, g.RGBA, g.UNSIGNED_BYTE, patch); g.generateMipmap(g.TEXTURE_2D); st.unbindTexture();
}
const paper = new Paper(pageTex), sound = new Sound(); let machine, doc, pageNo = 0, saveT = 0;
const stackCv = canvas(850, 1100), stackTex = new THREE.CanvasTexture(stackCv); stackTex.colorSpace = THREE.SRGBColorSpace; stackTex.anisotropy = 8; const stack = new THREE.Group(); scene.add(stack);
{ const g = new THREE.PlaneGeometry(SHEET_W, SHEET_H, 12, 12).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, .02 + .9 * Math.pow(Math.max(0, (p.getX(i) + p.getZ(i)) / 25), 3)); g.computeVertexNormals(); const q = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: stackTex, roughness: .93, side: THREE.DoubleSide })); q.castShadow = q.receiveShadow = true; stack.add(q); stack.position.set(-33, .05, 6); stack.rotation.y = .16; stack.visible = false; }
function toStack() { stackCv.getContext('2d').drawImage(pageCv, 0, 0, 850, 1100); stackTex.needsUpdate = true; stack.visible = true; }

let toastT; function toast(t, ms = 2600) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), ms); }
const HINT = { margin: 'Margin stop. Press Enter to return, or Esc to release it.', edge: 'Edge of the paper. Press Enter.', jam: 'Typebars jammed. Press Esc to free them.' };
const engine = new Engine({ sound, paper, on: {
  stroke(s) { doc.pages[pageNo].strokes.push(s); drawStroke(pg, s); upload(s); changed(); }, changed, hint(h) { if (HINT[h]) toast(HINT[h]); else if (h === 'bell' && !store.get('bellSeen')) { store.set('bellSeen', 1); toast('That bell means the line is almost full. Finish the word, then press Enter.', 4200); } },
  pageFull() { toast('End of the sheet. Rolling in a fresh one.'); nextSheet(); } } });
function changed() { if (!doc) return; const p = doc.pages[pageNo]; p.x = engine.cur.x; p.y = engine.cur.y; clearTimeout(saveT); saveT = setTimeout(save, 700); }
async function save() { clearTimeout(saveT); if (!doc || D.isEmpty(doc)) return; const d = doc; d.updated = Date.now(); d.thumb = pageNo === 0 || !d.thumb ? D.thumb(pageNo === 0 ? pageCv : D.pageCanvas(d, 0)) : d.thumb; try { await D.saveDoc(d); store.set('open', d.id); } catch (e) { toast('Could not save: ' + (e?.message || e), 6000); } }

function setMachine(id) {
  const m = modelById(id); machine?.dispose(); paper.mesh.removeFromParent(); machine = new Machine(m); scene.add(machine.group); paper.setGeometry(machine.Rp); paper.home = new THREE.Vector3(0, machine.py, machine.pz); paper.mesh.position.copy(paper.home); machine.carriage.add(paper.mesh);
  engine.setMachine(machine); if (engine.loaded) engine.A = engine.paperA(); $('mName').textContent = m.name; $('mAfter').textContent = `${m.year} · after ${m.after}`; store.set('machine', id); if (doc) doc.model = id; needs = 3; engine.wake();
}
function showPage(d, i) { doc = d; pageNo = i; const p = d.pages[i]; renderPage(p, d.paper, pageCv); pageTex.needsUpdate = true; paper.backMat.color.setRGB(...PAPERS[d.paper].c.map((v) => v / 255 * .94), THREE.SRGBColorSpace); engine.cur.x = p.x ? engine.snap(p.x) : engine.home(); engine.cur.y = p.y || MARGIN.t; engine.visX = engine.cur.x; $('sPaper').value = d.paper; engine.act('load'); needs = 3; }
function clearSheet(then) { if (engine.loaded) engine.act('eject', { done: then }); else then(); }
function nextSheet() { if (!doc.pages[pageNo].strokes.length) { toast('This sheet is still blank.'); return; } const rest = engine.queue.splice(0); clearSheet(() => { toStack(); doc.pages.push({ strokes: [], x: 0, y: MARGIN.t }); showPage(doc, doc.pages.length - 1); engine.queue.push(...rest); save(); }); }
function fresh() { store.set('open', null); showPage(D.newDoc(machine.m.id, store.get('paper', 'ivory')), 0); }
async function finish() {
  if (D.isEmpty(doc)) { toast('Type something first.'); return; } await settle(); if (!doc.title) doc.title = D.autoTitle(doc); if (!doc.pages.at(-1).strokes.length) doc.pages.pop(); pageNo = Math.min(pageNo, doc.pages.length - 1); await save(); const d = doc; clearSheet(() => { toStack(); store.set('open', null); fresh(); openDoc(d); });
}
const settle = async () => { while (engine.queue.length || engine.flying) { if (engine.jam) engine.freeJam(); await new Promise((r) => setTimeout(r, 20)); } };

// ---- dialogs ----
const dialogs = [...document.querySelectorAll('dialog')], modal = () => dialogs.some((d) => d.open);
dialogs.forEach((d) => { d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }); d.addEventListener('close', () => { if (document.activeElement !== document.body) document.activeElement.blur(); }); }); const open = (id) => { engine.releaseAll(); if (!$(id).open) $(id).showModal(); };
const shots = new Map(); let shooting = false;
async function shootAll() {
  if (shooting || shots.size === MODELS.length) return; shooting = true; const cv = canvas(480, 300), { r, s } = setup(cv, 1), c = new THREE.PerspectiveCamera(27, 1.6, 1, 300); c.position.set(-30, 37, 60); c.lookAt(0, 6.4, 3.2); r.setSize(480, 300, false);
  for (const m of MODELS) { if (!$('dMachine').open) break; if (shots.has(m.id)) continue; const q = new Machine(m); s.add(q.group); r.render(s, c); shots.set(m.id, cv.toDataURL('image/jpeg', .88)); q.dispose(); const i = $('mGrid').querySelector(`[data-id="${m.id}"] .ph`); if (i) { const im = el('img'); im.alt = ''; im.src = shots.get(m.id); i.replaceWith(im); } await new Promise((k) => setTimeout(k, 0)); }
  r.dispose(); r.forceContextLoss(); shooting = false; needs = 3;
}
function openMachines() {
  const g = $('mGrid'); g.replaceChildren(...MODELS.map((m) => { const b = el('button', 'card' + (m.id === machine.m.id ? ' on' : '')); b.dataset.id = m.id; let i; if (shots.has(m.id)) { i = el('img'); i.alt = ''; i.src = shots.get(m.id); } else i = el('div', 'ph'); const t = el('div', 't'); t.append(el('b', '', m.name), el('small', '', `${m.year} · after ${m.after}`), el('p', '', m.blurb)); b.append(i, t); b.onclick = () => { $('dMachine').close(); settle().then(() => { setMachine(m.id); sound.start(); sound.thud(1); }); }; return b; })); open('dMachine'); setTimeout(shootAll, 60);
}
async function openLibrary() {
  await save(); let list; try { list = await D.listDocs(); } catch (e) { toast('Could not open your pages: ' + e.message, 5000); return; } const g = $('lGrid'); g.replaceChildren(...list.map((d) => { const b = el('button', 'card doc'), i = el('img'), t = el('div', 't'); i.src = d.thumb; i.alt = ''; t.append(el('b', '', d.title || D.autoTitle(d)), el('small', '', `${new Date(d.updated).toLocaleDateString()} · ${d.pages.length} page${d.pages.length > 1 ? 's' : ''}`), el('small', '', d.id === doc.id ? 'In the machine now' : modelById(d.model).name)); b.append(i, t); b.onclick = () => { $('dLib').close(); openDoc(d); }; return b; })); if (!list.length) g.append(el('p', '', 'Nothing here yet. Type a page and it saves itself.')); open('dLib');
}
let vd, vi = 0, urls = [];
async function openDoc(d) {
  vd = d; vi = 0; $('vTitle').value = d.title || D.autoTitle(d); $('vMeta').textContent = `Typed on the ${modelById(d.model).name}\n${new Date(d.created).toLocaleString()}\n${D.docText(d).split(/\s+/).filter(Boolean).length} words`; urls.forEach(URL.revokeObjectURL); urls = []; $('vPages').replaceChildren(); open('dView');
  for (let i = 0; i < d.pages.length; i++) { const b = await D.toBlob(D.half(D.pageCanvas(d, i))); if (vd !== d) return; const u = URL.createObjectURL(b); urls.push(u); const im = el('img', i || d.pages.length < 2 ? '' : 'on'); im.alt = `Page ${i + 1}`; im.src = u; im.onclick = () => { vi = i; [...$('vPages').children].forEach((q, k) => q.classList.toggle('on', k === i && d.pages.length > 1)); }; $('vPages').append(im); }
}
const fname = (x) => ($('vTitle').value.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 50) || 'typed page') + x, download = (b, n) => { const a = el('a'), u = URL.createObjectURL(b); a.href = u; a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000); };
const guard = (f) => async (e) => { const b = e.currentTarget; b.disabled = true; try { await f(); } catch (x) { if (x.name !== 'AbortError') toast(x.message || 'That did not work.', 5000), alertIn(x.message); } b.disabled = false; }, alertIn = (t) => { $('vMeta').textContent = t || 'That did not work.'; }, card = () => D.toBlob(D.socialCard(vd, vi, wood().image));
let dDel = 0;
$('vTitle').onchange = async () => { vd.title = $('vTitle').value.trim() || D.autoTitle(vd); if (doc.id === vd.id) doc.title = vd.title; await D.saveDoc(vd); };
$('xShare').onclick = guard(async () => { const f = new File([await card()], fname('.jpg'), { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: $('vTitle').value }); else { download(f, f.name); alertIn('This browser can’t share directly, so the image was downloaded. Attach it to your post.'); } });
$('xCopy').onclick = guard(async () => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': D.toBlob(D.half(D.pageCanvas(vd, vi)), 'image/png') })]); alertIn('Image copied. Paste it into your post.'); });
$('xCard').onclick = guard(async () => download(await card(), fname(' (social).jpg'))); $('xImg').onclick = guard(async () => download(await D.toBlob(D.pageCanvas(vd, vi)), fname(vd.pages.length > 1 ? ` p${vi + 1}.jpg` : '.jpg'))); $('xPdf').onclick = guard(async () => download(await D.pdf(vd), fname('.pdf'))); $('xText').onclick = guard(async () => { await navigator.clipboard.writeText(D.docText(vd)); alertIn('Text copied.'); });
$('xOpen').onclick = async () => { const d = vd; $('dView').close(); if (d.id === doc.id) return; await settle(); await save(); clearSheet(() => { setMachine(d.model); store.set('open', d.id); showPage(d, d.pages.length - 1); }); };
$('xNew').onclick = async () => { $('dView').close(); if (D.isEmpty(doc)) return; await settle(); await save(); clearSheet(() => { toStack(); fresh(); }); };
$('xDel').onclick = async () => { const b = $('xDel'); if (Date.now() - dDel > 3500) { dDel = Date.now(); b.textContent = 'Really delete?'; setTimeout(() => { b.textContent = 'Delete'; }, 3500); return; } dDel = 0; b.textContent = 'Delete'; await D.deleteDoc(vd.id); $('dView').close(); if (vd.id === doc.id) { clearTimeout(saveT); doc = null; clearSheet(fresh); } toast('Deleted.'); };

// ---- controls ----
for (const n of Object.keys(VIEWS)) { const b = el('button', '', n); b.onclick = () => view(n); $('views').append(b); }
for (const k in INKS) $('sInk').append(new Option(k[0].toUpperCase() + k.slice(1), k)); for (const k in PAPERS) $('sPaper').append(new Option(PAPERS[k].name, k));
const tint = () => mat('ribbon').color.set(INKS[engine.ink]).multiplyScalar(.6); $('sInk').onchange = (e) => { engine.ink = e.target.value; tint(); needs = 3; store.set('ink', engine.ink); sound.keyDown(); }; $('sSpace').onchange = (e) => { engine.spacing = +e.target.value; store.set('spacing', engine.spacing); sound.keyDown(); };
$('sPaper').onchange = (e) => { const p = e.target.value; store.set('paper', p); settle().then(() => { doc.paper = p; renderPage(doc.pages[pageNo], p, pageCv); pageTex.needsUpdate = true; paper.backMat.color.setRGB(...PAPERS[p].c.map((v) => v / 255 * .94), THREE.SRGBColorSpace); doc.thumb = null; needs = 3; changed(); }); };
$('cAuto').onchange = (e) => { engine.autoReturn = e.target.checked; store.set('auto', engine.autoReturn); }; $('cJam').onchange = (e) => { engine.jams = e.target.checked; store.set('jams', engine.jams); }; $('rVol').oninput = (e) => { sound.setVolume(+e.target.value); store.set('vol', +e.target.value); };
$('bMachine').onclick = openMachines; $('bLib').onclick = openLibrary; $('bDone').onclick = finish; $('bNext').onclick = () => settle().then(nextSheet); $('bHelp').onclick = () => open('dHelp');
for (const e of document.querySelectorAll('header button,footer button,footer select,footer input')) { e.addEventListener('mousedown', () => sound.start()); e.addEventListener(e.tagName === 'BUTTON' ? 'click' : 'change', () => e.blur()); } // give the keyboard back to the machine
const codes = new Map(), SPECIAL = { Enter: ['return', 'return'], Backspace: ['backspace', 'back'], Tab: ['tab', 'tab'], ' ': ['space', 'space'], Delete: ['backspace', 'fix'] };
addEventListener('keydown', (e) => {
  if (modal() || e.metaKey || e.ctrlKey || e.isComposing || (e.altKey && e.key.length > 1)) return; sound.start(); let k = null;
  if (e.key === 'Shift') k = KEY_INDEX[e.code === 'ShiftRight' ? 'shiftR' : 'shiftL']; else if (e.key === 'CapsLock') { if (!e.repeat) engine.toggleLock(); return; }
  else if (e.key === 'Escape') { if (engine.jam) engine.freeJam(); else { engine.release = true; k = KEY_INDEX.release; toast('Margin released for this line.'); } }
  else if (e.key.startsWith('Arrow')) { e.preventDefault(); if (engine.queue.length > 3) return; if (e.key === 'ArrowUp') engine.act('roll', { d: -1 }); else if (e.key === 'ArrowDown') engine.act('roll', { d: 1 }); else engine.act(e.key === 'ArrowLeft' ? 'back' : 'space'); return; }
  else if (SPECIAL[e.key]) { e.preventDefault(); const [id, a] = SPECIAL[e.key]; k = KEY_INDEX[id]; if (e.repeat && (a === 'return' || engine.queue.length > 2)) return; engine.act(a); }
  else if (e.key.length === 1) { e.preventDefault(); if (e.repeat) return; const before = engine.queue.length; if (!engine.type(e.key)) { toast(`There is no “${e.key}” on this machine.`); return; } k = engine.queue[before]?.k ?? null; }
  if (k != null) { codes.set(e.code, k); engine.hold(k, true); }
});
addEventListener('keyup', (e) => { if (e.key === 'CapsLock') { if (engine.lock !== e.getModifierState('CapsLock')) engine.toggleLock(); return; } const k = codes.get(e.code); if (k != null) { codes.delete(e.code); engine.hold(k, false); } });
addEventListener('blur', () => { codes.clear(); engine.releaseAll(); }); addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
// clicking the machine itself
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let mouseKey = null;
const pick = (e) => { ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(ptr, camera); return ray.intersectObject(machine.group, true).find((h) => { const u = h.object.userData; return u.key != null || u.lever || u.knob; })?.object.userData; };
renderer.domElement.addEventListener('pointerdown', (e) => {
  sound.start(); const u = pick(e); if (!u) return; orbit.enabled = false; if (u.lever) { engine.act('return'); return; } if (u.knob) { engine.act('roll', { d: 1 }); return; } const q = KEYS[u.key]; if (q.id === 'lock') engine.toggleLock(); else { mouseKey = u.key; engine.hold(mouseKey, true); if (u.key < NCHAR) engine.type(engine.lock ? q.hi : q.lo); else if (q.id === 'release') engine.release = true; else { const a = { space: 'space', backspace: 'back', tab: 'tab', return: 'return' }[q.id]; if (a) engine.act(a); } }
}, true);
addEventListener('pointerup', () => { orbit.enabled = true; if (mouseKey != null) { engine.hold(mouseKey, false); mouseKey = null; } });
renderer.domElement.addEventListener('wheel', (e) => { if (pick(e)?.knob) { e.stopImmediatePropagation(); e.preventDefault(); if (engine.queue.length < 2) engine.act('roll', { d: Math.sign(e.deltaY) }); } }, { capture: true, passive: false });
orbit.addEventListener('start', () => { fly = null; }); orbit.addEventListener('change', () => { needs = 3; });
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); needs = 3; } addEventListener('resize', resize);

let last = performance.now(), frames = 0;
function loop(t) {
  requestAnimationFrame(loop); const dt = Math.min(.06, Math.max(.001, (t - last) / 1000)); last = t; const act = engine.active; engine.advance(dt);
  if (fly) { const u = Math.min(1, (t - fly.t0) / 750), s = u * u * (3 - 2 * u); camera.position.lerpVectors(fly.a, fly.p, s); orbit.target.lerpVectors(fly.b, fly.t, s); needs = 3; if (u >= 1) fly = null; } orbit.update();
  if (act || needs > 0) { needs--; engine.apply(); renderer.render(scene, camera); frames++; } // idle machine costs no GPU
}
async function boot() {
  await Promise.all(['CourierPrime', 'CourierPrimeItalic', 'SpecialElite', 'CutiveMono', 'PlexMono', 'PlexMonoItalic', 'XanhMono'].map((f) => document.fonts.load(`40px "${f}"`)));
  resize(); engine.ink = store.get('ink', 'black'); tint(); engine.spacing = store.get('spacing', 1); engine.autoReturn = store.get('auto', false); engine.jams = store.get('jams', false); sound.vol = store.get('vol', .8); $('sInk').value = engine.ink; $('sSpace').value = String(engine.spacing); $('cAuto').checked = engine.autoReturn; $('cJam').checked = engine.jams; $('rVol').value = sound.vol; view(VIEWS[store.get('view')] ? store.get('view') : 'Typist', true);
  let d = null; try { const id = store.get('open'); if (id) d = await D.getDoc(id); } catch {} setMachine(d?.model || store.get('machine', 'hermit3000')); if (d) showPage(d, d.pages.length - 1); else fresh(); window.typewriter = { engine, get doc() { return doc; }, get machine() { return machine; }, setMachine, view, renderer, get frames() { return frames; }, pageCv, scene, camera, orbit }; requestAnimationFrame(loop); if (d) toast('Your last sheet is still in the machine.');
}
boot().catch((e) => { console.error(e); toast('Could not start: ' + e.message, 60000); });
