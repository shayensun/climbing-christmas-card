// "Top Out for Christmas" — a climbing wall shaped like a Christmas tree, drawn on a 2D canvas.
// Dip into the chalk bag, then climb: drag a hand (or a foot) onto a hold of your route's colour,
// or just tap a hold. Three routes, easy to hard, all finish on the star — match it with both hands.
import { TOPS, HATS, SKINS } from './data.js';
import {
  TIERS, TRUNK, STAR, GROUND, ROUTES, BODY, halfWidth, buildWall, solveBody, tryMove, moveHand, bestHand, solveHands,
  allowed, clamp, lerp, dist, rng,
} from './wall.js';

const clamp01 = v => clamp(v, 0, 1);
const eio = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const eout = t => 1 - Math.pow(1 - t, 3);
const back = (t, c = 1.7) => 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
const FONT = '"Rubik", "Fredoka", system-ui, sans-serif';
const MARKER = '"Permanent Marker", "Rubik", cursive';
const INK = '#23202b';
const HOLD_COLS = ['#f26aa3', '#f6b931', '#18a89b', '#7a4fd6', '#ff8a3d', '#3b7ae0', '#9bd14a', '#e8433a'];
const LIMBS = ['LH', 'RH', 'LF', 'RF'];
const NOTE_COLS = ['#e8433a', '#f6b931', '#3b7ae0', '#9bd14a', '#f26aa3', '#7a4fd6'];
const COL_NAME = { pink: 'pink', yellow: 'yellow', teal: 'teal' };

export class ClimbScene {
  constructor(canvas, { sfx = () => { }, onStage = () => { }, mode = 'viewer' } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.sfx = sfx; this.onStage = onStage; this.mode = mode;
    this.time = 0; this.maxDt = 0.05; this.tweens = []; this.waits = []; this.parts = []; this.fx = { lights: true };
    const W = buildWall(); this.holds = W.holds; this.deco = W.deco; this.star = W.star;
    this.routeHolds = this.holds.filter(h => !h.deco);
    this.buildDecor();
    this.reset();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(canvas.parentElement || canvas);
    this._loop = this._loop.bind(this); this._last = performance.now(); this._raf = requestAnimationFrame(this._loop);
  }
  dispose() { cancelAnimationFrame(this._raf); this._ro.disconnect(); this.disposed = true; }
  pause() { this.paused = true; } resume() { this.paused = false; this._last = performance.now(); }

  buildDecor() {
    const r = rng(5);
    this.volumes = [];
    for (const t of TIERS) for (let i = 0; i < 2; i++) {
      const y = lerp(t.y0 + 90, t.y1 - 130, r()), hw = halfWidth(y), x = (i ? 1 : -1) * hw * (0.62 + r() * 0.18);
      if (this.holds.some(h => dist(h, { x, y }) < 90)) continue;
      this.volumes.push({ x, y, s: 60 + r() * 40, rot: r() * 6.28, col: r() < 0.5 ? '#2f8d5a' : '#e8433a' });
    }
    this.lights = [];
    for (const t of TIERS) for (let i = 0; i <= 10; i++) {
      const y = lerp(t.y0 + 4, t.y1, i / 10 * 0.85), hw = halfWidth(y);
      for (const s of [-1, 1]) this.lights.push({ x: s * (hw - 8), y, c: ['#ffd25e', '#ff6b5e', '#7fdc8f', '#7fb8ff'][(i + (s > 0 ? 2 : 0)) % 4], d: y / 2400 });
    }
  }

  // ================= data =================
  setCard(card) {
    this.card = card;
    this.colors = { top: TOPS[card.top], hat: HATS[card.hat], skin: SKINS[card.skin] };
    const notes = card.notes.map(t => t.trim()).filter(Boolean), n = notes.length;
    // notes hang on the tree as ornaments at the edge; climbing past one opens it
    this.notes = notes.map((text, i) => {
      const y = n === 1 ? 1200 : lerp(560, 2120, i / (n - 1)), side = i % 2 ? 1 : -1;
      return { text, y, x: side * (halfWidth(y) - 26), side, col: NOTE_COLS[i % 6], open: this.notes?.[i]?.open || false };
    });
  }
  routeName(id) { const i = ROUTES.findIndex(r => r.id === id); return this.card?.routes?.[i] || ROUTES[i].id; }

  // ================= state =================
  reset() {
    this.stage = 'bag'; this.tweens = []; this.waits = []; this.parts = []; this.tags = [];
    this.busy = false; this.route = null; this.topped = false; this.auto = false; this.autoGen = (this.autoGen || 0) + 1; this.done = false;
    this.bag = { dip: 0, squish: 0, cover: 0 };
    this.cam = { y: 420 };
    this.idle = 0; this.drag = null; this.treeGlow = 0; this.banner = 0; this.bannerHidden = false; this.wave = 0; this.facing = 0;
    this.chalkHands = 0; this.highest = 0; this.say = null;
    if (this.notes) for (const n of this.notes) n.open = false;
    // limbs: where they hold (L) and where they are drawn (D)
    this.L = { LH: { x: -58, y: 205, free: true }, RH: { x: 58, y: 205, free: true }, LF: { x: -26, y: GROUND, hold: { ground: true } }, RF: { x: 26, y: GROUND, hold: { ground: true } } };
    this.D = {}; for (const k of LIMBS) this.D[k] = { x: this.L[k].x, y: this.L[k].y };
    this.body = { sh: { x: 0, y: 268 }, hip: { x: 0, y: 180 } };
    this.onStage && this.onStage('bag');
  }
  wait(s) { return new Promise(r => this.waits.push({ at: this.time + s, r })); }
  tween(dur, fn, ease = eio) { return new Promise(r => this.tweens.push({ t0: this.time, dur, fn, ease, r })); }
  sayIt(text, dur = 1.6) { this.say = { text, t0: this.time, dur }; }
  get standing() { return this.L.LH.free; }

