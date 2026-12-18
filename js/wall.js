// The wall, its routes and the climber's body — pure geometry, no drawing.
// World units, y up. The wall is a Christmas tree; three colour-coded routes all finish on the star.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

export const TIERS = [ // y0..y1, half-widths at bottom/top
  { y0: 230, y1: 900, w0: 540, w1: 330 },
  { y0: 760, y1: 1420, w0: 450, w1: 250 },
  { y0: 1280, y1: 1900, w0: 360, w1: 180 },
  { y0: 1760, y1: 2320, w0: 270, w1: 60 },
];
export const TRUNK = { w: 560, y1: 240 };
export const STAR = { x: 0, y: 2390 };
export const GROUND = 52;
export function halfWidth(y) {
  let w = y < TRUNK.y1 && y > 0 ? TRUNK.w : 0;
  for (const t of TIERS) if (y >= t.y0 && y <= t.y1) w = Math.max(w, lerp(t.w0, t.w1, (y - t.y0) / (t.y1 - t.y0)));
  return w;
}

// body proportions
export const BODY = { arm: 158, leg: 182, torso: 88, shW: 24, hipW: 16, shUp: 48, hipUp: 100 };

// the three routes: easy → hard
export const ROUTES = [
  { id: 'pink', col: '#ff5fa2', grade: 'V1', lane: -1, dy: 150, amp: 46, kinds: ['jug', 'jug', 'pocket'] },
  { id: 'yellow', col: '#f6b931', grade: 'V3', lane: 0, dy: 176, amp: 58, kinds: ['jug', 'crimp', 'pinch'] },
  { id: 'teal', col: '#18a89b', grade: 'V5', lane: 1, dy: 200, amp: 70, kinds: ['crimp', 'sloper', 'pinch'] },
];

export function buildWall() {
  const r = rng(11);
  const holds = [];
  const laneX = (lane, y) => lane * Math.max(0, halfWidth(y) - 60) * 0.6;
  const free = (x, y, d = 46) => holds.every(h => Math.hypot(h.x - x, h.y - y) >= d);
  for (const R of ROUTES) {
    const lx = laneX(R.lane, 330);
    holds.push({ x: lx - 36, y: 330, route: R.id, col: R.col, kind: 'jug', size: 28, rot: -0.4, start: true });
    holds.push({ x: lx + 36, y: 330, route: R.id, col: R.col, kind: 'jug', size: 28, rot: 0.4, start: true });
    for (const s of [-1, 1]) holds.push({ x: lx + s * 52, y: 175, route: R.id, col: R.col, kind: 'foot', size: 16, rot: r() * 6 });
    let side = R.lane === 1 ? -1 : 1;
    for (let y = 330 + R.dy; y < STAR.y - 230; y += R.dy) {
      let x = laneX(R.lane, y) + side * R.amp * (0.75 + r() * 0.4);
      x = clamp(x, -halfWidth(y) + 40, halfWidth(y) - 40);
      for (let tries = 0; tries < 8 && !free(x, y); tries++) x += (x > laneX(R.lane, y) ? -1 : 1) * 14;
      holds.push({ x, y, route: R.id, col: R.col, kind: R.kinds[Math.floor(r() * R.kinds.length)], size: 24 + r() * 8, rot: (r() - 0.5) * 1.4 });
      // a small foot chip lower down on the other side
      const fx = clamp(laneX(R.lane, y) - side * R.amp * 0.7, -halfWidth(y) + 40, halfWidth(y) - 40), fy = y - R.dy * 0.5;
      if (free(fx, fy, 40)) holds.push({ x: fx, y: fy, route: R.id, col: R.col, kind: 'foot', size: 14, rot: r() * 6 });
      side = -side;
    }
  }
  // a last hold for each route just under the star
  for (const R of ROUTES) holds.push({ x: R.lane * 52, y: STAR.y - 150, route: R.id, col: R.col, kind: 'jug', size: 24, rot: R.lane * 0.5 });
  for (const R of ROUTES) holds.push({ x: R.lane * 70 - 20 * R.lane, y: STAR.y - 290, route: R.id, col: R.col, kind: 'foot', size: 14, rot: 0 });
  const star = { x: STAR.x, y: STAR.y, route: '*', kind: 'star', size: 58, top: true };
  holds.push(star);
  // off-route holds in other colours, just for looks
  const deco = [];
  const OTHER = ['#7a4fd6', '#ff8a3d', '#3b7ae0', '#9bd14a', '#e8433a'];
  for (let y = 140; y < 2260; y += 88) for (let x = -560; x <= 560; x += 92) {
    const px = x + (r() - 0.5) * 60, py = y + (r() - 0.5) * 50;
    if (Math.abs(px) > halfWidth(py) - 32) continue;
    if (!free(px, py, 58) || deco.some(h => Math.hypot(h.x - px, h.y - py) < 58)) continue;
    deco.push({ x: px, y: py, kind: ['jug', 'crimp', 'sloper', 'pinch', 'pocket'][Math.floor(r() * 5)], col: OTHER[Math.floor(r() * OTHER.length)], size: 14 + r() * 12, rot: r() * 6.28, deco: true });
  }
  return { holds, deco, star };
}

