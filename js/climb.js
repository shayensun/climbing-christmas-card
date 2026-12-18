// "Top Out for Christmas" — a climbing wall shaped like a Christmas tree, drawn on a 2D canvas.
// Dip into the chalk bag, then tap the glowing holds to climb. Ornament holds carry your notes;
// there's a slip, a dyno, and a star to top out on.
import { TOPS, HATS, SKINS } from './data.js';

// ---------- small helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = v => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const eio = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const eout = t => 1 - Math.pow(1 - t, 3);
const back = (t, c = 1.7) => 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const FONT = '"Rubik", "Fredoka", system-ui, sans-serif';
const MARKER = '"Permanent Marker", "Rubik", cursive';
const INK = '#23202b';
const HOLD_COLS = ['#f26aa3', '#f6b931', '#18a89b', '#7a4fd6', '#ff8a3d', '#3b7ae0', '#9bd14a', '#e8433a'];
const ROUTE_COL = '#ff5fa2';

// ---------- the wall: a tree made of plywood panels ----------
const TIERS = [ // y0..y1 (world units, y up), half-widths at bottom/top
  { y0: 230, y1: 900, w0: 520, w1: 300 },
  { y0: 760, y1: 1420, w0: 430, w1: 220 },
  { y0: 1280, y1: 1900, w0: 330, w1: 140 },
  { y0: 1760, y1: 2300, w0: 230, w1: 18 },
];
const CX = 0, TRUNK = { w: 150, y1: 300 }, STAR = { x: 0, y: 2360 }, TOP_Y = 2300;
function halfWidth(y) {
  let w = y < TRUNK.y1 && y > 0 ? TRUNK.w : 0;
  for (const t of TIERS) if (y >= t.y0 && y <= t.y1) w = Math.max(w, lerp(t.w0, t.w1, (y - t.y0) / (t.y1 - t.y0)));
  return w;
}
const ROUTE_N = 9, Y0 = 380, DY = 205;

export class ClimbScene {
  constructor(canvas, { sfx = () => { }, onStage = () => { }, mode = 'viewer' } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.sfx = sfx; this.onStage = onStage; this.mode = mode;
    this.time = 0; this.maxDt = 0.05; this.tweens = []; this.waits = []; this.parts = []; this.fx = { snow: true, lights: true };
    this.reset();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(canvas.parentElement || canvas);
    this._loop = this._loop.bind(this); this._last = performance.now(); this._raf = requestAnimationFrame(this._loop);
  }
  dispose() { cancelAnimationFrame(this._raf); this._ro.disconnect(); this.disposed = true; }
  pause() { this.paused = true; } resume() { this.paused = false; this._last = performance.now(); }

  // ================= data & layout =================
  setCard(card) {
    this.card = card;
    if (!this.route || this.routeKey !== card.notes.length) { this.routeKey = card.notes.length; this.buildRoute(); }
    this.colors = { top: TOPS[card.top], hat: HATS[card.hat], skin: SKINS[card.skin] };
    this.assignNotes();
  }
  buildRoute() {
    const r = rng(7);
    this.route = [];
    for (let k = 1; k <= ROUTE_N; k++) {
      const y = Y0 + k * DY, hw = halfWidth(y);
      const side = k % 2 ? -1 : 1;
      const x = CX + side * Math.min(150, hw * 0.42) * (k % 3 === 0 ? 0.45 : 1);
      this.route.push({ x, y, k, kind: 'jug', col: ROUTE_COL, rot: (r() - 0.5) * 1.2, size: 30 });
    }
    this.route.push({ x: STAR.x, y: STAR.y, k: ROUTE_N + 1, kind: 'star', size: 58 });
    this.start = [{ x: -60, y: 330, kind: 'jug', col: ROUTE_COL, rot: -0.4, size: 30, start: true }, { x: 60, y: 330, kind: 'jug', col: ROUTE_COL, rot: 0.4, size: 30, start: true }];
    this.slipAt = 3; this.dynoAt = 7;
    this.route[this.dynoAt - 1].dyno = true;
    // decorative holds everywhere (and for the feet)
    this.filler = [];
    for (let y = 120; y < 2250; y += 92) for (let x = -520; x <= 520; x += 96) {
      const px = x + (r() - 0.5) * 60, py = y + (r() - 0.5) * 50;
      if (Math.abs(px) > halfWidth(py) - 34) continue;
      if ([...this.route, ...this.start].some(h => dist(h, { x: px, y: py }) < 70)) continue;
      const kind = ['jug', 'crimp', 'sloper', 'pinch', 'pocket'][Math.floor(r() * 5)];
      this.filler.push({ x: px, y: py, kind, col: HOLD_COLS[Math.floor(r() * HOLD_COLS.length)], rot: r() * 6.28, size: 16 + r() * 14 });
    }
    // big triangular volumes for a gym look
    this.volumes = [];
    for (const t of TIERS) for (let i = 0; i < 2; i++) {
      const y = lerp(t.y0 + 80, t.y1 - 120, r()), hw = halfWidth(y), x = (r() < 0.5 ? -1 : 1) * hw * (0.45 + r() * 0.3);
      this.volumes.push({ x, y, s: 70 + r() * 50, rot: r() * 6.28, col: r() < 0.5 ? '#2f8d5a' : '#e8433a' });
    }
    this.lights = []; // bulbs along the tier edges
    for (const t of TIERS) for (let i = 0; i <= 10; i++) {
      const u = i / 10; const y = lerp(t.y0 + 4, t.y1, u * 0.85), hw = halfWidth(y);
      for (const s of [-1, 1]) this.lights.push({ x: s * (hw - 8), y, c: ['#ffd25e', '#ff6b5e', '#7fdc8f', '#7fb8ff'][(i + (s > 0 ? 2 : 0)) % 4], d: (y / 2400) });
    }
  }
  assignNotes() {
    const notes = this.card.notes.map(t => t.trim()).filter(Boolean);
    for (const h of this.route) { h.note = null; h.ornament = false; }
    const n = notes.length;
    const slots = n === 1 ? [5] : Array.from({ length: n }, (_, i) => Math.round(lerp(2, ROUTE_N, i / (n - 1))));
    slots.forEach((k, i) => { const h = this.route[k - 1]; if (h && h.kind !== 'star') { h.note = notes[i]; h.ornament = true; h.oc = ['#e8433a', '#f6b931', '#3b7ae0', '#9bd14a', '#f26aa3', '#7a4fd6'][i % 6]; } });
  }

  // ================= state =================
  reset() {
    this.stage = 'bag'; this.tweens = []; this.waits = []; this.parts = []; this.tags = [];
    this.next = 0; this.busy = false; this.lit = 0; this.topped = false; this.auto = false; this.autoGen = (this.autoGen || 0) + 1;
    this.bag = { dip: 0, squish: 0, puff: 0, cover: 0 };
    this.cam = { y: 300, zoom: 1 };
    this.charge = 0; this.charging = false;
    this.hintAt = this.time + 2.5; this.hintT = 0;
    this.banner = 0; this.facing = 0; this.wave = 0; this.cheer = 0;
    // climber on the crash pad, chalking up
    this.c = {
      hands: { L: { x: -58, y: 205 }, R: { x: 58, y: 205 } }, feet: { L: { x: -26, y: 52 }, R: { x: 26, y: 52 } },
      hip: { x: 0, y: 180 }, sh: { x: 0, y: 268 }, standing: true, swing: 0, sway: 0,
    };
    this.say = null;
    this.onStage && this.onStage('bag');
  }
  wait(s) { return new Promise(r => this.waits.push({ at: this.time + s, r })); }
  tween(dur, fn, ease = eio) { return new Promise(r => this.tweens.push({ t0: this.time, dur, fn, ease, r })); }

