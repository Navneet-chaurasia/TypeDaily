// All sound is synthesised: struck-metal modes + filtered noise + a small room. Nothing is sampled.
import { clamp } from './util.js';
export class Sound {
  constructor() { this.vol = .8; this.v = { pitch: 1, bright: 1, weight: 1, ring: 1 }; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * .5, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const b = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < b.length; i++) { const t = i / c.sampleRate; lp += (Math.random() * 2 - 1 - lp) * .45; b[i] = lp * Math.exp(-t * 13) * (t < .004 ? 0 : 1); } }
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .001; comp.release.value = .09;
    this.master = c.createGain(); this.master.gain.value = this.vol; comp.connect(this.master).connect(c.destination);
    const rev = c.createConvolver(); rev.buffer = ir; const wet = c.createGain(); wet.gain.value = .32; rev.connect(wet).connect(comp);
    this.bus = c.createGain(); this.bus.connect(comp); this.bus.connect(rev);
    if (this.wantMotor) this.motor(true);
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, .02); }
  out(pan) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(this.bus); return p; }
  burst(o, { t = 0, f = 2000, q = 1, g = .3, d = .03, type = 'bandpass' }) {
    const c = this.ctx, at = c.currentTime + t, s = c.createBufferSource(), fl = c.createBiquadFilter(), a = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.value = clamp(f, 30, 18000); fl.Q.value = q;
    a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g, at + .0008); a.gain.exponentialRampToValueAtTime(.0001, at + d);
    s.connect(fl).connect(a).connect(o); s.start(at, Math.random() * 1.7, d + .02);
  }
  mode(o, { t = 0, f, g = .1, d = .05, to }) {
    const c = this.ctx, at = c.currentTime + t, s = c.createOscillator(), a = c.createGain(); s.frequency.setValueAtTime(f, at); if (to) s.frequency.exponentialRampToValueAtTime(to, at + d);
    a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g, at + .0007); a.gain.exponentialRampToValueAtTime(.0001, at + d); s.connect(a).connect(o); s.start(at); s.stop(at + d + .01);
  }
  jitter(a = .06) { return 1 + (Math.random() * 2 - 1) * a; }
  keyDown(x = 0) { if (!this.ctx) return; const o = this.out(x / 26), { pitch: p, weight: w } = this.v, j = this.jitter(); this.burst(o, { f: 1500 * p * j, q: 1.4, g: .16, d: .016 }); this.mode(o, { f: 210 * p * j, g: .07 * w, d: .035 }); }
  keyUp(x = 0) { if (!this.ctx) return; const o = this.out(x / 26), p = this.v.pitch * this.jitter(.1); this.burst(o, { f: 2600 * p, q: 2, g: .06, d: .014 }); this.mode(o, { f: 340 * p, g: .025, d: .03 }); }
  strike(force = 1, x = 0, electric = false) {
    if (!this.ctx) return; const o = this.out(x / 30), { pitch: p, bright: b, weight: w, ring } = this.v, j = this.jitter(), g = .55 + force * .45;
    this.burst(o, { type: 'highpass', f: 3200 * p, q: .5, g: .34 * g * b, d: .011 });                      // type on paper
    this.burst(o, { f: 1250 * p * j, q: .9, g: .62 * g, d: .034 });                                        // rubber platen slap
    this.mode(o, { f: 165 * p * j, to: 78 * p, g: .5 * g * w, d: .075 });                                  // carriage body
    this.mode(o, { f: 415 * p * j, g: .13 * g * w, d: .06 });
    for (const [f, a, d] of [[2140, .055, .05], [3370, .04, .038], [4810, .03, .03], [6900, .016, .02]]) this.mode(o, { f: f * p * j, g: a * g * b, d: d * ring }); // typebar steel
    if (electric) { this.burst(o, { t: -0, f: 700, q: 2, g: .35, d: .03 }); this.mode(o, { t: .012, f: 920 * p, g: .07, d: .04 }); }
    this.escape(.03, x);
  }
  escape(t = 0, x = 0) { if (!this.ctx) return; const o = this.out(x / 30), p = this.v.pitch * this.jitter(); this.burst(o, { t, f: 3900 * p, q: 3, g: .15, d: .01 }); this.burst(o, { t: t + .013, f: 2500 * p, q: 3, g: .11, d: .013 }); this.mode(o, { t, f: 1480 * p, g: .035, d: .03 }); }
  space() { if (!this.ctx) return; const o = this.out(0), { pitch: p, weight: w } = this.v; this.burst(o, { f: 620 * p * this.jitter(), q: 1, g: .4, d: .036 }); this.mode(o, { f: 132 * p, to: 84, g: .3 * w, d: .07 }); this.escape(.022); }
  dead() { if (!this.ctx) return; const o = this.out(0); this.burst(o, { f: 420, q: 1.5, g: .3, d: .04 }); this.mode(o, { f: 105, g: .22, d: .06 }); }
  shift(down) { if (!this.ctx) return; const o = this.out(-.35), { pitch: p, weight: w } = this.v; this.burst(o, { f: (down ? 700 : 950) * p, q: 1.2, g: down ? .26 : .2, d: .03 }); this.mode(o, { f: (down ? 118 : 150) * p, g: .24 * w, d: .07 }); this.mode(o, { f: 1760 * p, g: .025, d: .05 }); }
  bell() { if (!this.ctx) return; const o = this.out(-.3), p = this.v.pitch, r = this.v.ring; this.burst(o, { f: 5000, q: 1, g: .1, d: .008 }); for (const [k, a, d] of [[1, .17, 1.5], [1.004, .1, 1.4], [2.74, .09, .8], [5.38, .045, .4], [8.7, .02, .18]]) this.mode(o, { f: 2090 * p * k, g: a, d: d * r }); }
  ratchet(n, dur, t0 = 0) { if (!this.ctx) return; const o = this.out(-.25), p = this.v.pitch; for (let i = 0; i < n; i++) { const t = t0 + dur * i / n; this.burst(o, { t, f: 3100 * p * this.jitter(.1), q: 4, g: .17, d: .013 }); this.mode(o, { t, f: 780 * p * this.jitter(), g: .05, d: .025 }); } }
  slide(dur, dist, t = 0) { // carriage running back over the escapement
    if (!this.ctx) return; const c = this.ctx, at = c.currentTime + t, o = this.out(-.2), s = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true;
    f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(500, at); f.frequency.linearRampToValueAtTime(1700 * this.v.pitch, at + dur * .8);
    a.gain.setValueAtTime(.0001, at); a.gain.linearRampToValueAtTime(.12, at + dur * .5); a.gain.linearRampToValueAtTime(.0001, at + dur); s.connect(f).connect(a).connect(o); s.start(at, Math.random()); s.stop(at + dur + .02);
    const n = Math.min(70, Math.round(dist)); for (let i = 0; i < n; i++) this.burst(o, { t: t + dur * Math.pow((i + 1) / (n + 1), .7), f: 4200 * this.v.pitch * this.jitter(.08), q: 5, g: .055, d: .007 });
  }
  thud(g = 1) { if (!this.ctx) return; const o = this.out(-.3), { pitch: p, weight: w } = this.v; this.burst(o, { f: 520 * p, q: .7, g: .65 * g, d: .07 }); this.mode(o, { f: 112 * p, to: 58, g: .65 * g * w, d: .16 }); this.mode(o, { f: 880 * p, g: .07 * g, d: .12 }); this.mode(o, { f: 1930 * p, g: .05 * g, d: .14 }); }
  paper(dur = .5, t = 0) { if (!this.ctx) return; const o = this.out(.05); this.burst(o, { t, type: 'highpass', f: 2600, q: .4, g: .1, d: dur }); for (let i = 0; i < 9; i++) this.burst(o, { t: t + Math.random() * dur, f: 3000 + Math.random() * 3500, q: 1, g: .05, d: .03 }); }
  jam() { if (!this.ctx) return; for (let i = 0; i < 3; i++) { const o = this.out(0); this.burst(o, { t: i * .012, f: 2300 + i * 900, q: 2, g: .4, d: .03 }); this.mode(o, { t: i * .012, f: 2600 + i * 640, g: .09, d: .12 }); } }
  motor(on) {
    this.wantMotor = on; if (!this.ctx) return;
    if (on && !this.hum) { const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0; g.gain.setTargetAtTime(.05, c.currentTime, .4); const os = [60, 120, 181, 240.5].map((q, i) => { const o = c.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; o.frequency.setValueAtTime(q * .3, c.currentTime); o.frequency.setTargetAtTime(q, c.currentTime, .25); o.connect(f); o.start(); return o; }); f.connect(g).connect(this.master); this.hum = { g, os }; }
    if (!on && this.hum) { const { g, os } = this.hum, t = this.ctx.currentTime; g.gain.setTargetAtTime(0, t, .15); os.forEach((o) => { o.frequency.setTargetAtTime(12, t, .25); o.stop(t + 1); }); this.hum = null; }
  }
}