// where the body sits for four limb points; ok=false if any limb is out of reach
export function solveBody(L) {
  const hands = [L.LH, L.RH], feet = [L.LF, L.RF];
  const shC = { x: (hands[0].x + hands[1].x) / 2, y: Math.max((hands[0].y + hands[1].y) / 2 - BODY.shUp, Math.max(hands[0].y, hands[1].y) - BODY.arm * 0.8) };
  const hipC = { x: (feet[0].x + feet[1].x) / 2, y: Math.min((feet[0].y + feet[1].y) / 2 + BODY.hipUp, Math.min(feet[0].y, feet[1].y) + BODY.leg * 0.8) };
  let dx = shC.x - hipC.x, dy = shC.y - hipC.y, d = Math.hypot(dx, dy);
  if (d < 1 || dy < 20) { dx = 0; dy = 1; d = 1; }
  const ux = dx / d, uy = dy / d;
  const mid = { x: (shC.x * 1.15 + hipC.x * 0.85) / 2, y: (shC.y + hipC.y) / 2 };
  const sh = { x: mid.x + ux * BODY.torso / 2, y: mid.y + uy * BODY.torso / 2 };
  const hip = { x: mid.x - ux * BODY.torso / 2, y: mid.y - uy * BODY.torso / 2 };
  const shL = { x: sh.x - BODY.shW, y: sh.y }, shR = { x: sh.x + BODY.shW, y: sh.y };
  const hpL = { x: hip.x - BODY.hipW, y: hip.y }, hpR = { x: hip.x + BODY.hipW, y: hip.y };
  const over = Math.max(dist(shL, L.LH) / BODY.arm, dist(shR, L.RH) / BODY.arm, dist(hpL, L.LF) / BODY.leg, dist(hpR, L.RF) / BODY.leg);
  // feet can't be way above the hips, hands not way below the shoulders
  const bad = L.LF.y > hip.y + 70 || L.RF.y > hip.y + 70 || L.LH.y < hip.y - 20 || L.RH.y < hip.y - 20 || Math.abs(L.LH.x - L.RH.x) > 300;
  return { sh, hip, over, ok: over <= 1 && !bad };
}