  // ================= input =================
  toWorld(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const x = (cx - r.left) * this.dpr, y = (cy - r.top) * this.dpr;
    return { x: (x - this.W / 2) / this.s, y: this.cam.y - (y - this.H / 2) / this.s, sx: x, sy: y };
  }
  targetHold() { return this.next === 0 ? null : this.route[this.next - 1]; }
  pointerDown(cx, cy) {
    if (this.auto) return;
    this.idle = 0; this.hintAt = this.time + 5;
    const p = this.toWorld(cx, cy);
    if (this.stage === 'bag') { if (!this.busy) this.dip(); return; }
    if (this.stage !== 'climb' && this.stage !== 'play') return;
    if (this.stage === 'play') { this.playTap(p); return; }
    if (this.busy) return;
    if (this.next === 0) { this.grabStart(); return; }
    const h = this.targetHold();
    if (h.dyno) { if (dist(p, h) < 220 || p.y > this.c.sh.y) { this.charging = true; this.charge = 0; this.sfx('charge'); } return; }
    if (dist(p, h) < 130) this.moveTo(h);
    else { const t = this.tags.find(t => t.h && dist(p, t.h) < 60); if (t) { t.t0 = this.time; t.big = true; } else this.nudge(); }
  }
  pointerUp() {
    if (!this.charging) return;
    this.charging = false;
    const h = this.targetHold();
    if (this.charge < 0.35) { this.sayIt('Hold longer to charge!', 1.4); this.charge = 0; return; }
    this.dyno(h);
  }
  nudge() { this.hintAt = this.time; this.hintT = 0; }