  // ================= input =================
  toWorld(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const x = (cx - r.left) * (this.W / r.width), y = (cy - r.top) * (this.H / r.height);
    return { x: (x - this.W / 2) / this.s, y: this.cam.y - (y - this.H / 2) / this.s, sx: x, sy: y };
  }
  limbAt(p) {
    let best = null, bd = 70;
    for (const k of LIMBS) { const d = dist(p, this.D[k]); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  holdAt(p, r = 52) {
    let best = null, bd = r;
    for (const h of this.routeHolds) { const d = dist(p, h) - (h.top ? 30 : 0); if (d < bd) { bd = d; best = h; } }
    if (!best && p.y < GROUND + 40 && p.y > -60) best = { ground: true, x: p.x, y: GROUND };
    return best;
  }
  pointerDown(cx, cy) {
    if (this.auto) return;
    this.idle = 0;
    const p = this.toWorld(cx, cy);
    if (this.stage === 'bag') { if (!this.busy) this.dip(); return; }
    if (this.stage === 'play') { this.playTap(p); return; }
    if (this.stage !== 'climb' || this.busy) return;
    const tag = this.tags.find(t => dist(p, t.n) < 50); if (tag) { tag.t0 = this.time; return; }
    const limb = this.limbAt(p);
    this.drag = { limb, p0: p, p, moved: false };
  }
  pointerMove(cx, cy) {
    const d = this.drag; if (!d) return;
    d.p = this.toWorld(cx, cy);
    if (dist(d.p, d.p0) > 12) d.moved = true;
  }
  pointerUp() {
    const d = this.drag; this.drag = null;
    if (!d || this.stage !== 'climb' || this.busy) return;
    if (d.limb && d.moved) { const h = this.holdAt(d.p, 60); this.attempt(d.limb, h, true); return; }
    // a tap: on a hold → the best limb goes there
    const h = this.holdAt(d.p0, 56);
    if (h) this.tapHold(h);
  }
  tapHold(h) {
    if (h.ground) return;
    if (this.standing) { if (h.start) this.attempt(h.x < (this.startHolds(h.route)[0].x + this.startHolds(h.route)[1].x) / 2 + 1 ? 'LH' : 'RH', h); else this.nope(h.route ? 'start' : 'colour'); return; }
    if (!allowed('LH', h, this.route)) { this.nope('colour'); return; }
    // try the lower hand first, then the other; then a foot
    const hands = ['LH', 'RH'].sort((a, b) => this.L[a].y - this.L[b].y);
    for (const limb of hands) { if (h.y < this.L[limb].y - 10 && !h.top) continue; const m = moveHand(this.holds, this.L, limb, h, this.route); if (m.ok) { this.commit(limb, h, m.L); return; } }
    for (const limb of ['LF', 'RF'].sort((a, b) => this.L[a].y - this.L[b].y)) { const m = tryMove(this.L, limb, h, this.route); if (m.ok) { this.commit(limb, h, m.L); return; } }
    this.nope('far');
  }
  startHolds(route) { return this.holds.filter(x => x.start && x.route === route); }
  attempt(limb, h, fromDrag = false) {
    if (!h) { this.nope('miss'); return; }
    if (this.standing) {
      if (limb[1] !== 'H' || !h.start) { this.nope(h.route && !h.start ? 'start' : 'miss'); return; }
      this.chooseRoute(h.route, limb, h); return;
    }
    if (limb[1] === 'H') {
      if (h.ground) { this.nope('miss'); return; }
      const m = moveHand(this.holds, this.L, limb, h, this.route);
      if (!m.ok) { this.nope(m.why); return; }
      this.commit(limb, h, m.L);
    } else {
      const m = tryMove(this.L, limb, h.ground ? { ...h, x: h.x } : h, this.route);
      if (!m.ok) { this.nope(m.why); return; }
      this.commit(limb, h, m.L);
    }
  }
  nope(why) {
    this.sfx('wave');
    const col = this.route ? COL_NAME[this.route] : '';
    this.sayIt({ colour: `Only ${col} holds on this route!`, far: 'Too far — try a closer one', busy: 'Already holding that', start: 'Start on a START hold', miss: this.route ? `Drop it on a ${col} hold` : 'Pick a START hold' }[why] || 'Hmm…', 1.6);
  }
  // ================= moves =================
  async chooseRoute(route, limb, h) {
    this.busy = true; this.route = route;
    const st = this.startHolds(route), other = limb === 'LH' ? 'RH' : 'LH', oh = st.find(x => x !== h);
    const gx = (st[0].x + st[1].x) / 2;
    this.onStage('route');
    // walk over, reach up with both hands
    const f0 = { ...this.D.LF }, f1 = { ...this.D.RF };
    await this.tween(0.5, k => { this.D.LF = { x: lerp(f0.x, gx - 26, k), y: GROUND + 14 * Math.abs(Math.sin(k * Math.PI * 2)) }; this.D.RF = { x: lerp(f1.x, gx + 26, k), y: GROUND + 14 * Math.abs(Math.sin(k * Math.PI * 2 + 1.5)) }; this.body.sh.x = this.body.hip.x = lerp(f0.x + 26, gx, k); }, x => x);
    this.L = { LH: null, RH: null, LF: { x: gx - 26, y: GROUND, hold: { ground: true } }, RF: { x: gx + 26, y: GROUND, hold: { ground: true } } };
    this.L[limb] = { x: h.x, y: h.y, hold: h }; this.L[other] = { x: oh.x, y: oh.y, hold: oh };
    await this.animateTo(0.55);
    this.sfx('grab');
    const R = ROUTES.find(r => r.id === route);
    this.sayIt(`${this.routeName(route)} · ${R.grade} — allez!`, 2);
    this.busy = false; this.idle = 0;
  }
  async commit(limb, h, NL) {
    this.busy = true;
    const prev = this.L; this.L = NL;
    await this.animateTo(limb[1] === 'H' ? 0.45 : 0.35, limb);
    this.sfx(h.top ? 'ornament' : 'grab');
    this.burst(this.L[limb].x, this.L[limb].y, 'chalk', 5);
    void prev;
    this.highest = Math.max(this.highest, this.L.LH.y, this.L.RH.y);
    for (const n of this.notes) if (!n.open && this.highest + 40 >= n.y) { n.open = true; this.tags.push({ n, t0: this.time }); this.sfx('ornament'); this.burst(n.x, n.y, 'sparkle', 10); }
    if (this.L.LH.hold?.top && this.L.RH.hold?.top) { this.busy = false; await this.topOut(); return; }
    if ((this.L.LH.hold?.top || this.L.RH.hold?.top) && !this.saidMatch) { this.saidMatch = true; this.sayIt('Match the star with both hands!', 2); }
    else if (Math.random() < 0.25) this.sayIt(['Allez!', 'Nice move!', 'Crushing it!', 'Send it!'][Math.floor(Math.random() * 4)], 1.1);
    this.busy = false; this.idle = 0;
  }
  // animate the drawn limbs to the holds in this.L (the moved limb first, feet after)
  async animateTo(dur, first) {
    const from = {}; for (const k of LIMBS) from[k] = { ...this.D[k] };
    const order = first ? [first, ...LIMBS.filter(k => k !== first)] : LIMBS;
    await this.tween(dur + 0.25, k => {
      order.forEach((limb, i) => {
        const t0 = i === 0 ? 0 : 0.35 + i * 0.12, t = clamp01((k * (dur + 0.25) - t0 * dur) / dur);
        const e = eio(t), a = from[limb], b = this.L[limb];
        if (!b) return;
        const moved = dist(a, b) > 3;
        this.D[limb] = { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e) + (moved ? 30 * Math.sin(Math.PI * e) : 0) };
      });
    }, x => x);
    for (const k of LIMBS) this.D[k] = { x: this.L[k].x, y: this.L[k].y };
  }
  async dip() {
    this.busy = true; this.sfx('dip');
    await this.tween(0.45, k => { this.bag.dip = k; });
    await this.tween(0.25, k => { this.bag.squish = Math.sin(k * Math.PI); });
    this.sfx('chalk');
    for (let i = 0; i < 70; i++) this.parts.push({ kind: 'cloud', x: (Math.random() - 0.5) * 0.2, y: 0.55 + (Math.random() - 0.5) * 0.1, vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.3) * 1.4, r: 0.05 + Math.random() * 0.08, life: 2.2, t: 0, screen: true });
    await this.tween(0.5, k => { this.bag.cover = k; this.bag.dip = 1 - k; });
    this.stage = 'climb'; this.onStage('climb'); this.cam.y = 420; this.chalkHands = 1;
    await this.wait(0.35);
    await this.tween(1.1, k => { this.bag.cover = 1 - k; });
    this.busy = false; this.idle = 0;
    this.sayIt(this.card?.to ? `Pick a route, ${this.card.to}!` : 'Pick a route!', 2.4);
  }
  async topOut() {
    this.busy = true; this.topped = true;
    this.sfx('cheer'); this.sayIt('SENT IT! 🎉', 2);
    await this.tween(1.4, k => { this.treeGlow = k; });
    // mantle onto the star, stand up and turn around
    const from = {}; for (const k of LIMBS) from[k] = { ...this.D[k] };
    const to = { LH: { x: -60, y: STAR.y + 200 }, RH: { x: 74, y: STAR.y + 270 }, LF: { x: -30, y: STAR.y + 66 }, RF: { x: 30, y: STAR.y + 66 } };
    await this.tween(1.0, k => { for (const l of LIMBS) this.D[l] = { x: lerp(from[l].x, to[l].x, k), y: lerp(from[l].y, to[l].y, k) + 60 * Math.sin(Math.PI * k) }; });
    this.facing = 1; this.standTop = true; this.wave = 2.5;
    for (let i = 0; i < 5; i++) setTimeout(() => !this.disposed && this.firework(), i * 380);
    this.stage = 'play'; this.onStage('top');
    await this.wait(0.8);
    await this.tween(0.6, k => { this.banner = k; }, k => back(k, 1.2));
    this.busy = false;
  }
  playTap(p) {
    if (this.banner > 0.5 && this.bannerRect) { const b = this.bannerRect; if (p.sx > b.x && p.sx < b.x + b.w && p.sy > b.y && p.sy < b.y + b.h) { this.bannerHidden = !this.bannerHidden; return; } }
    if (dist(p, { x: this.body.hip.x, y: this.body.hip.y + 60 }) < 120) { this.wave = 1.6; this.sfx('wave'); this.sayIt(['Merry Christmas!', 'Ho ho ho! 🎄', 'Allez!', 'Best belayer ever!'][Math.floor(Math.random() * 4)], 1.5); return; }
    const n = this.notes.find(n => dist(p, n) < 50); if (n) { const t = this.tags.find(t => t.n === n); if (t) t.t0 = this.time; this.sfx('ornament'); return; }
    this.firework(p.x, p.y);
  }
  firework(x, y) {
    x = x ?? (Math.random() - 0.5) * 700; y = y ?? (STAR.y - 200 + Math.random() * 300);
    this.sfx('firework'); this.burst(x, y, 'firework', 26);
  }
  burst(x, y, kind, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = kind === 'firework' ? 200 + Math.random() * 260 : 60 + Math.random() * 120;
      this.parts.push({ kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (kind === 'chalk' ? 40 : 0), t: 0, life: kind === 'firework' ? 1.4 : 0.9, r: kind === 'chalk' ? 10 + Math.random() * 12 : 5 + Math.random() * 5, col: HOLD_COLS[Math.floor(Math.random() * HOLD_COLS.length)] });
    }
  }
  // the next suggested move: [limb, hold]
  suggestion() {
    if (this.stage !== 'climb' || this.busy) return null;
    if (this.standing) { const st = this.startHolds('pink'); return { limb: 'LH', hold: st[0] }; }
    if (this._sug && this._sug.L === this.L) return this._sug.v;
    const m = bestHand(this.holds, this.L, this.route);
    this._sug = { L: this.L, v: m ? { limb: m.limb, hold: m.hold } : null };
    return this._sug.v;
  }

  // ================= autoplay (video) =================
  async autoplay(route = 'pink') {
    const gen = this.autoGen; this.auto = true;
    const alive = () => gen === this.autoGen && !this.disposed;
    const ghost = this.ghost = { x: 0.62, y: 0.9, on: true, press: 0 };
    const scr = p => ({ x: (p.x * this.s + this.W / 2) / this.W, y: (this.H / 2 - (p.y - this.cam.y) * this.s) / this.H });
    const moveTo = async (fn, dur = 0.6) => { const s = { x: ghost.x, y: ghost.y }; await this.tween(dur, k => { const t = fn(); ghost.x = lerp(s.x, t.x, k); ghost.y = lerp(s.y, t.y, k); }); };
    const press = async () => { await this.tween(0.16, k => { ghost.press = Math.sin(Math.PI * k); }); };
    await this.wait(1.2); if (!alive()) return;
    await moveTo(() => ({ x: 0.5, y: 0.52 }), 0.8); await press(); await this.dip();
    await this.wait(1.6); if (!alive()) return;
    // drag the left hand to the route's start
    const st = this.startHolds(route);
    const dragLimb = async (limb, hold) => {
      await moveTo(() => scr(this.D[limb]), 0.5); ghost.press = 1;
      const a = { ...this.D[limb] };
      await this.tween(0.55, k => { const p = { x: lerp(a.x, hold.x, eio(k)), y: lerp(a.y, hold.y, eio(k)) }; this.D[limb] = p; const q = scr(p); ghost.x = q.x; ghost.y = q.y; });
      ghost.press = 0;
    };
    await dragLimb('LH', st[0]); await this.chooseRoute(route, 'LH', st[0]);
    const path = solveHands(this.holds, route, this.L) || [];
    for (const step of path) {
      if (!alive()) return;
      await this.wait(0.35);
      const m = moveHand(this.holds, this.L, step.limb, step.hold, route); if (!m.ok) break;
      await dragLimb(step.limb, step.hold);
      await this.commit(step.limb, step.hold, m.L);
      if (this.tags.length && this.time - this.tags[this.tags.length - 1].t0 < 0.2) await this.wait(1.8);
      if (this.topped) break;
    }
    ghost.on = false;
    while (this.busy && alive()) await this.wait(0.1);
    await this.wait(4.5); if (!alive()) return;
    ghost.on = true;
    await moveTo(() => scr({ x: this.body.hip.x, y: this.body.hip.y + 60 }), 0.6); await press();
    this.wave = 1.6; this.sfx('wave'); this.sayIt('Merry Christmas!', 1.5);
    await this.wait(1.2); ghost.on = false;
    this.auto = false; this.done = true;
  }

  // ================= frame loop =================
  resize() {
    const el = this.canvas, p = el.parentElement || el;
    const dpr = this.fixedSize ? 1 : Math.min(2, window.devicePixelRatio || 1); this.dpr = dpr;
    const w = this.fixedSize ? this.fixedSize[0] : p.clientWidth, h = this.fixedSize ? this.fixedSize[1] : p.clientHeight;
    el.width = Math.max(2, Math.round(w * dpr)); el.height = Math.max(2, Math.round(h * dpr));
    this.W = el.width; this.H = el.height;
    this.s = this.W / this.H < 0.8 ? this.W / 1180 : Math.min(this.W / 1280, this.H / 950);
  }
  _loop(now) {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._loop);
    if (this.paused) { this._last = now; return; }
    const dt = Math.min(this.maxDt, (now - this._last) / 1000); this._last = now;
    this.step(dt); this.draw();
  }
  step(dt) {
    this.time += dt; const t = this.time;
    for (let i = this.waits.length - 1; i >= 0; i--) if (t >= this.waits[i].at) { const w = this.waits.splice(i, 1)[0]; w.r(); }
    for (let i = this.tweens.length - 1; i >= 0; i--) { const tw = this.tweens[i], k = clamp01((t - tw.t0) / tw.dur); tw.fn(tw.ease(k)); if (k >= 1) { this.tweens.splice(i, 1); tw.r(); } }
    this.idle += dt;
    // the dragged limb follows the finger (within reach)
    const D = { ...this.D };
    if (this.drag && this.drag.limb && this.drag.moved) {
      const k = this.drag.limb, b = this.body, root = k[1] === 'H' ? { x: b.sh.x + (k[0] === 'L' ? -24 : 24), y: b.sh.y } : { x: b.hip.x + (k[0] === 'L' ? -16 : 16), y: b.hip.y };
      const max = (k[1] === 'H' ? BODY.arm : BODY.leg) * 1.25, p = this.drag.p, d = dist(root, p);
      D[k] = d > max ? { x: root.x + (p.x - root.x) * max / d, y: root.y + (p.y - root.y) * max / d } : { x: p.x, y: p.y };
      this.D[k] = D[k];
    }
    // body
    const k = 1 - Math.pow(0.0005, dt);
    let target;
    if (this.standTop) target = { sh: { x: 0, y: STAR.y + 322 }, hip: { x: 0, y: STAR.y + 234 } };
    else if (this.standing) target = { sh: { x: (this.D.LF.x + this.D.RF.x) / 2, y: 268 }, hip: { x: (this.D.LF.x + this.D.RF.x) / 2, y: 180 } };
    else { const sb = solveBody(this.D); target = { sh: sb.sh, hip: sb.hip }; }
    for (const part of ['sh', 'hip']) { this.body[part].x = lerp(this.body[part].x, target[part].x, k); this.body[part].y = lerp(this.body[part].y, target[part].y, k); }
    if (this.standing && !this.drag) { const sx = this.body.sh.x; this.D.LH = { x: sx - 58, y: 205 + Math.sin(t * 2) * 3 }; this.D.RH = { x: sx + 58, y: 205 + Math.sin(t * 2 + 1) * 3 }; }
    // camera follows the climber (or the drag)
    const focus = this.drag && this.drag.moved ? Math.max(this.drag.p.y - 150, (this.body.sh.y + this.body.hip.y) / 2) : (this.body.sh.y + this.body.hip.y) / 2;
    const targetY = this.stage === 'bag' ? 420 : clamp(focus + (this.stage === 'play' ? -120 : 90), 420, this.stage === 'play' ? STAR.y + 60 : STAR.y - 40);
    this.cam.y = lerp(this.cam.y, targetY, 1 - Math.pow(0.03, dt));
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
    // while the chalk bag fills the screen nothing behind it is visible
    const hidden = this.stage === 'bag' && this.bag.cover <= 0;
    if (!hidden) {
      this.drawGym(g);
      this.drawWallCached(g);
      g.save(); g.translate(W / 2, H / 2 + this.cam.y * s); g.scale(s, -s);
      this.drawLights(g);
      this.drawHoldsLive(g);
      this.drawNotes(g);
      g.restore();
      this.drawRouteTags(g);
    }
    if (!hidden) {
    g.save(); g.translate(W / 2, H / 2 + this.cam.y * s); g.scale(s, -s);
    this.drawClimber(g, true);
    this.drawClimber(g, false);
    this.drawParts(g, false);
    g.restore();
    }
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
    if (!this._bg || this._bg.W !== W || this._bg.H !== H) {
      const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
      const b = bg.getContext('2d'), grd = b.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#e9e6f1'); grd.addColorStop(1, '#d9d4e6');
      b.fillStyle = grd; b.fillRect(0, 0, W, H);
      const tile = document.createElement('canvas'); tile.width = W; tile.height = Math.ceil(900 * s);
      const t = tile.getContext('2d'), w = 220 * s, h = 820 * s, y = 6 * s;
      for (let i = -3; i <= 3; i++) {
        const x = W / 2 + i * 360 * s;
        t.fillStyle = '#2b3266'; roundRect(t, x - w / 2, y, w, h, 110 * s); t.fill();
        t.strokeStyle = '#f4f1ea'; t.lineWidth = 12 * s; roundRect(t, x - w / 2, y, w, h, 110 * s); t.stroke();
        t.beginPath(); t.moveTo(x, y); t.lineTo(x, y + h); t.moveTo(x - w / 2, y + h * 0.45); t.lineTo(x + w / 2, y + h * 0.45); t.lineWidth = 8 * s; t.stroke();
      }
      this._bg = { W, H, bg, tile };
    }
    g.drawImage(this._bg.bg, 0, 0);
    const par = 0.4, oy = this.cam.y * s * par, top = Math.round(H * 0.08 - oy % (900 * s) - 6 * s);
    for (let j = -1; j <= 2; j++) g.drawImage(this._bg.tile, 0, top + Math.round(j * 900 * s));
    // falling snow in the windows, one path for all of it
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath();
    const r = 3 * s, w = 220 * s, h = 820 * s;
    for (let i = -3; i <= 3; i++) {
      const x = W / 2 + i * 360 * s; if (x + w / 2 < 0 || x - w / 2 > W) continue;
      for (let j = -1; j <= 2; j++) {
        const y = top + 6 * s + j * 900 * s; if (y > H || y + h < 0) continue;
        for (let k = 0; k < 14; k++) { const fx = x - w / 2 + ((k * 73 + i * 31) % 200) * s, fy = y + (((k * 137 + this.time * 40 + j * 50) % 800)) * s; if (fy > y + 10 && fy < y + h - 10 && fy > -r && fy < H + r) { g.moveTo(fx + r, fy); g.arc(fx, fy, r, 0, 7); } }
      }
    }
    g.fill();
  }
  // The wall and its holds don't move, so they are drawn once into horizontal strips (screen-sized, cached) and
  // blitted each frame. Strips are rebuilt on resize and when a route is picked (other colours dim).
  drawWallCached(g) {
    const W = this.W, H = this.H, s = this.s;
    const P = Math.max(64, Math.ceil(320 * s)), SH = P / s; // strip height in px / world units
    const key = `${W}x${H}:${s}:${this.route || ''}`;
    if (!this._strips || this._strips.key !== key) this._strips = { key, map: new Map() };
    const map = this._strips.map, base = H / 2 + this.cam.y * s;
    const k0 = Math.floor((this.cam.y - H / 2 / s) / SH) - 1, k1 = Math.floor((this.cam.y + H / 2 / s) / SH);
    for (let k = Math.max(k0, -1); k <= Math.min(k1, Math.ceil(STAR.y / SH)); k++) {
      let c = map.get(k);
      if (!c) {
        c = document.createElement('canvas'); c.width = W; c.height = P;
        const t = c.getContext('2d');
        t.translate(W / 2, (k + 1) * P); t.scale(s, -s);
        this.clipY = [k * SH - 120, (k + 1) * SH + 120];
        this.drawWall(t); this.drawHolds(t);
        this.clipY = null;
        map.set(k, c);
      }
      c._used = this.time;
      g.drawImage(c, 0, Math.round(base - (k + 1) * P));
    }
    // keep only what's on screen and a little around it
    if (map.size > (k1 - k0) + 4) for (const [k, c] of map) if (k < k0 - 1 || k > k1 + 1) map.delete(k);
  }
  drawWall(g) {
    g.fillStyle = '#3b3f8f'; roundRect(g, -760, -60, 1520, 110, 18); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 4; for (let x = -500; x <= 500; x += 250) { g.beginPath(); g.moveTo(x, -55); g.lineTo(x, 45); g.stroke(); }
    // the base of the tree: a big wrapped present (the start zone)
    g.fillStyle = '#d9473e'; g.fillRect(-TRUNK.w, 0, TRUNK.w * 2, TRUNK.y1);
    g.fillStyle = 'rgba(255,255,255,0.16)'; for (let x = -TRUNK.w; x < TRUNK.w; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 40, 0); g.lineTo(x + 40 + 60, TRUNK.y1); g.lineTo(x + 60, TRUNK.y1); g.closePath(); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.beginPath(); for (let y = 25; y < TRUNK.y1; y += 50) for (let x = -TRUNK.w + 25; x < TRUNK.w; x += 50) { g.moveTo(x + 3, y); g.arc(x, y, 3, 0, 7); } g.fill();
    g.fillStyle = '#f6b931'; g.fillRect(-TRUNK.w, TRUNK.y1 * 0.42, TRUNK.w * 2, 34);
    g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(-TRUNK.w, TRUNK.y1 * 0.42, TRUNK.w * 2, 34);
    g.lineWidth = 6; g.strokeRect(-TRUNK.w, 0, TRUNK.w * 2, TRUNK.y1);
    TIERS.forEach((tr, i) => {
      if (!this.inClip(tr.y0, 0, tr.y1)) return;
      g.beginPath(); g.moveTo(-tr.w0, tr.y0); g.lineTo(tr.w0, tr.y0); g.lineTo(tr.w1, tr.y1); g.lineTo(-tr.w1, tr.y1); g.closePath();
      g.fillStyle = ['#2c9a5a', '#2a9154', '#28894f', '#26804a'][i]; g.fill();
      g.save(); g.clip();
      g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 3;
      for (let x = -600; x <= 600; x += 200) { g.beginPath(); g.moveTo(x, tr.y0); g.lineTo(x, tr.y1); g.stroke(); }
      for (let y = tr.y0; y <= tr.y1; y += 200) { g.beginPath(); g.moveTo(-600, y); g.lineTo(600, y); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      for (let y = tr.y0 + 25; y < tr.y1; y += 50) { if (!this.inClip(y, 10)) continue; for (let x = -575; x < 600; x += 50) { g.moveTo(x + 3, y); g.arc(x, y, 3, 0, 7); } }
      g.fill();
      g.fillStyle = '#f7f7fb'; g.beginPath(); g.moveTo(-tr.w0 - 10, tr.y0 - 5);
      for (let k = 0; k <= 12; k++) { const x = lerp(-tr.w0, tr.w0, k / 12); g.lineTo(x, tr.y0 + 18 + (k % 2) * 16); }
      g.lineTo(tr.w0 + 10, tr.y0 - 5); g.closePath(); g.fill();
      g.restore();
      g.beginPath(); g.moveTo(-tr.w0, tr.y0); g.lineTo(tr.w0, tr.y0); g.lineTo(tr.w1, tr.y1); g.lineTo(-tr.w1, tr.y1); g.closePath();
      g.strokeStyle = INK; g.lineWidth = 7; g.stroke();
    });
    for (const v of this.volumes) {
      if (!this.inClip(v.y, v.s + 10)) continue;
      g.save(); g.translate(v.x, v.y); g.rotate(v.rot);
      g.beginPath(); g.moveTo(0, v.s); g.lineTo(v.s * 0.9, -v.s * 0.5); g.lineTo(-v.s * 0.9, -v.s * 0.5); g.closePath();
      g.fillStyle = v.col; g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
      g.beginPath(); g.moveTo(0, v.s); g.lineTo(0, -v.s * 0.1); g.lineTo(v.s * 0.9, -v.s * 0.5); g.moveTo(0, -v.s * 0.1); g.lineTo(-v.s * 0.9, -v.s * 0.5); g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 3; g.stroke();
      g.restore();
    }
  }
  inClip(y, pad = 0, y1 = y) { const c = this.clipY; return !c || (y1 + pad >= c[0] && y - pad <= c[1]); }
  drawLights(g) {
    const glowK = this.treeGlow || 0, lo = this.cam.y - this.H / 2 / this.s - 40, hi = this.cam.y + this.H / 2 / this.s + 40;
    for (const L of this.lights) {
      if (L.y < lo || L.y > hi) continue;
      const on = this.fx.lights ? Math.max(0.35, glowK > L.d ? 1 : 0) : (glowK > L.d ? 1 : 0.12);
      const tw = 0.75 + 0.25 * Math.sin(this.time * 4 + L.x * 0.05 + L.y * 0.03);
      if (on > 0.3) { g.fillStyle = L.c; g.globalAlpha = 0.25 * on * tw; g.beginPath(); g.arc(L.x, L.y, 22, 0, 7); g.fill(); g.globalAlpha = 1; }
      g.fillStyle = on > 0.3 ? L.c : '#6b6b6b'; g.beginPath(); g.arc(L.x, L.y, 8, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke();
    }
  }
  drawHolds(g) {
    g.globalAlpha = this.route ? 0.55 : 0.9;
    for (const h of this.deco) if (this.inClip(h.y, 40)) drawHold(g, h);
    g.globalAlpha = 1;
    for (const h of this.routeHolds) {
      if (h.top || !this.inClip(h.y, 80)) continue;
      const mine = !this.route || h.route === this.route;
      g.globalAlpha = mine ? 1 : 0.6;
      drawHold(g, h);
      // route tape next to the hold (start holds get a START tag)
      g.save(); g.translate(h.x - h.size - 8, h.y - h.size * 0.6); g.rotate(-0.4); g.fillStyle = h.col; g.fillRect(-10, -4, 20, 8); g.restore();
      if (h.start) { g.save(); g.translate(h.x, h.y - 46); g.scale(1, -1); g.fillStyle = h.col; roundRect(g, -30, -11, 60, 22, 5); g.fill(); g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke(); g.fillStyle = '#fff'; g.font = `800 14px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('START', 0, 1); g.restore(); }
      g.globalAlpha = 1;
    }
  }
  drawHoldsLive(g) {
    this.drawStar(g, this.star);
    const dragging = this.drag && this.drag.moved && this.drag.limb;
    if (!dragging) return;
    g.strokeStyle = `rgba(255,255,255,${0.55 + 0.35 * Math.sin(this.time * 6)})`; g.lineWidth = 5; g.beginPath();
    for (const h of this.routeHolds) {
      if (h.top) continue;
      const ok = this.standing ? h.start && this.drag.limb[1] === 'H' : allowed(this.drag.limb, h, this.route);
      if (ok) { g.moveTo(h.x + h.size + 14, h.y); g.arc(h.x, h.y, h.size + 14, 0, 7); }
    }
    g.stroke();
  }
  drawStar(g, h) {
    const glow = (this.treeGlow || 0), pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    if (glow > 0.9 || this.L.LH.hold?.top || this.L.RH.hold?.top) { g.fillStyle = `rgba(255,214,90,${0.18 + 0.15 * pulse + 0.25 * glow})`; g.beginPath(); g.arc(h.x, h.y, 120 + 20 * pulse, 0, 7); g.fill(); }
    g.save(); g.translate(h.x, h.y); g.rotate(Math.sin(this.time * 1.5) * 0.05);
    starPath(g, 0, 0, 70, 30, 5); g.fillStyle = glow > 0.95 ? '#ffd65a' : '#f2c14e'; g.fill(); g.strokeStyle = INK; g.lineWidth = 7; g.stroke();
    starPath(g, 0, 4, 40, 17, 5); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill();
    g.restore();
  }
  drawNotes(g) {
    for (const n of this.notes || []) {
      const sway = Math.sin(this.time * 1.6 + n.y) * 0.08;
      g.save(); g.translate(n.x, n.y + 40); g.rotate(sway);
      g.strokeStyle = '#f4f1ea'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -40); g.stroke();
      if (n.open) { g.fillStyle = 'rgba(255,230,150,0.45)'; g.beginPath(); g.arc(0, -72, 50 + 4 * Math.sin(this.time * 4), 0, 7); g.fill(); }
      g.fillStyle = '#c9c3b6'; g.strokeStyle = INK; g.lineWidth = 4; roundRect(g, -10, -42, 20, 14, 4); g.fill(); g.stroke();
      g.fillStyle = n.col; g.beginPath(); g.arc(0, -72, 32, 0, 7); g.fill(); g.lineWidth = 5; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 5; g.beginPath(); g.moveTo(-28, -66); g.quadraticCurveTo(0, -82, 28, -66); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(-11, -58, 8, 5, -0.6, 0, 7); g.fill();
      g.save(); g.scale(1, -1); g.fillStyle = n.open ? '#fff' : 'rgba(255,255,255,0.85)'; g.font = `800 22px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n.open ? '♥' : '?', 0, 72); g.restore();
      g.restore();
    }
  }
  // ---- the climber ----
  drawClimber(g, shadow) {
    const col = this.colors || { top: '#e8433a', hat: '#2c9a5a', skin: '#f7d4bc' };
    const face = this.facing > 0, b = this.body, t = this.time;
    const sh = b.sh, hip = b.hip;
    if (shadow) { g.save(); g.translate(10, -14); g.globalAlpha = 0.16; }
    const K = shadow ? '#000' : null, C = c => K || c;
    const shL = { x: sh.x - 24, y: sh.y - 6 }, shR = { x: sh.x + 24, y: sh.y - 6 };
    const hpL = { x: hip.x - 15, y: hip.y }, hpR = { x: hip.x + 15, y: hip.y };
    let hL = this.D.LH, hR = this.D.RH;
    if (face) { const w = this.wave > 0 ? Math.sin(t * 14) * 28 : 0; hL = { x: sh.x - 62, y: sh.y - 66 }; hR = { x: sh.x + 74 + w * 0.3, y: sh.y + 84 + w }; }
    const reach = (h, f, max) => { const d = dist(h, f); return d <= max ? f : { x: h.x + (f.x - h.x) * max / d, y: h.y + (f.y - h.y) * max / d }; };
    const fL = reach(hpL, this.D.LF, BODY.leg * 1.05), fR = reach(hpR, this.D.RF, BODY.leg * 1.05);
    const pants = '#3a3a5c', pantsHi = '#4d4d78', shoe = '#ff8a3d', rand = '#2b2733';
    const seg = (a, j, e, c1, c2, w1, w2) => {
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = C(INK); g.lineWidth = w1 + 7; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(j.x, j.y); g.stroke();
      g.lineWidth = w2 + 7; g.beginPath(); g.moveTo(j.x, j.y); g.lineTo(e.x, e.y); g.stroke();
      g.strokeStyle = C(c1); g.lineWidth = w1; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(j.x, j.y); g.stroke();
      g.strokeStyle = C(c2); g.lineWidth = w2; g.beginPath(); g.moveTo(j.x, j.y); g.lineTo(e.x, e.y); g.stroke();
    };
    // legs: rolled-up pants and climbing shoes
    for (const [hp, f, dir] of [[hpL, fL, -1], [hpR, fR, 1]]) {
      const j = ik(hp, f, 92, 92, dir);
      seg(hp, j, f, pants, pants, 26, 22);
      if (!shadow) { g.strokeStyle = pantsHi; g.lineWidth = 5; g.beginPath(); g.moveTo(lerp(hp.x, j.x, 0.2) + dir * 6, lerp(hp.y, j.y, 0.2)); g.lineTo(lerp(hp.x, j.x, 0.8) + dir * 6, lerp(hp.y, j.y, 0.8)); g.stroke(); }
      // cuff
      const cx = lerp(j.x, f.x, 0.8), cy = lerp(j.y, f.y, 0.8);
      g.fillStyle = C('#5a5a86'); g.strokeStyle = C(INK); g.lineWidth = 3.5; g.beginPath(); g.ellipse(cx, cy, 15, 8, Math.atan2(f.y - j.y, f.x - j.x) + Math.PI / 2, 0, 7); g.fill(); g.stroke();
      // shoe: pointy toe towards the wall side
      g.save(); g.translate(f.x, f.y); g.scale(dir, 1);
      g.fillStyle = C(shoe); g.strokeStyle = C(INK); g.lineWidth = 4;
      g.beginPath(); g.moveTo(-14, 10); g.quadraticCurveTo(-18, -8, -4, -12); g.lineTo(18, -10); g.quadraticCurveTo(28, -8, 24, 0); g.quadraticCurveTo(10, 12, -14, 10); g.fill(); g.stroke();
      g.fillStyle = C(rand); g.beginPath(); g.moveTo(-6, -12); g.lineTo(18, -10); g.quadraticCurveTo(28, -8, 24, -2); g.lineTo(-4, -5); g.closePath(); g.fill();
      g.fillStyle = C('#fff'); g.fillRect(-8, -1, 14, 6);
      g.restore();
    }
    // torso: tapered tee with a little tree on the back, belt and chalk bag
    g.save(); const ang = Math.atan2(sh.y - hip.y, sh.x - hip.x) - Math.PI / 2;
    g.translate((sh.x + hip.x) / 2, (sh.y + hip.y) / 2); g.rotate(ang);
    const Lt = Math.max(60, Math.hypot(sh.x - hip.x, sh.y - hip.y));
    g.fillStyle = C(col.top); g.strokeStyle = C(INK); g.lineWidth = 6;
    g.beginPath(); g.moveTo(-28, -Lt / 2 - 10); g.quadraticCurveTo(-36, Lt / 2, -38, Lt / 2 + 14); g.quadraticCurveTo(0, Lt / 2 + 26, 38, Lt / 2 + 14); g.quadraticCurveTo(36, Lt / 2, 28, -Lt / 2 - 10); g.quadraticCurveTo(0, -Lt / 2 - 18, -28, -Lt / 2 - 10); g.closePath(); g.fill(); g.stroke();
    if (!shadow) {
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.moveTo(18, -Lt / 2); g.quadraticCurveTo(30, 0, 30, Lt / 2 + 14); g.lineTo(38, Lt / 2 + 14); g.quadraticCurveTo(36, 0, 28, -Lt / 2 - 10); g.fill();
      if (!face) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.moveTo(0, 22); g.lineTo(11, 4); g.lineTo(5, 4); g.lineTo(13, -8); g.lineTo(-13, -8); g.lineTo(-5, 4); g.lineTo(-11, 4); g.closePath(); g.fill(); g.fillRect(-2.5, -14, 5, 6); }
    }
    g.fillStyle = C('#2b2733'); g.fillRect(-36, -Lt / 2 - 8, 72, 10);
    g.fillStyle = C('#ffd25e'); g.strokeStyle = C(INK); g.lineWidth = 4; roundRect(g, face ? 14 : -20, -Lt / 2 - 30, 34, 32, 10); g.fill(); g.stroke();
    if (!shadow) { g.fillStyle = '#fff'; roundRect(g, face ? 15 : -19, -Lt / 2 - 2, 32, 7, 3); g.fill(); }
    g.restore();
    // arms: short sleeves, then skin, mitten hands with a thumb
    for (const [s0, h, dir] of [[shL, hL, 1], [shR, hR, -1]]) {
      const e = reach(s0, h, BODY.arm * 1.12), j = ik(s0, e, 80, 80, dir);
      seg(s0, j, e, col.skin, col.skin, 19, 17);
      // sleeve
      g.lineCap = 'round'; g.strokeStyle = C(INK); g.lineWidth = 31; g.beginPath(); g.moveTo(s0.x, s0.y); g.lineTo(lerp(s0.x, j.x, 0.45), lerp(s0.y, j.y, 0.45)); g.stroke();
      g.strokeStyle = C(col.top); g.lineWidth = 24; g.beginPath(); g.moveTo(s0.x, s0.y); g.lineTo(lerp(s0.x, j.x, 0.45), lerp(s0.y, j.y, 0.45)); g.stroke();
      const a = Math.atan2(e.y - j.y, e.x - j.x);
      g.save(); g.translate(e.x, e.y); g.rotate(a - Math.PI / 2);
      g.fillStyle = C(col.skin); g.strokeStyle = C(INK); g.lineWidth = 4;
      g.beginPath(); g.ellipse(0, 6, 13, 15, 0, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(dir * 12, -2, 5, 8, dir * 0.6, 0, 7); g.fill(); g.stroke();
      if (this.chalkHands && !shadow) { g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(0, 9, 8, 9, 0, 0, 7); g.fill(); }
      g.restore();
    }
    // head: hair, ears, cuffed beanie with a pompom; looks toward the next move
    const look = this.lookX || 0;
    const hx = sh.x + (sh.x - hip.x) * 0.2 + look * 4, hy = sh.y + 48;
    g.fillStyle = C(col.skin); g.strokeStyle = C(INK); g.lineWidth = 4;
    g.beginPath(); g.ellipse(hx - 31, hy + 2, 7, 9, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.ellipse(hx + 31, hy + 2, 7, 9, 0, 0, 7); g.fill(); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.arc(hx, hy, 31, 0, 7); g.fill(); g.stroke();
    if (face && !shadow) {
      g.fillStyle = '#5a3a2a'; g.beginPath(); g.arc(hx, hy + 6, 29, 0.15, Math.PI - 0.15); g.fill();
      g.fillStyle = INK; g.beginPath(); g.ellipse(hx - 11, hy - 3, 3.8, 5, 0, 0, 7); g.ellipse(hx + 11, hy - 3, 3.8, 5, 0, 0, 7); g.fill();
      g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(hx, hy - 9, 10, Math.PI + 0.35, -0.35); g.stroke();
      g.fillStyle = 'rgba(242,106,140,0.6)'; g.beginPath(); g.arc(hx - 20, hy - 11, 6, 0, 7); g.arc(hx + 20, hy - 11, 6, 0, 7); g.fill();
    } else if (!shadow) {
      g.fillStyle = '#5a3a2a'; g.beginPath(); g.arc(hx, hy + 2, 28, Math.PI * 1.08, Math.PI * 1.92, true); g.lineTo(hx + 26, hy + 10); g.lineTo(hx - 26, hy + 10); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx - 10, hy - 18); g.quadraticCurveTo(hx - 4, hy - 4, hx - 8, hy + 8); g.moveTo(hx + 8, hy - 20); g.quadraticCurveTo(hx + 12, hy - 6, hx + 6, hy + 8); g.stroke();
    }
    g.fillStyle = C(col.hat); g.strokeStyle = C(INK); g.lineWidth = 6;
    g.beginPath(); g.moveTo(hx - 33, hy + 12); g.quadraticCurveTo(hx - 30, hy + 54, hx + 2, hy + 56); g.quadraticCurveTo(hx + 32, hy + 52, hx + 33, hy + 12); g.closePath(); g.fill(); g.stroke();
    if (!shadow) { g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 3; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(hx + i * 11, hy + 28); g.lineTo(hx + i * 9, hy + 50); g.stroke(); } }
    g.fillStyle = C('#fff'); g.strokeStyle = C(INK); g.lineWidth = 5; roundRect(g, hx - 36, hy + 6, 72, 20, 9); g.fill(); g.stroke();
    if (!shadow) { g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 2.5; for (let i = -30; i <= 30; i += 8) { g.beginPath(); g.moveTo(hx + i, hy + 9); g.lineTo(hx + i, hy + 23); g.stroke(); } }
    g.fillStyle = C('#fff'); g.lineWidth = 5; g.beginPath(); g.arc(hx + 4 + Math.sin(t * 3) * 3, hy + 62, 13, 0, 7); g.fill(); g.stroke();
    if (shadow) g.restore();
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
      const age = this.time - t.t0;
      const k = age < 3.4 ? back(clamp01(age / 0.35), 1.4) * (age > 3.1 ? 1 - (age - 3.1) / 0.3 : 1) : 0;
      if (k <= 0.01) continue;
      const n = t.n, hx = this.sx(n.x), hy = this.sy(n.y + 30);
      const side = -n.side, fs = 24 * s;
      g.save(); g.translate(clamp(hx + side * 200 * s, 175 * s, this.W - 175 * s), hy); g.rotate(side * 0.03); g.scale(k, k);
      g.font = `600 ${fs}px ${FONT}`;
      const lines = wrap(g, n.text, 290 * s), h = lines.length * fs * 1.25 + 40 * s;
      g.fillStyle = '#fffdf6'; g.strokeStyle = INK; g.lineWidth = 4 * s; roundRect(g, -165 * s, -h / 2, 330 * s, h, 14 * s); g.fill(); g.stroke();
      g.fillStyle = n.col; g.save(); g.rotate(-0.08); g.fillRect(-40 * s, -h / 2 - 12 * s, 80 * s, 22 * s); g.restore();
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, 0, (i - (lines.length - 1) / 2) * fs * 1.25 + 4 * s));
      g.restore();
    }
  }
  drawRouteTags(g) {
    // the three route cards on the trunk / crash pad
    const s = this.s, y = this.sy(-6);
    if (y > this.H + 200 * s) return;
    ROUTES.forEach((R, i) => {
      const st = this.startHolds(R.id), x = this.sx((st[0].x + st[1].x) / 2), w = 190 * s, h = 92 * s;
      const chosen = this.route === R.id, dim = this.route && !chosen;
      g.save(); g.translate(x, y + (i % 2 ? 6 : -4) * s); g.rotate((i - 1) * 0.04); g.globalAlpha = dim ? 0.5 : 1;
      g.fillStyle = '#fffdf6'; g.strokeStyle = INK; g.lineWidth = 3.5 * s; roundRect(g, -w / 2, -h / 2, w, h, 10 * s); g.fill(); g.stroke();
      g.fillStyle = R.col; roundRect(g, -w / 2, -h / 2, w, 24 * s, 10 * s); g.fill(); g.fillRect(-w / 2, -h / 2 + 12 * s, w, 12 * s);
      g.fillStyle = '#fff'; g.font = `800 ${14 * s}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(chosen ? 'YOUR ROUTE' : 'ROUTE', -w / 2 + 10 * s, -h / 2 + 12 * s);
      g.textAlign = 'right'; g.fillText(R.grade, w / 2 - 10 * s, -h / 2 + 12 * s);
      g.fillStyle = INK; g.font = `${21 * s}px ${MARKER}`; fitLine(g, this.routeName(R.id), -w / 2 + 10 * s, 6 * s, w - 20 * s);
      g.font = `${13 * s}px ${FONT}`; g.fillStyle = '#5b5866'; fitLine(g, `Set by ${this.card?.from || 'a friend'}`, -w / 2 + 10 * s, 30 * s, w - 20 * s);
      g.restore();
    });
  }
  drawSay(g) {
    const q = this.say; if (!q) return;
    const age = this.time - q.t0; if (age > q.dur + 0.3) { this.say = null; return; }
    const k = age < 0.25 ? back(age / 0.25, 1.6) : age > q.dur ? 1 - (age - q.dur) / 0.3 : 1;
    const s = this.s, b = this.body;
    const x = clamp(this.sx(b.sh.x), 160 * s, this.W - 160 * s), y = this.sy(b.sh.y + 150);
    g.save(); g.translate(x, y); g.scale(k, k); g.rotate(-0.03);
    g.font = `${26 * s}px ${MARKER}`; const w = g.measureText(q.text).width + 40 * s, h = 50 * s;
    g.fillStyle = '#ffd25e'; g.strokeStyle = INK; g.lineWidth = 4 * s; roundRect(g, -w / 2, -h / 2, w, h, 16 * s); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-10 * s, h / 2 - 2 * s); g.lineTo(0, h / 2 + 16 * s); g.lineTo(12 * s, h / 2 - 2 * s); g.fill(); g.stroke();
    g.fillRect(-12 * s, h / 2 - 8 * s, 26 * s, 8 * s);
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(q.text, 0, 2 * s);
    g.restore();
  }
  drawHint(g) {
    if (this.auto || this.busy || this.drag || this.stage === 'play') return;
    const s = this.s;
    if (this.stage === 'bag') { const a = (this.time * 1.4) % 1; drawPointer(g, this.W / 2 + 18 * s, this.H * 0.5 + 22 * s + Math.sin(a * Math.PI) * 14 * s, Math.min(this.W / 720, this.H / 980)); return; }
    const wait = this.standing ? 1.2 : 4.5;
    if (this.idle < wait) return;
    const sg = this.suggestion(); if (!sg) return;
    this.lookX = Math.sign(sg.hold.x - this.body.sh.x);
    const a = this.D[sg.limb], b = sg.hold, ph = ((this.idle - wait) % 2.2) / 2.2;
    const k = eio(clamp01((ph - 0.15) / 0.6));
    const p = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
    // ghost limb line + target ring
    g.save(); g.setLineDash([10 * s, 8 * s]); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 4 * s;
    g.beginPath(); g.moveTo(this.sx(a.x), this.sy(a.y)); g.lineTo(this.sx(b.x), this.sy(b.y)); g.stroke(); g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 5 * s; g.beginPath(); g.arc(this.sx(b.x), this.sy(b.y), (b.size + 16) * s, 0, 7); g.stroke();
    drawPointer(g, this.sx(p.x) + 14 * s, this.sy(p.y) + 18 * s, s, ph > 0.12 && ph < 0.8 ? 1 : 0);
    const label = this.standing ? 'Drag a hand onto a START hold' : this.highest < 700 ? `Drag a hand to a ${COL_NAME[this.route]} hold — or just tap it` : '';
    if (label) {
      g.font = `600 ${21 * s}px ${FONT}`; const w = g.measureText(label).width + 30 * s, x = clamp(this.sx(b.x), w / 2 + 8 * s, this.W - w / 2 - 8 * s), y = this.sy(b.y) - 80 * s;
      g.fillStyle = 'rgba(35,32,43,0.88)'; roundRect(g, x - w / 2, y - 20 * s, w, 40 * s, 20 * s); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x, y + 1);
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
    const w = Math.min(W * 0.9, 640 * s), card = this.card;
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
    const R = ROUTES.find(r => r.id === this.route) || ROUTES[0];
    g.textAlign = 'left'; g.font = `700 ${15 * s}px ${FONT}`; g.fillStyle = R.col; fitLine(g, `${this.routeName(R.id)} · ${R.grade} · SENT ✓`, x + 26 * s, y + h - 30 * s, w * 0.55);
    g.restore();
  }
  drawGhost(g) {
    const gh = this.ghost; if (!gh || !gh.on || !this.auto) return;
    drawPointer(g, gh.x * this.W, gh.y * this.H, Math.min(this.W / 720, this.H / 980) * 1.1, gh.press);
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
// shrink the font (once, proportionally) so the text fits in maxW
function fitLine(g, text, x, y, maxW, align = 'left') {
  g.textAlign = align;
  const w = g.measureText(text).width;
  if (w > maxW) { const m = /(\d+(?:\.\d+)?)px/.exec(g.font); if (m) g.font = g.font.replace(m[0], Math.max(9, +m[1] * maxW / w * 0.98).toFixed(1) + 'px'); }
  g.fillText(text, x, y);
}
function drawHold(g, h) {
  g.save(); g.translate(h.x, h.y); g.rotate(h.rot || 0); const s = h.size || 24;
  g.fillStyle = h.col; g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath();
  if (h.kind === 'jug') { g.moveTo(-s, -s * 0.4); g.quadraticCurveTo(-s, s * 0.9, 0, s * 0.8); g.quadraticCurveTo(s, s * 0.9, s, -s * 0.4); g.quadraticCurveTo(0, -s * 0.9, -s, -s * 0.4); }
  else if (h.kind === 'crimp') { g.ellipse(0, 0, s, s * 0.38, 0, 0, 7); }
  else if (h.kind === 'sloper') { g.arc(0, 0, s * 0.9, 0, 7); }
  else if (h.kind === 'pinch') { g.moveTo(-s * 0.4, -s); g.quadraticCurveTo(s * 0.7, -s * 0.2, -s * 0.4, s); g.quadraticCurveTo(-s * 0.9, 0, -s * 0.4, -s); }
  else if (h.kind === 'foot') { g.ellipse(0, 0, s * 0.9, s * 0.55, 0, 0, 7); }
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