// can this limb go to this hold on this route?
export function allowed(limb, hold, route) {
  if (hold.ground) return limb === 'LF' || limb === 'RF';
  if (hold.top) return limb === 'LH' || limb === 'RH';
  if (!route) return hold.start && (limb === 'LH' || limb === 'RH');
  return hold.route === route;
}
export function tryMove(L, limb, hold, route) {
  if (!allowed(limb, hold, route)) return { ok: false, why: 'colour' };
  const off = hold.top ? (limb === 'LH' ? -18 : 18) : 0;
  const N = { ...L, [limb]: { x: hold.x + off, y: hold.y, hold } };
  if (!hold.top && !hold.ground) for (const k of ['LH', 'RH', 'LF', 'RF']) if (k !== limb && N[k].hold === hold && (k[1] === limb[1])) return { ok: false, why: 'busy' };
  const b = solveBody(N);
  return b.ok ? { ok: true, L: N, body: b } : { ok: false, why: 'far', over: b.over };
}
// a good next move (for hints and for the video): raise the lowest limb, as high as it can reach
export function bestMove(L, holds, route) {
  let best = null;
  const order = ['LF', 'RF', 'LH', 'RH'].sort((a, b) => L[a].y - L[b].y);
  const lowFoot = Math.min(L.LF.y, L.RF.y), lowHand = Math.min(L.LH.y, L.RH.y);
  for (const limb of order) {
    const isHand = limb[1] === 'H';
    for (const h of holds) {
      if (h.deco) continue;
      if (!allowed(limb, h, route)) continue;
      const gain = h.y - L[limb].y;
      if (gain < 25) continue;
      const m = tryMove(L, limb, h, route); if (!m.ok) continue;
      // prefer: feet when hands are far above them; hands otherwise; bigger gains; the star when reachable
      const span = lowHand - lowFoot;
      let score = gain + (h.top ? 1000 : 0) + (isHand ? (span < 300 ? 120 : -80) : (span > 300 ? 120 : -40)) - m.body.over * 60;
      if (L[limb] === L.LH || L[limb] === L.RH) score -= 0;
      if (!best || score > best.score) best = { limb, hold: h, score };
    }
  }
  return best;
}
export function startPose() {
  return {
    LH: { x: -58, y: 205, free: true }, RH: { x: 58, y: 205, free: true },
    LF: { x: -26, y: GROUND, hold: { ground: true, x: -26, y: GROUND } }, RF: { x: 26, y: GROUND, hold: { ground: true, x: 26, y: GROUND } },
  };
}

// A full sequence of moves ("beta") for a route, found by a small depth-first search.
// Used for the video and as the hint when the climber is on that path.
export function solveRoute(holds, route, L0) {
  const key = L => ['LH', 'RH', 'LF', 'RF'].map(k => L[k].hold ? (L[k].hold.ground ? 'g' + Math.round(L[k].x / 40) : holds.indexOf(L[k].hold)) : 'f').join(',');
  const seen = new Set(); let nodes = 0;
  const cands = L => {
    const out = [];
    for (const limb of ['LH', 'RH', 'LF', 'RF']) for (const h of holds) {
      if (h.deco || !allowed(limb, h, route)) continue;
      const gain = h.y - L[limb].y; if (gain < -40 || L[limb].hold === h) continue;
      const m = tryMove(L, limb, h, route); if (!m.ok) continue;
      const lowFoot = Math.min(L.LF.y, L.RF.y), lowHand = Math.min(L.LH.y, L.RH.y), isHand = limb[1] === 'H';
      out.push({ limb, hold: h, L: m.L, score: gain + (h.top ? 2000 : 0) + (isHand ? (lowHand - lowFoot < 300 ? 100 : -60) : (lowHand - lowFoot > 280 ? 100 : -30)) });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 6);
  };
  const path = [];
  const dfs = (L, depth) => {
    if (L.LH.hold?.top && L.RH.hold?.top) return true;
    if (depth > 90 || ++nodes > 25000) return false;
    const k = key(L); if (seen.has(k)) return false; seen.add(k);
    for (const c of cands(L)) { path.push({ limb: c.limb, hold: c.hold }); if (dfs(c.L, depth + 1)) return true; path.pop(); }
    return false;
  };
  return dfs(L0, 0) ? path.slice() : null;
}
export function startOn(holds, route) {
  const st = holds.filter(h => h.start && h.route === route);
  const gx = (st[0].x + st[1].x) / 2;
  return { LH: { x: st[0].x, y: st[0].y, hold: st[0] }, RH: { x: st[1].x, y: st[1].y, hold: st[1] }, LF: { x: gx - 26, y: GROUND, hold: { ground: true, x: gx - 26, y: GROUND } }, RF: { x: gx + 26, y: GROUND, hold: { ground: true, x: gx + 26, y: GROUND } } };
}

