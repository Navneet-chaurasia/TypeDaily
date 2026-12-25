// The mechanism: key levers, typebars, escapement, carriage, platen, bell and margins, stepped at 1 kHz.
import { KEYS, NCHAR, CHAR, KEY_INDEX, clamp, smooth, lerp } from './util.js';
import { PW, CM, LINE, MARGIN } from './ink.js';
import { SHEET_H, PRINT_ANGLE } from './paper.js';
const DRIVE = 1900, FALL = 1150; // typebar angular acceleration, in strokes/s²
export class Engine {
  constructor({ sound, paper, on }) {
    Object.assign(this, { sound, paper, on }); this.now = 0; this.queue = []; this.held = new Set(); this.anim = null;
    this.a = new Float32Array(NCHAR); this.v = new Float32Array(NCHAR); this.job = new Array(NCHAR).fill(null); this.key = new Float32Array(KEYS.length); this.until = new Float64Array(KEYS.length); this.flying = 0;
    this.cur = { x: 0, y: MARGIN.t }; this.visX = 0; this.car = 0; this.cv = 0; this.lift = 0; this.lv = 0; this.lock = false; this.shiftUntil = 0; this.lever = 0; this.vib = 0; this.shake = 0; this.sv = 0; this.spool = .12; this.A = -8; this.ink = 'black'; this.spacing = 1; this.jams = false; this.autoReturn = false; this.jam = null; this.release = false; this.loaded = false; this.activeUntil = 0; this.headKey = -1;
  }
  setMachine(m) {
    this.m = m; this.pitch = 300 / m.m.pitch; this.electric = m.electric; this.sound.v = m.m.sound; this.sound.motor(m.electric); this.a.fill(0); this.v.fill(0); this.job.fill(null); this.flying = 0; this.jam = null;
    this.cur.x = this.snap(this.cur.x || MARGIN.l + this.pitch / 2); this.visX = this.cur.x; this.car = this.carTarget(); this.wake();
  }
  snap(x) { return Math.max(0, Math.round((x - MARGIN.l - this.pitch / 2) / this.pitch)) * this.pitch + MARGIN.l + this.pitch / 2; }
  home() { return MARGIN.l + this.pitch / 2; }
  carTarget() { return (this.electric ? 1 : -1) * (this.visX - PW / 2) / CM; }
  paperA(y = this.cur.y) { return (y - 10) / CM; }
  wake(t = .8) { this.activeUntil = Math.max(this.activeUntil, this.now + t); }
  push(q) { q.at = performance.now(); if (this.queue.length < 60) this.queue.push(q); this.wake(); }

  // --- physical key state ---
  hold(i, down) { if (down) { if (!this.held.has(i)) { this.held.add(i); this.sound.keyDown(KEYS[i].x); if (KEYS[i].id.startsWith('shift') && !this.lock) this.sound.shift(true); } this.until[i] = this.now + .07; } else if (this.held.delete(i)) { this.sound.keyUp(KEYS[i].x); if (KEYS[i].id.startsWith('shift') && !this.lock) this.sound.shift(false); } this.wake(); }
  releaseAll() { for (const i of [...this.held]) this.hold(i, false); }
  type(ch) { const e = CHAR.get(ch); if (!e) return false; this.push({ t: 'char', k: e.k, ch: e.as || ch, shift: e.shift }); return true; }
  act(t, o = {}) { this.push({ t, ...o }); }
  toggleLock() { this.lock = !this.lock; this.sound.shift(this.lock); this.until[KEY_INDEX.lock] = this.now + .1; this.wake(); }
  freeJam() { if (!this.jam) return; for (const i of this.jam) { this.v[i] = -8; this.job[i] = null; } this.jam = null; this.sound.keyUp(); this.wake(); }