  // ================= the story =================
  async dip() {
    this.busy = true; this.sfx('dip');
    await this.tween(0.45, k => { this.bag.dip = k; });
    await this.tween(0.25, k => { this.bag.squish = Math.sin(k * Math.PI); });
    this.sfx('chalk');
    // big chalk puff that clears to the wall
    for (let i = 0; i < 70; i++) this.parts.push({ kind: 'cloud', x: (Math.random() - 0.5) * 0.2, y: 0.55 + (Math.random() - 0.5) * 0.1, vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.3) * 1.4, r: 0.05 + Math.random() * 0.08, life: 2.2, t: 0, screen: true });
    await this.tween(0.5, k => { this.bag.cover = k; this.bag.dip = 1 - k; });
    this.stage = 'climb'; this.onStage('climb'); this.cam.y = 420;
    this.chalkHands = 1;
    await this.wait(0.35);
    await this.tween(1.1, k => { this.bag.cover = 1 - k; });
    this.busy = false; this.hintAt = this.time + 1.2;
    this.sayIt(this.card.to ? `Let's send it, ${this.card.to}!` : "Let's send it!", 2.2);
  }
  async grabStart() {
    this.busy = true; this.sfx('grab'); this.c.standing = false;
    const c = this.c, [a, b] = this.start;
    await this.tween(0.55, k => { c.hands.L = lerpP({ x: -58, y: 205 }, a, k, 40); c.hands.R = lerpP({ x: 58, y: 205 }, b, k, 40); });
    this.sfx('grab');
    await this.placeFeet(0.3);
    this.next = 1; this.busy = false;
    this.sayIt('START!', 1.2);
  }
  // pick a foothold below the hips for one foot
  footFor(side, hipY) {
    const ideal = { x: this.c.hip.x + (side === 'L' ? -55 : 55), y: hipY - 120 };
    let best = null, bd = 1e9;
    for (const h of [...this.filler, ...this.route, ...this.start]) {
      if (h.kind === 'star') continue;
      const d = Math.hypot((h.x - ideal.x) * 1.2, h.y - ideal.y);
      if (h.y < hipY - 200 || h.y > hipY - 50) continue;
      if (d < bd) { bd = d; best = h; }
    }
    return best ? { x: best.x, y: best.y + 6 } : { x: ideal.x, y: Math.max(52, ideal.y) };
  }
  pose() { // where the body hangs for the current hands
    const { L, R } = this.c.hands;
    const top = Math.max(L.y, R.y), avg = (L.y + R.y) / 2;
    const sh = { x: (L.x + R.x) / 2, y: Math.min(top - 70, avg - 40) };
    const hip = { x: sh.x * 0.9, y: sh.y - 88 };
    return { sh, hip };
  }
  async placeFeet(dur = 0.35) {
    const c = this.c, p = this.pose();
    const fL = this.footFor('L', p.hip.y), fR = this.footFor('R', p.hip.y);
    const sL = { ...c.feet.L }, sR = { ...c.feet.R };
    await this.tween(dur, k => { c.feet.L = lerpP(sL, fL, Math.min(1, k * 1.6), 30); c.feet.R = lerpP(sR, fR, Math.max(0, k * 1.6 - 0.6), 30); });
    this.sfx('step');
  }
  async moveTo(h) {
    this.busy = true;
    const c = this.c, hand = h.x < (c.hands.L.x + c.hands.R.x) / 2 ? 'L' : 'R';
    const from = { ...c.hands[hand] };
    // the other hand moves up a little to match if needed (keeps arms from overstretching)
    const other = hand === 'L' ? 'R' : 'L', of = { ...c.hands[other] };
    const prev = this.next >= 2 ? this.route[this.next - 2] : null;
    const otherTo = of.y < h.y - 250 && prev ? { x: prev.x, y: prev.y } : of;
    await this.tween(0.5, k => { c.hands[hand] = lerpP(from, h, k, 45); c.hands[other] = lerpP(of, otherTo, k, 20); }, eio);
    this.arrive(h);
    await this.placeFeet(0.32);
    if (h.k === this.slipAt) await this.slip();
    this.next++;
    this.busy = false;
    if (h.kind === 'star') await this.topOut();
  }
  arrive(h) {
    this.sfx(h.ornament ? 'ornament' : 'grab');
    this.burst(h.x, h.y, h.ornament ? 'sparkle' : 'chalk', h.ornament ? 10 : 6);
    h.done = true;
    this.lit = Math.max(this.lit, h.k);
    if (h.note) this.tags.push({ h, text: h.note, t0: this.time, big: true });
    if (this.next === 1) this.sayIt('Nice!', 1);
  }
  async slip() {
    const c = this.c;
    await this.wait(0.25);
    this.sfx('slip'); this.sayIt('Whoa—!', 1.1);
    const fL = { ...c.feet.L }, fR = { ...c.feet.R };
    await this.tween(0.25, k => { c.feet.L = { x: fL.x - 20 * k, y: fL.y - 90 * k }; c.feet.R = { x: fR.x + 20 * k, y: fR.y - 90 * k }; c.swing = k; }, eout);
    await this.tween(1.0, k => { c.swing = (1 - k) * Math.cos(k * 14); });
    c.swing = 0;
    this.sfx('allez'); this.sayIt('Allez! 💪', 1.4);
    await this.placeFeet(0.35);
  }
  async dyno(h) {
    this.busy = true;
    const c = this.c, sL = { ...c.hands.L }, sR = { ...c.hands.R }, fL = { ...c.feet.L }, fR = { ...c.feet.R };
    this.sfx('dyno'); this.sayIt('DYNO!', 1.2);
    // crouch, then fly
    await this.tween(0.18, k => { c.crouch = k; });
    const lift = h.y - (sL.y + sR.y) / 2;
    await this.tween(0.55, k => {
      c.crouch = 1 - k;
      const up = lift * eout(k);
      c.hands.L = { x: lerp(sL.x, h.x - 14, k), y: sL.y + up + 40 * Math.sin(Math.PI * k) };
      c.hands.R = { x: lerp(sR.x, h.x + 14, k), y: sR.y + up + 40 * Math.sin(Math.PI * k) };
      c.feet.L = { x: fL.x, y: fL.y + up * 0.9 }; c.feet.R = { x: fR.x, y: fR.y + up * 0.9 };
    }, x => x);
    this.sfx('catch'); this.arrive(h);
    await this.tween(0.6, k => { c.swing = 0.6 * (1 - k) * Math.cos(k * 12); });
    c.swing = 0; c.crouch = 0;
    this.charge = 0;
    await this.placeFeet(0.3);
    this.next++; this.busy = false;
  }
  async topOut() {
    this.busy = true; this.topped = true;
    const c = this.c;
    this.sfx('cheer'); this.sayIt('SENT IT! 🎉', 2);
    // light the tree from the bottom up
    await this.tween(1.4, k => { this.treeGlow = k; });
    // mantle onto the star and turn around
    const sL = { ...c.hands.L }, sR = { ...c.hands.R };
    await this.tween(0.8, k => {
      c.mantle = k;
      c.hands.L = { x: lerp(sL.x, -34, k), y: lerp(sL.y, TOP_Y + 130 + 70 * Math.sin(Math.PI * k), k) };
      c.hands.R = { x: lerp(sR.x, 34, k), y: lerp(sR.y, TOP_Y + 130 + 70 * Math.sin(Math.PI * k), k) };
    });
    c.standingTop = true; this.facing = 1;
    for (let i = 0; i < 5; i++) setTimeout(() => !this.disposed && this.firework(), i * 380);
    this.wave = 2.5;
    this.stage = 'play'; this.onStage('top');
    await this.wait(0.8);
    await this.tween(0.6, k => { this.banner = k; }, k => back(k, 1.2));
    this.busy = false;
  }
  playTap(p) {
    const c = this.c;
    if (this.banner > 0.5 && this.bannerRect) { const b = this.bannerRect; if (p.sx > b.x && p.sx < b.x + b.w && p.sy > b.y && p.sy < b.y + b.h) { this.bannerHidden = !this.bannerHidden; return; } }
    if (dist(p, { x: c.hip.x, y: c.hip.y + 60 }) < 110) { this.wave = 1.6; this.sfx('wave'); this.sayIt(['Merry Christmas!', 'Ho ho ho! 🎄', 'Allez!', 'Best belayer ever!'][Math.floor(Math.random() * 4)], 1.5); return; }
    const h = [...this.route].find(h => dist(p, h) < 60);
    if (h && h.note) { const t = this.tags.find(t => t.h === h); if (t) { t.t0 = this.time; t.big = true; } this.sfx('ornament'); return; }
    if (h) { this.sfx('ornament'); this.burst(h.x, h.y, 'sparkle', 8); return; }
    this.firework(p.x, p.y);
  }
  firework(x, y) {
    x = x ?? (Math.random() - 0.5) * 700; y = y ?? (TOP_Y - 200 + Math.random() * 300);
    this.sfx('firework'); this.burst(x, y, 'firework', 26);
  }
  sayIt(text, dur = 1.6) { this.say = { text, t0: this.time, dur }; }
  burst(x, y, kind, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = kind === 'firework' ? 200 + Math.random() * 260 : 60 + Math.random() * 120;
      this.parts.push({ kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (kind === 'chalk' ? 40 : 0), t: 0, life: kind === 'firework' ? 1.4 : 0.9, r: kind === 'chalk' ? 10 + Math.random() * 12 : 5 + Math.random() * 5, col: HOLD_COLS[Math.floor(Math.random() * HOLD_COLS.length)] });
    }
  }

  // ================= autoplay (video) =================
  async autoplay() {
    const gen = this.autoGen; this.auto = true;
    const alive = () => gen === this.autoGen && !this.disposed;
    const ghost = this.ghost = { x: 0.62, y: 0.9, on: true, press: 0, world: false };
    const moveScreen = async (x, y, dur = 0.6) => { const s = { x: ghost.x, y: ghost.y }; ghost.world = false; await this.tween(dur, k => { ghost.x = lerp(s.x, x, k); ghost.y = lerp(s.y, y, k); }); };
    const press = async () => { await this.tween(0.16, k => { ghost.press = Math.sin(Math.PI * k); }); };
    await this.wait(1.2); if (!alive()) return;
    await moveScreen(0.5, 0.52, 0.8); await press(); await this.dip();
    await this.wait(1.4); if (!alive()) return;
    const toScreen = h => ({ x: (h.x * this.s + this.W / 2) / this.W, y: (this.H / 2 - (h.y - this.cam.y) * this.s) / this.H });
    await moveScreen(0.5, 0.62, 0.5); await press(); await this.grabStart();
    for (let i = 0; i <= ROUTE_N && alive(); i++) {
      await this.wait(i === 0 ? 0.6 : 0.5);
      while (this.busy && alive()) await this.wait(0.1);
      const h = this.targetHold(); if (!h) break;
      const p = toScreen(h); await moveScreen(p.x, p.y, 0.45); await press();
      if (h.dyno) {
        this.charging = true; this.charge = 0; this.sfx('charge');
        await this.tween(0.9, k => { ghost.press = 1; });
        this.charging = false; ghost.press = 0; await this.dyno(h);
      } else await this.moveTo(h);
      if (h.note) await this.wait(2.2);
    }
    while (this.busy && alive()) await this.wait(0.1);
    await this.wait(5);
    if (!alive()) return;
    const cp = toScreen({ x: this.c.hip.x, y: this.c.hip.y + 60 });
    await moveScreen(cp.x, cp.y, 0.6); await press(); this.wave = 1.6; this.sfx('wave'); this.sayIt('Merry Christmas!', 1.5);
    await this.wait(1.2); ghost.on = false;
    this.auto = false; this.done = true;
  }

  // ================= frame loop =================
  resize() {
    const el = this.canvas, p = el.parentElement || el;
    const dpr = Math.min(2, window.devicePixelRatio || 1); this.dpr = dpr;
    const w = this.fixedSize ? this.fixedSize[0] : p.clientWidth, h = this.fixedSize ? this.fixedSize[1] : p.clientHeight;
    el.width = Math.max(2, Math.round(w * (this.fixedSize ? 1 : dpr))); el.height = Math.max(2, Math.round(h * (this.fixedSize ? 1 : dpr)));
    if (this.fixedSize) this.dpr = 1;
    this.W = el.width; this.H = el.height;
    // fit ~1250 units wide, ~1000 tall
    this.s = this.W / this.H < 0.8 ? this.W / 1120 : Math.min(this.W / 1250, this.H / 950);
  }
  _loop(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._loop);
    if (this.paused || this.external) { this._last = now; return; }
    const dt = Math.min(this.maxDt, (now - this._last) / 1000); this._last = now;
    this.step(dt); this.draw();
  }
  step(dt) {
    this.time += dt; const t = this.time;
    for (let i = this.waits.length - 1; i >= 0; i--) if (t >= this.waits[i].at) { const w = this.waits.splice(i, 1)[0]; w.r(); }
    for (let i = this.tweens.length - 1; i >= 0; i--) { const tw = this.tweens[i], k = clamp01((t - tw.t0) / tw.dur); tw.fn(tw.ease(k)); if (k >= 1) { this.tweens.splice(i, 1); tw.r(); } }
    if (this.charging) this.charge = Math.min(1, this.charge + dt / 0.8);
    // body follows the hands
    const c = this.c;
    if (!c.standing) {
      const p = this.pose();
      const k = 1 - Math.pow(0.0001, dt);
      const swing = (c.swing || 0) * 60, crouch = (c.crouch || 0) * 30;
      const mant = c.mantle || 0;
      const shT = { x: p.sh.x + swing, y: p.sh.y - crouch + mant * 120 }, hipT = { x: p.hip.x + swing * 1.6, y: p.hip.y - crouch + mant * 150 };
      c.sh.x = lerp(c.sh.x, shT.x, k); c.sh.y = lerp(c.sh.y, shT.y, k); c.hip.x = lerp(c.hip.x, hipT.x, k); c.hip.y = lerp(c.hip.y, hipT.y, k);
      if (c.standingTop) { c.feet.L = lerpP(c.feet.L, { x: -26, y: STAR.y + 66 }, k, 0); c.feet.R = lerpP(c.feet.R, { x: 26, y: STAR.y + 66 }, k, 0); c.hip = lerpP(c.hip, { x: 0, y: STAR.y + 196 }, k, 0); c.sh = lerpP(c.sh, { x: 0, y: STAR.y + 284 }, k, 0); }
    }
    // camera
    const targetY = this.stage === 'bag' ? 420 : clamp((c.sh.y + c.hip.y) / 2 + (this.stage === 'play' ? -120 : 60), 420, this.stage === 'play' ? STAR.y + 60 : TOP_Y - 20);
    this.cam.y = lerp(this.cam.y, targetY, 1 - Math.pow(0.02, dt));
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.t += dt;
      if (p.t > p.life) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'firework') { p.vy -= 160 * dt; p.vx *= 0.98; }
      else if (p.kind === 'cloud') { p.vx *= 0.97; p.vy *= 0.97; p.r += dt * 0.12; }
      else { p.vy -= 60 * dt; p.vx *= 0.96; }
    }
    this.wave = Math.max(0, this.wave - dt);
    if (this.stage === 'play' && !this.auto && Math.random() < dt * 0.25) this.firework();
  }

  // ================= drawing =================
  sx(x) { return this.W / 2 + x * this.s; }
  sy(y) { return this.H / 2 - (y - this.cam.y) * this.s; }
  draw() {
    const g = this.ctx, W = this.W, H = this.H, s = this.s;
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.drawGym(g);
    g.save(); g.translate(W / 2, H / 2 + this.cam.y * s); g.scale(s, -s);
    this.drawWall(g);
    this.drawHolds(g);
    this.drawClimber(g);
    this.drawParts(g, false);
    g.restore();
    this.drawTags(g);
    this.drawSay(g);
    this.drawHint(g);
    if (this.stage === 'bag' || this.bag.cover > 0) this.drawBag(g);
    this.drawParts(g, true);
    if (this.banner > 0) this.drawBanner(g);
    this.drawGhost(g);
  }
  drawGym(g) {
    const W = this.W, H = this.H, s = this.s;
    const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#e9e6f1'); grd.addColorStop(1, '#d9d4e6');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // tall night windows behind the wall
    const par = 0.4, oy = this.cam.y * s * par;
    for (let i = -3; i <= 3; i++) {
      const x = W / 2 + i * 360 * s, w = 220 * s, top = H * 0.08 - oy % (900 * s), h = 820 * s;
      for (let j = -1; j <= 2; j++) {
        const y = top + j * 900 * s;
        g.fillStyle = '#2b3266'; roundRect(g, x - w / 2, y, w, h, 110 * s); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        for (let k = 0; k < 14; k++) { const fx = x - w / 2 + ((k * 73 + i * 31) % 200) * s, fy = y + (((k * 137 + this.time * 40 + j * 50) % 800)) * s; if (fy > y + 10 && fy < y + h - 10) { g.beginPath(); g.arc(fx, fy, 3 * s, 0, 7); g.fill(); } }
        g.strokeStyle = '#f4f1ea'; g.lineWidth = 12 * s; roundRect(g, x - w / 2, y, w, h, 110 * s); g.stroke();
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.moveTo(x - w / 2, y + h * 0.45); g.lineTo(x + w / 2, y + h * 0.45); g.lineWidth = 8 * s; g.stroke();
      }
    }
  }
  drawWall(g) {
    const t = this.time;
    // crash pad
    g.fillStyle = '#3b3f8f'; roundRect(g, -700, -60, 1400, 110, 18); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 4; for (let x = -500; x <= 500; x += 250) { g.beginPath(); g.moveTo(x, -55); g.lineTo(x, 45); g.stroke(); }
    // trunk
    g.fillStyle = '#b7834f'; g.fillRect(-TRUNK.w, 0, TRUNK.w * 2, TRUNK.y1);
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(-TRUNK.w, 0, TRUNK.w * 2, TRUNK.y1);
    // tiers (back to front so the upper ones overlap)
    TIERS.forEach((tr, i) => {
      g.beginPath(); g.moveTo(-tr.w0, tr.y0); g.lineTo(tr.w0, tr.y0); g.lineTo(tr.w1, tr.y1); g.lineTo(-tr.w1, tr.y1); g.closePath();
      g.fillStyle = ['#2c9a5a', '#2a9154', '#28894f', '#26804a'][i]; g.fill();
      g.save(); g.clip();
      // plywood panel seams + t-nut grid
      g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 3;
      for (let x = -600; x <= 600; x += 200) { g.beginPath(); g.moveTo(x, tr.y0); g.lineTo(x, tr.y1); g.stroke(); }
      for (let y = tr.y0; y <= tr.y1; y += 200) { g.beginPath(); g.moveTo(-600, y); g.lineTo(600, y); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let y = tr.y0 + 25; y < tr.y1; y += 50) for (let x = -575; x < 600; x += 50) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
      // snow on the edge
      g.fillStyle = '#f7f7fb'; g.beginPath(); g.moveTo(-tr.w0 - 10, tr.y0 - 5);
      for (let k = 0; k <= 12; k++) { const x = lerp(-tr.w0, tr.w0, k / 12); g.lineTo(x, tr.y0 + 18 + (k % 2) * 16); }
      g.lineTo(tr.w0 + 10, tr.y0 - 5); g.closePath(); g.fill();
      g.restore();
      g.beginPath(); g.moveTo(-tr.w0, tr.y0); g.lineTo(tr.w0, tr.y0); g.lineTo(tr.w1, tr.y1); g.lineTo(-tr.w1, tr.y1); g.closePath();
      g.strokeStyle = INK; g.lineWidth = 7; g.stroke();
    });
    // volumes
    for (const v of this.volumes) {
      g.save(); g.translate(v.x, v.y); g.rotate(v.rot);
      g.beginPath(); g.moveTo(0, v.s); g.lineTo(v.s * 0.9, -v.s * 0.5); g.lineTo(-v.s * 0.9, -v.s * 0.5); g.closePath();
      g.fillStyle = v.col; g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
      g.beginPath(); g.moveTo(0, v.s); g.lineTo(0, -v.s * 0.1); g.lineTo(v.s * 0.9, -v.s * 0.5); g.moveTo(0, -v.s * 0.1); g.lineTo(-v.s * 0.9, -v.s * 0.5); g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 3; g.stroke();
      g.restore();
    }
    // string lights along the tier edges: dim until you top out (or when Lights are on, softly)
    const glowK = this.treeGlow || 0;
    for (const L of this.lights) {
      const on = this.fx.lights ? Math.max(0.35, glowK > L.d ? 1 : 0) : (glowK > L.d ? 1 : 0.12);
      const tw = 0.75 + 0.25 * Math.sin(this.time * 4 + L.x * 0.05 + L.y * 0.03);
      if (on > 0.3) { g.fillStyle = L.c; g.globalAlpha = 0.25 * on * tw; g.beginPath(); g.arc(L.x, L.y, 22, 0, 7); g.fill(); g.globalAlpha = 1; }
      g.fillStyle = on > 0.3 ? L.c : '#6b6b6b'; g.beginPath(); g.arc(L.x, L.y, 8, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke();
    }
    // route tag at the start
    g.save(); g.translate(TRUNK.w + 20, 200); g.scale(1, -1); g.rotate(0.04);
    g.fillStyle = '#fffdf6'; roundRect(g, 0, 0, 210, 120, 10); g.fill(); g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
    g.fillStyle = ROUTE_COL; g.fillRect(0, 0, 210, 26);
    g.fillStyle = '#fff'; g.font = `700 16px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('ROUTE', 12, 14);
    g.fillStyle = INK; g.font = `22px ${MARKER}`; fitLine(g, this.card?.route || 'Jingle Crimps', 12, 54, 186);
    g.font = `700 15px ${FONT}`; g.fillText(`Grade ${this.card?.grade || 'V3'}`, 12, 84);
    g.font = `14px ${FONT}`; g.fillStyle = '#5b5866'; fitLine(g, `Set by ${this.card?.from || 'a friend'}`, 12, 105, 186);
    g.restore();
  }
  drawHolds(g) {
    for (const h of this.filler) drawHold(g, h, 1);
    for (const h of this.start) { drawHold(g, h, 1); this.tape(g, h); }
    const target = this.stage === 'climb' && !this.busy ? (this.next === 0 ? null : this.targetHold()) : null;
    for (const h of this.route) {
      if (h.kind === 'star') { this.drawStar(g, h); continue; }
      if (h.ornament) drawOrnament(g, h, h.done || (this.treeGlow || 0) > h.y / 2400, this.time); else drawHold(g, h, 1);
      if (!h.ornament) this.tape(g, h);
      if (h.dyno) { g.save(); g.translate(h.x + 40, h.y + 34); g.scale(1, -1); g.fillStyle = '#ff5fa2'; g.font = `18px ${MARKER}`; g.fillText('DYNO!', 0, 0); g.restore(); }
    }
    if (target || (this.stage === 'climb' && this.next === 0)) {
      const hs = target ? [target] : this.start;
      for (const h of hs) {
        const p = 0.5 + 0.5 * Math.sin(this.time * 5);
        g.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * p})`; g.lineWidth = 6;
        g.beginPath(); g.arc(h.x, h.y, (h.size || 30) + 16 + 8 * p, 0, 7); g.stroke();
        g.strokeStyle = `rgba(255,95,162,${0.6})`; g.lineWidth = 3; g.beginPath(); g.arc(h.x, h.y, (h.size || 30) + 26 + 8 * p, 0, 7); g.stroke();
      }
      if (target && target.dyno && this.charging) {
        g.strokeStyle = '#ffd25e'; g.lineWidth = 12; g.lineCap = 'round';
        g.beginPath(); g.arc(this.c.sh.x, this.c.sh.y - 20, 70, Math.PI / 2, Math.PI / 2 - Math.PI * 2 * this.charge, true); g.stroke();
      }
    }
  }
  tape(g, h) { g.save(); g.translate(h.x - 26, h.y - 30); g.rotate(-0.3); g.fillStyle = ROUTE_COL; g.fillRect(-12, -5, 24, 10); g.restore(); }
  drawStar(g, h) {
    const glow = (this.treeGlow || 0), pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    if (glow > 0.9 || this.next === ROUTE_N + 1) { g.fillStyle = `rgba(255,214,90,${0.18 + 0.15 * pulse + 0.25 * glow})`; g.beginPath(); g.arc(h.x, h.y, 120 + 20 * pulse, 0, 7); g.fill(); }
    g.save(); g.translate(h.x, h.y); g.rotate(Math.sin(this.time * 1.5) * 0.05);
    starPath(g, 0, 0, 70, 30, 5); g.fillStyle = glow > 0.95 ? '#ffd65a' : '#f2c14e'; g.fill(); g.strokeStyle = INK; g.lineWidth = 7; g.stroke();
    starPath(g, 0, 4, 40, 17, 5); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill();
    g.restore();
  }
  drawClimber(g) {
    const c = this.c, col = this.colors || { top: '#e8433a', hat: '#2c9a5a', skin: '#f7d4bc' };
    const face = this.facing > 0;
    const { sh, hip } = c;
    const shL = { x: sh.x - 26, y: sh.y - 4 }, shR = { x: sh.x + 26, y: sh.y - 4 };
    const hpL = { x: hip.x - 16, y: hip.y }, hpR = { x: hip.x + 16, y: hip.y };
    let hL = c.hands.L, hR = c.hands.R;
    if (face) { const w = this.wave > 0 ? Math.sin(this.time * 14) * 30 : 0; hL = { x: sh.x - 60, y: sh.y - 70 }; hR = { x: sh.x + 70 + w * 0.3, y: sh.y + 80 + w }; }
    const limb = (a, b, l1, l2, out, c1, c2, w1, w2, end) => {
      const j = ik(a, b, l1, l2, out);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = INK; g.lineWidth = w1 + 7; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(j.x, j.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = c1; g.lineWidth = w1; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(j.x, j.y); g.stroke();
      g.strokeStyle = c2; g.lineWidth = w2; g.beginPath(); g.moveTo(j.x, j.y); g.lineTo(b.x, b.y); g.stroke();
      end && end(b, j);
    };
    const pants = '#3a3550', shoe = '#ff8a3d';
    const foot = (b, j) => { g.save(); g.translate(b.x, b.y); const a = Math.atan2(b.y - j.y, b.x - j.x); g.fillStyle = shoe; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.ellipse(0, -4, 20, 11, a * 0 + (b.x < hip.x ? 0.2 : -0.2), 0, 7); g.fill(); g.stroke(); g.restore(); };
    const hand = (b) => { g.fillStyle = col.skin; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(b.x, b.y, 13, 0, 7); g.fill(); g.stroke(); if (this.chalkHands) { g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.arc(b.x, b.y + 2, 9, 0, 7); g.fill(); } };
    const reach = (h, f, max) => { const d = dist(h, f); return d <= max ? f : { x: h.x + (f.x - h.x) * max / d * 0.9 + (f.x < h.x ? -6 : 6), y: h.y + (f.y - h.y) * max / d }; };
    limb(hpL, reach(hpL, c.feet.L, 140), 68, 66, -1, pants, pants, 24, 20, foot);
    limb(hpR, reach(hpR, c.feet.R, 140), 68, 66, 1, pants, pants, 24, 20, foot);
    // torso
    g.save(); const ang = Math.atan2(sh.y - hip.y, sh.x - hip.x) - Math.PI / 2;
    g.translate((sh.x + hip.x) / 2, (sh.y + hip.y) / 2); g.rotate(ang);
    const L = Math.max(60, Math.hypot(sh.x - hip.x, sh.y - hip.y));
    g.fillStyle = col.top; g.strokeStyle = INK; g.lineWidth = 6; roundRect(g, -34, -L / 2 - 14, 68, L + 30, 24); g.fill(); g.stroke();
    if (!face) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 5; g.beginPath(); g.moveTo(-14, L / 2 - 4); g.lineTo(14, L / 2 - 4); g.stroke(); }
    // chalk bag on the belt
    g.fillStyle = '#ffd25e'; g.strokeStyle = INK; g.lineWidth = 4; roundRect(g, face ? 20 : -18, -L / 2 - 30, 36, 34, 9); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.fillRect(face ? 22 : -16, -L / 2 + 0, 32, 6);
    g.restore();
    limb(shL, hL, 54, 52, 1, col.top, col.skin, 20, 17, hand);
    limb(shR, hR, 54, 52, -1, col.top, col.skin, 20, 17, hand);
    // head + beanie
    const hx = sh.x + (sh.x - hip.x) * 0.25, hy = sh.y + 46;
    g.fillStyle = col.skin; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.arc(hx, hy, 32, 0, 7); g.fill(); g.stroke();
    if (face) {
      g.fillStyle = INK; g.beginPath(); g.arc(hx - 11, hy - 2, 4, 0, 7); g.arc(hx + 11, hy - 2, 4, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(hx, hy - 10, 9, Math.PI + 0.3, -0.3, false); g.stroke();
      g.fillStyle = 'rgba(242,106,140,0.6)'; g.beginPath(); g.arc(hx - 19, hy - 10, 6, 0, 7); g.arc(hx + 19, hy - 10, 6, 0, 7); g.fill();
    } else { g.fillStyle = 'rgba(80,50,30,0.85)'; g.beginPath(); g.arc(hx, hy - 6, 26, Math.PI * 1.05, Math.PI * 1.95, true); g.fill(); }
    g.fillStyle = col.hat; g.strokeStyle = INK; g.lineWidth = 6;
    g.beginPath(); g.moveTo(hx - 34, hy + 6); g.quadraticCurveTo(hx - 30, hy + 50, hx, hy + 52); g.quadraticCurveTo(hx + 30, hy + 50, hx + 34, hy + 6); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; roundRect(g, hx - 37, hy, 74, 16, 8); g.fill(); g.stroke();
    g.beginPath(); g.arc(hx + 4 + Math.sin(this.time * 3) * 3, hy + 58, 12, 0, 7); g.fill(); g.stroke();
  }
  drawParts(g, screen) {
    for (const p of this.parts) {
      if (!!p.screen !== screen) continue;
      const a = 1 - p.t / p.life;
      if (p.kind === 'cloud') {
        const W = this.W, H = this.H, m = Math.max(W, H);
        g.fillStyle = `rgba(255,255,255,${0.95 * Math.min(1, a * 1.6)})`;
        g.beginPath(); g.arc(W / 2 + p.x * m, H * (1 - p.y) + 0 * m, p.r * m * (1 + p.t * 1.2), 0, 7); g.fill();
      } else if (p.kind === 'chalk') { g.fillStyle = `rgba(255,255,255,${0.7 * a})`; g.beginPath(); g.arc(p.x, p.y, p.r * (1 + p.t), 0, 7); g.fill(); }
      else if (p.kind === 'sparkle') { g.fillStyle = `rgba(255,214,90,${a})`; starPath(g, p.x, p.y, p.r * 2, p.r, 4); g.fill(); }
      else { g.fillStyle = p.col; g.globalAlpha = a; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); g.globalAlpha = 1; }
    }
  }
  drawTags(g) {
    const s = this.s;
    for (const t of this.tags) {
      const age = this.time - t.t0, big = t.big && age < 3.2;
      if (!big) t.big = false;
      const k = big ? back(clamp01(age / 0.35), 1.4) * (age > 2.9 ? 1 - (age - 2.9) / 0.3 : 1) : 0;
      const hx = this.sx(t.h.x), hy = this.sy(t.h.y);
      // small heart badge stays on the hold
      g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 3 * s;
      g.beginPath(); g.arc(hx + 30 * s, hy - 30 * s, 13 * s, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#e8433a'; g.font = `${16 * s}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥', hx + 30 * s, hy - 29 * s);
      if (k <= 0.01) continue;
      const side = t.h.x < 0 ? 1 : -1, w = 330 * s * k, fs = 24 * s;
      g.save(); g.translate(hx + side * (60 * s + w / 2), hy - 40 * s); g.rotate(side * 0.03); g.scale(k, k);
      g.font = `600 ${fs}px ${FONT}`;
      const lines = wrap(g, t.text, 290 * s), h = lines.length * fs * 1.25 + 36 * s;
      g.fillStyle = '#fffdf6'; g.strokeStyle = INK; g.lineWidth = 4 * s; roundRect(g, -165 * s, -h / 2, 330 * s, h, 14 * s); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,95,162,0.75)'; g.save(); g.rotate(-0.08); g.fillRect(-40 * s, -h / 2 - 12 * s, 80 * s, 22 * s); g.restore();
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, 0, (i - (lines.length - 1) / 2) * fs * 1.25 + 4 * s));
      g.restore();
    }
  }
  drawSay(g) {
    const q = this.say; if (!q) return;
    const age = this.time - q.t0; if (age > q.dur + 0.3) { this.say = null; return; }
    const k = age < 0.25 ? back(age / 0.25, 1.6) : age > q.dur ? 1 - (age - q.dur) / 0.3 : 1;
    const s = this.s, c = this.c;
    const x = this.sx(c.sh.x + (this.facing ? 0 : 0)), y = this.sy(c.sh.y + 150);
    g.save(); g.translate(x, y); g.scale(k, k); g.rotate(-0.04);
    g.font = `${30 * s}px ${MARKER}`; const w = g.measureText(q.text).width + 40 * s, h = 54 * s;
    g.fillStyle = '#ffd25e'; g.strokeStyle = INK; g.lineWidth = 4 * s; roundRect(g, -w / 2, -h / 2, w, h, 16 * s); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-10 * s, h / 2 - 2 * s); g.lineTo(0, h / 2 + 16 * s); g.lineTo(12 * s, h / 2 - 2 * s); g.fill(); g.stroke();
    g.fillRect(-12 * s, h / 2 - 8 * s, 26 * s, 8 * s);
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(q.text, 0, 2 * s);
    g.restore();
  }
  drawHint(g) {
    if (this.auto || this.busy) return;
    let target = null, label = '';
    if (this.stage === 'bag') { target = { sx: this.W / 2, sy: this.H * 0.5 }; label = ''; }
    else if (this.stage === 'climb') {
      const h = this.next === 0 ? null : this.targetHold();
      const p = h || { x: 0, y: 330 };
      target = { sx: this.sx(p.x), sy: this.sy(p.y) };
      label = this.next === 0 ? 'Tap the start holds' : h.dyno ? 'Hold to charge, let go to jump!' : h.kind === 'star' ? 'Grab the star!' : this.next <= 2 ? 'Tap the glowing hold' : '';
    }
    if (!target || this.time < this.hintAt - (this.stage === 'climb' && this.next <= 2 ? 99 : 0)) return;
    const s = this.s, a = (this.time * 1.4) % 1, bob = Math.sin(a * Math.PI) * 14 * s;
    drawPointer(g, target.sx + 18 * s, target.sy + 22 * s + bob, s);
    if (label) {
      g.font = `600 ${22 * s}px ${FONT}`; const w = g.measureText(label).width + 30 * s;
      g.fillStyle = 'rgba(35,32,43,0.85)'; roundRect(g, target.sx - w / 2, target.sy + 90 * s, w, 40 * s, 20 * s); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, target.sx, target.sy + 111 * s);
    }
  }
  drawBag(g) {
    const W = this.W, H = this.H, s = Math.min(W / 720, H / 980), b = this.bag;
    const vis = this.stage === 'bag' ? 1 : 0;
    if (vis) {
      g.fillStyle = '#e9e6f1'; g.fillRect(0, 0, W, H);
      // big confetti dots like a gym poster
      const r = rng(5); for (let i = 0; i < 26; i++) { g.fillStyle = HOLD_COLS[i % HOLD_COLS.length]; g.globalAlpha = 0.35; g.beginPath(); g.arc(r() * W, r() * H, (8 + r() * 26) * s, 0, 7); g.fill(); } g.globalAlpha = 1;
      const cx = W / 2, cy = H * 0.56 + Math.sin(this.time * 1.6) * 6 * s, sq = 1 + b.squish * 0.08;
      // rope + carabiner
      g.strokeStyle = '#7a4fd6'; g.lineWidth = 10 * s; g.beginPath(); g.moveTo(cx, H * 0.12 + 80 * s); g.lineTo(cx, cy - 250 * s); g.stroke();
      g.strokeStyle = '#9aa0ad'; g.lineWidth = 12 * s; g.beginPath(); g.ellipse(cx, cy - 225 * s, 22 * s, 40 * s, 0, 0, 7); g.stroke();
      g.save(); g.translate(cx, cy); g.scale(sq, 2 - sq);
      // bag body
      g.fillStyle = '#e8433a'; g.strokeStyle = INK; g.lineWidth = 8 * s;
      g.beginPath(); g.moveTo(-150 * s, -150 * s); g.lineTo(150 * s, -150 * s); g.quadraticCurveTo(175 * s, 100 * s, 120 * s, 170 * s); g.quadraticCurveTo(0, 200 * s, -120 * s, 170 * s); g.quadraticCurveTo(-175 * s, 100 * s, -150 * s, -150 * s); g.closePath(); g.fill(); g.stroke();
      // snowflake print
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5 * s; g.lineCap = 'round';
      for (const [x, y] of [[-80, -60], [60, -40], [-30, 60], [90, 90], [-110, 110]]) for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; g.beginPath(); g.moveTo((x - Math.cos(a) * 16) * s, (y - Math.sin(a) * 16) * s); g.lineTo((x + Math.cos(a) * 16) * s, (y + Math.sin(a) * 16) * s); g.stroke(); }
      // brush holder
      g.fillStyle = '#27407a'; g.strokeStyle = INK; g.lineWidth = 6 * s; roundRect(g, 140 * s, -80 * s, 40 * s, 120 * s, 10 * s); g.fill(); g.stroke();
      g.fillStyle = '#f6b931'; roundRect(g, 148 * s, -130 * s, 24 * s, 60 * s, 6 * s); g.fill(); g.stroke();
      // fleece rim
      g.fillStyle = '#ffffff'; for (let i = 0; i <= 9; i++) { g.beginPath(); g.arc((-150 + i * 33) * s, -152 * s, 24 * s, 0, 7); g.fill(); }
      g.strokeStyle = INK; g.lineWidth = 6 * s; g.beginPath(); g.ellipse(0, -150 * s, 160 * s, 34 * s, 0, 0, 7); g.stroke();
      g.fillStyle = '#2a2540'; g.beginPath(); g.ellipse(0, -150 * s, 120 * s, 20 * s, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(0, -146 * s, 100 * s, 13 * s, 0, 0, 7); g.fill();
      g.restore();
      // tag with the name
      g.save(); g.translate(cx - 175 * s, cy - 60 * s); g.rotate(-0.25 + Math.sin(this.time * 2) * 0.05);
      g.fillStyle = '#fffdf6'; g.strokeStyle = INK; g.lineWidth = 5 * s; roundRect(g, -80 * s, 0, 160 * s, 74 * s, 12 * s); g.fill(); g.stroke();
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${15 * s}px ${FONT}`; g.fillText('CHALK FOR', 0, 20 * s);
      g.font = `${26 * s}px ${MARKER}`; fitLine(g, this.card?.to || 'YOU', 0, 50 * s, 140 * s, 'center');
      g.restore();
      // hand dipping in
      if (b.dip > 0) { const hy = lerp(-60, cy - 120 * s, eout(b.dip)); drawArm(g, cx + 10 * s, hy, s, this.colors?.skin || '#f7d4bc'); }
      // title
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `800 ${Math.round(56 * s)}px ${FONT}`; fitLine(g, 'TOP OUT FOR CHRISTMAS', W / 2, H * 0.12, W * 0.9, 'center');
      g.font = `${Math.round(28 * s)}px ${MARKER}`; g.fillStyle = '#e8433a'; g.fillText('Dip in for some chalk ✋', W / 2, H * 0.12 + 50 * s);
    }
    if (b.cover > 0) { g.fillStyle = `rgba(255,255,255,${b.cover})`; g.fillRect(0, 0, W, H); }
  }
  drawBanner(g) {
    if (this.bannerHidden) return;
    const W = this.W, H = this.H, k = this.banner, s = Math.min(W / 720, H / 980);
    const w = Math.min(W * 0.88, 640 * s), card = this.card;
    g.save(); g.font = `600 ${22 * s}px ${FONT}`;
    const lines = wrap(g, card.msg || 'Merry Christmas!', w - 60 * s);
    const h = 170 * s + lines.length * 30 * s;
    const x = (W - w) / 2, y = H - h - 30 * s;
    this.bannerRect = { x, y, w, h };
    g.translate(W / 2, y + h / 2); g.scale(k, k); g.rotate(-0.015); g.translate(-W / 2, -(y + h / 2));
    g.fillStyle = '#fffdf6'; g.strokeStyle = INK; g.lineWidth = 6 * s; roundRect(g, x, y, w, h, 20 * s); g.fill(); g.stroke();
    g.fillStyle = '#e8433a'; roundRect(g, x, y, w, 64 * s, 20 * s); g.fill(); g.fillRect(x, y + 34 * s, w, 30 * s); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${32 * s}px ${MARKER}`;
    fitLine(g, `Merry Christmas${card.to ? ', ' + card.to : ''}!`, W / 2, y + 34 * s, w - 40 * s, 'center');
    g.fillStyle = INK; g.font = `600 ${22 * s}px ${FONT}`;
    lines.forEach((l, i) => g.fillText(l, W / 2, y + 96 * s + i * 30 * s));
    g.font = `${24 * s}px ${MARKER}`; g.fillStyle = '#7a4fd6'; g.textAlign = 'right';
    if (card.from) g.fillText(`— ${card.from}`, x + w - 26 * s, y + h - 30 * s);
    g.textAlign = 'left'; g.font = `700 ${15 * s}px ${FONT}`; g.fillStyle = '#ff5fa2'; g.fillText(`${card.route} · ${card.grade} · SENT ✓`, x + 26 * s, y + h - 30 * s);
    g.restore();
  }
  drawGhost(g) {
    const gh = this.ghost; if (!gh || !gh.on || !this.auto) return;
    drawPointer(g, gh.x * this.W, gh.y * this.H, Math.min(this.W / 900, this.H / 900) * 1.1, gh.press);
  }
}