// Move a hand and let the feet follow to the best footholds they can reach (the friend only has to think about hands;
// they can still drag the feet themselves).
export function footOptions(holds, route, L, hipX) {
  const lowHand = Math.min(L.LH.y, L.RH.y);
  const opts = holds.filter(h => !h.deco && !h.top && h.route === route && h.y < lowHand - 40 && h.y > lowHand - 520);
  const gx = clamp(hipX, -TRUNK.w, TRUNK.w);
  opts.push({ ground: true, x: gx - 26, y: GROUND }, { ground: true, x: gx + 26, y: GROUND });
  return opts;
}
export function moveHand(holds, L, limb, hold, route) {
  if (!allowed(limb, hold, route)) return { ok: false, why: 'colour' };
  const off = hold.top ? (limb === 'LH' ? -18 : 18) : 0;
  const H = { ...L, [limb]: { x: hold.x + off, y: hold.y, hold } };
  const other = limb === 'LH' ? 'RH' : 'LH';
  if (!hold.top && H[other].hold === hold) return { ok: false, why: 'busy' };
  if (Math.abs(H.LH.x - H.RH.x) > 300 || Math.abs(H.LH.y - H.RH.y) > 330) return { ok: false, why: 'far' };
  const r0 = route || holds.find(h => h === hold)?.route;
  const hipX = (H.LH.x + H.RH.x) / 2;
  const F = footOptions(holds, r0, H, hipX);
  let best = null;
  for (const a of F) for (const b of F) {
    if (a === b && !a.ground) continue;
    if (a.x > b.x + 40) continue; // left foot stays left-ish
    const N = { ...H, LF: { x: a.x, y: a.y, hold: a }, RF: { x: b.x, y: b.y, hold: b } };
    const s = solveBody(N); if (!s.ok) continue;
    const score = a.y + b.y - s.over * 120 - Math.abs(a.x - b.x - -70) * 0.3;
    if (!best || score > best.score) best = { score, L: N, body: s };
  }
  return best ? { ok: true, L: best.L, body: best.body } : { ok: false, why: 'far' };
}
export function bestHand(holds, L, route) {
  let best = null;
  for (const limb of ['LH', 'RH']) for (const h of holds) {
    if (h.deco || h.ground || !allowed(limb, h, route)) continue;
    const gain = h.y - L[limb].y; if (gain < 30) continue;
    if (!h.top && (L.LH.hold === h || L.RH.hold === h)) continue;
    const m = moveHand(holds, L, limb, h, route); if (!m.ok) continue;
    const lower = L[limb].y <= Math.min(L.LH.y, L.RH.y) ? 60 : 0;
    const score = gain + lower + (h.top ? 3000 : 0) + (m.L.LF.y + m.L.RF.y) * 0.05;
    if (!best || score > best.score) best = { limb, hold: h, score, L: m.L };
  }
  return best;
}
export function solveHands(holds, route, L0) {
  const key = L => ['LH', 'RH'].map(k => holds.indexOf(L[k].hold)).join(',');
  const seen = new Set(), path = [];
  const dfs = (L, d) => {
    if (L.LH.hold?.top && L.RH.hold?.top) return true;
    if (d > 40) return false;
    const k = key(L); if (seen.has(k)) return false; seen.add(k);
    const c = [];
    for (const limb of ['LH', 'RH']) for (const h of holds) {
      if (h.deco || !allowed(limb, h, route) || h.y - L[limb].y < 20) continue;
      if (!h.top && (L.LH.hold === h || L.RH.hold === h)) continue;
      const m = moveHand(holds, L, limb, h, route); if (m.ok) c.push({ limb, hold: h, L: m.L, s: h.y - L[limb].y + (h.top ? 3000 : 0) + (L[limb].y <= Math.min(L.LH.y, L.RH.y) ? 60 : 0) });
    }
    c.sort((a, b) => b.s - a.s);
    for (const x of c.slice(0, 5)) { path.push({ limb: x.limb, hold: x.hold }); if (dfs(x.L, d + 1)) return true; path.pop(); }
    return false;
  };
  return dfs(L0, 0) ? path.slice() : null;
}