  pump() {
    while (this.queue.length) {
      if (this.anim || this.jam || !this.loaded && this.queue[0].t !== 'load') return; const q = this.queue[0], still = this.flying === 0;
      if (q.t === 'char') {
        if (this.a[q.k] > .02 || this.job[q.k] || this.now - (this.lastLaunch ?? -1) < .014) return; // one bar at a time, however fast the typist if (this.electric && this.flying > 0) return;
        if (this.cur.x > MARGIN.r - this.pitch / 2 + 1 && !this.release) {
          if (this.autoReturn) { this.queue.unshift({ t: 'return' }); continue; }
          this.queue.shift(); this.sound.dead(); this.until[q.k] = this.now + .05; this.on.hint('margin'); continue;
        }
        if (this.cur.x > PW - this.pitch) { this.queue.shift(); this.sound.dead(); this.on.hint('edge'); continue; }
        this.queue.shift(); this.lastLaunch = this.now; if (q.shift) this.shiftUntil = this.now + .11; this.until[q.k] = this.now + .06;
        if (this.jams && !this.electric) { const o = this.a.findIndex((a, i) => i !== q.k && this.v[i] > 0 && this.job[i] && q.at - this.job[i].at < 14); if (o >= 0) { this.jamming = [o, q.k]; } }
        const p = clamp(.62 + (Math.random() - .5) * .45 + (this.electric ? .25 : 0), .2, 1); this.job[q.k] = { at: q.at, s: { k: q.ch, x: this.cur.x, y: this.cur.y, c: this.ink, m: this.m.m.id, p: +p.toFixed(2), s: Math.random() * 4294967296 >>> 0 } };
        this.v[q.k] = 4; this.flying++; this.headKey = q.k; if (this.electric) this.aim(q.k); this.step1();
      } else if (q.t === 'space') { if (!still && this.flying > 2) return; this.queue.shift(); if (this.blocked()) continue; this.sound.space(); this.step1(); this.visX = this.cur.x; this.kick(.25); }
      else if (q.t === 'tab') { if (!still) return; this.queue.shift(); if (this.blocked()) continue; const n = Math.round((this.cur.x - this.home()) / this.pitch), to = Math.min(this.home() + (Math.floor(n / 5) + 1) * 5 * this.pitch, MARGIN.r); this.sound.slide(.12, 5); this.cur.x = this.snap(to); this.visX = this.cur.x; this.kick(.6); this.sound.thud(.35); }
      else if (q.t === 'back') { if (!still) return; this.queue.shift(); if (this.cur.x - this.pitch < 0) { this.sound.dead(); continue; } this.cur.x -= this.pitch; this.visX = this.cur.x; this.sound.escape(); this.kick(.3); this.on.changed(); }
      else if (q.t === 'fix') { if (!still) return; this.queue.shift(); if (this.cur.x - this.pitch < 0) continue; this.cur.x -= this.pitch; this.visX = this.cur.x; this.sound.escape(); this.sound.strike(.4); this.on.stroke({ k: '\b', x: this.cur.x, y: this.cur.y, w: this.pitch, m: this.m.m.id, s: Math.random() * 1e9 | 0 }); this.vibHit = this.now + .06; this.kick(.4); }
      else if (q.t === 'roll') { if (!still) return; this.queue.shift(); const y = clamp(this.cur.y + q.d * LINE / 2, 60, 3260); if (y === this.cur.y) continue; this.cur.y = y; this.sound.ratchet(1, .02); this.roll(.07); this.on.changed(); }
      else if (q.t === 'return') { if (!still) return; this.queue.shift(); this.carriageReturn(); return; }
      else if (q.t === 'load') { if (!still) return; this.queue.shift(); this.load(); return; }
      else if (q.t === 'eject') { if (!still) return; this.queue.shift(); this.eject(q.done); return; }
      else this.queue.shift();
    }
  }
  blocked() { if (this.cur.x > (this.release ? PW - this.pitch : MARGIN.r - this.pitch / 2 + 1)) { if (this.autoReturn) { this.queue.unshift({ t: 'return' }); return true; } this.sound.dead(); this.on.hint('margin'); return true; } return false; }
  step1() { const b = MARGIN.r - 7.5 * this.pitch, x = this.cur.x; this.cur.x += this.pitch; if (x < b && this.cur.x >= b) { this.sound.bell(); this.on.hint('bell'); } this.on.changed(); }
  aim(k) { this.yaw = ((k * 7) % 22 - 11) / 11 * Math.PI * .95; this.tilt = ((k * 5) % 4 - 1.5) * .16; }
  kick(f) { this.sv += f * 2.2; this.paper.kick(f * 1.5); }
  roll(dur, ease = smooth) { const a0 = this.A, a1 = this.paperA(), t0 = this.now; this.rollAnim = { t0, dur, a0, a1, ease }; this.wake(dur + .5); }
  carriageReturn() {
    const nextY = this.cur.y + LINE * this.spacing;
    if (nextY > MARGIN.b + 1) { this.cur.x = this.home(); this.on.pageFull(); return; }
    this.cur.y = nextY; this.cur.x = this.home(); this.release = false; const dist = Math.abs(this.visX - this.cur.x) / CM, wait = this.electric ? .03 : .13, dur = .1 + dist * (this.electric ? .02 : .026), x0 = this.visX, t0 = this.now; let rolled = false;
    this.sound.ratchet(Math.round(this.spacing * 2), .07, wait * .3); if (dist > .3) this.sound.slide(dur, dist * 4, wait);
    this.anim = (t) => {
      const u = t - t0; if (!rolled && u > wait * .25) { rolled = true; this.roll(.09); } this.lever = u < wait ? smooth(u / wait) : u < wait + dur ? 1 : Math.max(0, 1 - (u - wait - dur) / .14);
      const p = clamp((u - wait) / dur, 0, 1); this.visX = lerp(x0, this.cur.x, p * p * (1.6 - .6 * p)); this.hard = p < 1;
      if (p >= 1 && !this.hit) { this.hit = true; this.hard = false; this.cv = (this.electric ? -1 : 1) * Math.min(40, dist * 5); if (dist > .3) { this.sound.thud(clamp(.45 + dist / 20, 0, 1.1)); this.kick(.6 + dist * .13); } }
      if (u > wait + dur + (this.queue.length ? .02 : .14)) { this.hit = false; this.lever = 0; this.anim = null; this.on.changed(); }
    }; this.wake(wait + dur + 1);
  }
  load(y = this.cur.y) {
    const a0 = -(PRINT_ANGLE + 2.7) * this.paper.R - .6, a1 = this.paperA(y), t0 = this.now, dur = 1.25; this.paper.mesh.visible = true; this.paper.mesh.position.set(0, 0, 0).copy(this.paper.home); this.paper.mesh.rotation.set(0, 0, 0); this.sound.paper(.35); this.sound.ratchet(26, dur * .92, .15); this.visX = this.cur.x; this.loaded = true;
    this.anim = (t) => { const u = clamp((t - t0) / dur, 0, 1); this.A = lerp(a0, a1, smooth(u)); if (u >= 1) { this.anim = null; this.sound.thud(.25); this.on.changed(); } }; this.wake(2.2);
  }
  eject(done) {
    const a0 = this.A, a1 = SHEET_H + 2.5, t0 = this.now, dur = .75, fly = .5, m = this.paper.mesh; this.sound.ratchet(Math.round((a1 - a0) * 1.6), dur * .9); this.sound.paper(.5, dur * .6);
    this.anim = (t) => { const u = clamp((t - t0) / dur, 0, 1); this.A = lerp(a0, a1, u * u * (1.5 - .5 * u)); const f = clamp((t - t0 - dur) / fly, 0, 1); if (f > 0) { m.position.copy(this.paper.home); m.position.y += f * f * 34; m.position.x -= f * f * 12; m.position.z += f * 8; m.rotation.z = f * f * .35; } if (f >= 1) { m.visible = false; this.loaded = false; this.anim = null; this.sound.paper(.2); done?.(); } }; this.wake(2.4);
  }
  impact(i) {
    const j = this.job[i]; this.job[i] = null; this.flying--; if (!j) return; this.on.stroke(j.s); this.sound.strike(j.s.p, KEYS[i].x, this.electric); this.visX = j.s.x + this.pitch; this.kick(.35 + j.s.p * .4); this.spool = (this.spool + .00022) % 1; this.on.impact?.();
  }
  tick(dt) {
    this.now += dt; this.pump(); if (this.anim) this.anim(this.now); let vib = this.vibHit > this.now ? 1 : 0;
    if (this.rollAnim) { const r = this.rollAnim, u = clamp((this.now - r.t0) / r.dur, 0, 1); this.A = lerp(r.a0, r.a1, r.ease(u)); if (u >= 1) this.rollAnim = null; }
    for (let i = 0; i < NCHAR; i++) {
      let a = this.a[i], v = this.v[i]; if (a === 0 && v === 0 && !this.job[i]) continue; if (this.jam?.includes(i)) { vib = 1; continue; }
      v += (this.job[i] ? DRIVE : -FALL) * dt; a += v * dt;
      if (this.jamming?.includes(i) && a > .86) { this.jam = this.jamming; this.jamming = null; for (const q of this.jam) { this.a[q] = .84 + Math.random() * .05; this.v[q] = 0; if (this.job[q]) { this.job[q] = null; this.flying--; } } this.sound.jam(); this.on.hint('jam'); return; }
      if (a >= 1) { a = 1; v *= -.32; this.impact(i); } else if (a <= 0) { a = 0; v = v < -6 ? -v * .22 : 0; } this.a[i] = a; this.v[i] = v; if (a > .12) vib = Math.max(vib, smooth((a - .1) / .55));
    }
    this.vib += (vib - this.vib) * Math.min(1, dt * 170);
    for (let i = 0; i < KEYS.length; i++) { const down = this.held.has(i) || this.until[i] > this.now || (i === KEY_INDEX.lock && this.lock), k = this.key[i]; if (down ? k < 1 : k > 0) this.key[i] = clamp(k + (down ? dt * 48 : -dt * (6 + 14 * k)), 0, 1); }
    const sh = this.lock || this.held.has(KEY_INDEX.shiftL) || this.held.has(KEY_INDEX.shiftR) || this.shiftUntil > this.now ? 1 : 0; this.lv += (4200 * (sh - this.lift) - 85 * this.lv) * dt; this.lift += this.lv * dt;
    const tx = this.carTarget(); if (this.hard) { this.cv = 0; this.car = tx; } else { this.cv += (5200 * (tx - this.car) - 62 * this.cv) * dt; this.car += this.cv * dt; } // mainspring against the escapement
    this.sv += (-2600 * this.shake - 46 * this.sv) * dt; this.shake += this.sv * dt; this.paper.step(dt);
  }
  advance(dt) { const n = clamp(Math.round(dt * 1000), 1, 60); for (let i = 0; i < n; i++) this.tick(.001); }
  apply() {
    const m = this.m; if (m.electric) { const v = this.vib; m.ballYaw += ((this.yaw || 0) * v - m.ballYaw) * .75; m.ballTilt += ((this.tilt || 0) * v - m.ballTilt) * .75; }
    m.pose({ carX: this.car, lift: this.lift, A: this.A, lever: this.lever, bars: this.a, vib: this.vib, spool: this.spool }); for (let i = 0; i < KEYS.length; i++) m.poseKey(i, this.key[i]);
    m.group.position.set(this.shake * .12, -Math.abs(this.shake) * .25, -this.shake * .35); if (Math.abs(this.paper.A - this.A) > 1e-5) { this.paper.A = this.A; this.paper.dirty = true; } this.paper.update();
  }
  get active() { return this.now < this.activeUntil || this.queue.length || this.anim || this.flying || this.held.size; }
}