// ---------- drawing helpers ----------
function lerpP(a, b, k, arc = 0) { return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) + arc * Math.sin(Math.PI * k) }; }
function ik(a, b, l1, l2, dir) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  if (d >= l1 + l2) return { x: a.x + dx * l1 / (l1 + l2), y: a.y + dy * l1 / (l1 + l2) };
  const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), ang = Math.atan2(dy, dx) + dir * Math.acos(ca);
  return { x: a.x + Math.cos(ang) * l1, y: a.y + Math.sin(ang) * l1 };
}
function roundRect(g, x, y, w, h, r) { r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function starPath(g, x, y, R, r, n) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); }
function wrap(g, text, maxW) { const out = []; let line = ''; for (const w of String(text).split(/\s+/)) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out.slice(0, 5); }
function fitLine(g, text, x, y, maxW, align = 'left') { const m = /(\d+)px/.exec(g.font); let size = m ? +m[1] : 20; while (g.measureText(text).width > maxW && size > 9) { size -= 1; g.font = g.font.replace(/\d+(\.\d+)?px/, size + 'px'); } g.textAlign = align; g.fillText(text, x, y); }
function drawHold(g, h, k) {
  g.save(); g.translate(h.x, h.y); g.rotate(h.rot || 0); const s = h.size || 24;
  g.fillStyle = h.col; g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath();
  if (h.kind === 'jug') { g.moveTo(-s, -s * 0.4); g.quadraticCurveTo(-s, s * 0.9, 0, s * 0.8); g.quadraticCurveTo(s, s * 0.9, s, -s * 0.4); g.quadraticCurveTo(0, -s * 0.9, -s, -s * 0.4); }
  else if (h.kind === 'crimp') { g.ellipse(0, 0, s, s * 0.38, 0, 0, 7); }
  else if (h.kind === 'sloper') { g.arc(0, 0, s * 0.9, 0, 7); }
  else if (h.kind === 'pinch') { g.moveTo(-s * 0.4, -s); g.quadraticCurveTo(s * 0.7, -s * 0.2, -s * 0.4, s); g.quadraticCurveTo(-s * 0.9, 0, -s * 0.4, -s); }
  else { g.ellipse(0, 0, s * 0.75, s * 0.6, 0, 0, 7); }
  g.fill(); g.stroke();
  if (h.kind === 'pocket') { g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(0, 0, s * 0.35, s * 0.25, 0, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.ellipse(-s * 0.3, s * 0.2, s * 0.25, s * 0.12, -0.5, 0, 7); g.fill();
  g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 3.5, 0, 7); g.fill();
  g.restore();
}
function drawOrnament(g, h, lit, t) {
  const r = 36;
  if (lit) { g.fillStyle = 'rgba(255,230,150,0.35)'; g.beginPath(); g.arc(h.x, h.y, r + 22 + 4 * Math.sin(t * 4 + h.k), 0, 7); g.fill(); }
  g.fillStyle = '#c9c3b6'; g.strokeStyle = INK; g.lineWidth = 4; roundRect(g, h.x - 11, h.y + r - 6, 22, 16, 4); g.fill(); g.stroke();
  g.fillStyle = h.oc; g.beginPath(); g.arc(h.x, h.y, r, 0, 7); g.fill(); g.lineWidth = 5; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 5; g.beginPath(); g.moveTo(h.x - r + 4, h.y + 6); g.quadraticCurveTo(h.x, h.y - 10, h.x + r - 4, h.y + 6); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(h.x - 12, h.y + 14, 9, 6, -0.6, 0, 7); g.fill();
}
function drawPointer(g, x, y, s, press = 0) {
  g.save(); g.translate(x, y); g.scale(s * (1 - 0.12 * press), s * (1 - 0.12 * press)); g.rotate(-0.35);
  g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 5;
  roundRect(g, -10, -2, 22, 66, 11); g.fill(); g.stroke();
  roundRect(g, -20, 40, 56, 60, 18); g.fill(); g.stroke();
  g.fillStyle = '#ff5fa2'; roundRect(g, -14, 96, 46, 16, 5); g.fill(); g.stroke();
  if (press) { g.strokeStyle = `rgba(255,95,162,${press})`; g.lineWidth = 4; g.beginPath(); g.arc(1, -4, 26 + 10 * press, 0, 7); g.stroke(); }
  g.restore();
}
function drawArm(g, x, y, s, skin) {
  g.save(); g.translate(x, y);
  g.strokeStyle = INK; g.lineWidth = 50 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -400 * s); g.lineTo(0, 0); g.stroke();
  g.strokeStyle = skin; g.lineWidth = 40 * s; g.beginPath(); g.moveTo(0, -400 * s); g.lineTo(0, 0); g.stroke();
  g.fillStyle = skin; g.strokeStyle = INK; g.lineWidth = 6 * s; g.beginPath(); g.ellipse(0, 18 * s, 34 * s, 40 * s, 0, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = '#e8433a'; g.lineWidth = 46 * s; g.beginPath(); g.moveTo(0, -400 * s); g.lineTo(0, -150 * s); g.stroke();
  g.restore();
}
