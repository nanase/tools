/* 交差点の車の流れの計算（3 回目）。長さ m・時間 s。左側通行で y は下向き（画面と同じ）。
   車は道路の形を知らず、目の前の標示と相手の動きを見て、次のきまりで動く。
   車線に沿って走る・行き先に合う車線へ移る・右左折する・信号で止まる・停止線で止まる・
   譲る（優先道路・直進優先・左方優先・環道優先）・分岐を選ぶ・本線に合流する・
   交差点の中で止まらない・ぶつかりそうなら止まる。
   交差点のプリセットは、道路の部品（車線・右折レーン・加速車線・分岐・立体交差）と決まり（信号・一時停止・優先道路・環道）の組み合わせ */
const LW = 3.5; /* 車線の幅 */
const SH = 0.75; /* 路肩 */
const RC = 10; /* 交差点の角の半径 */
const BAY = 40, TAPER = 22; /* 右折レーンの長さと、広がる区間 */
const P = (x, y) => ({ x, y });
const add = (a, b) => P(a.x + b.x, a.y + b.y);
const sub = (a, b) => P(a.x - b.x, a.y - b.y);
const mul = (a, k) => P(a.x * k, a.y * k);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const dir = (g) => P(Math.cos(g), Math.sin(g));
const left = (d) => P(d.y, -d.x);
const unit = (a) => mul(a, 1 / (Math.hypot(a.x, a.y) || 1));
const cross = (a, b) => a.x * b.y - a.y * b.x;
const dot = (a, b) => a.x * b.x + a.y * b.y;
const turnAng = (din, dout) => Math.atan2(cross(din, dout), dot(din, dout)); /* 正が右折 */
const clsOf = (g) => (Math.abs(g) < 0.5 ? 'S' : g < 0 ? 'L' : 'R');

function bez(p0, p1, p2, p3, step = 0.5) {
  const L = dist(p0, p1) + dist(p1, p2) + dist(p2, p3);
  const n = Math.max(6, Math.ceil(L / step));
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    o.push(P(u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y));
  }
  return o;
}
/* 向き d のまま横に w ずれる S 字 */
function shift(a, b, d) {
  const k = dist(a, b) * 0.4;
  return bez(a, add(a, mul(d, k)), sub(b, mul(d, k)), b);
}
function quad(p0, k, p1, n = 10) {
  const o = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push(P(u * u * p0.x + 2 * u * t * k.x + t * t * p1.x, u * u * p0.y + 2 * u * t * k.y + t * t * p1.y)); }
  return o;
}
function arc(c, R, g0, g1, step = 0.5) {
  const n = Math.max(4, Math.ceil((Math.abs(g1 - g0) * R) / step));
  const o = [];
  for (let i = 0; i <= n; i++) o.push(add(c, mul(dir(g0 + ((g1 - g0) * i) / n), R)));
  return o;
}
function lineX(p, d, q, e) {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-6) return null;
  return add(p, mul(d, cross(sub(q, p), e) / den));
}
function ribbon(pts, w) {
  const n = pts.length, Lp = [], Rp = [];
  pts.forEach((p, i) => { const h = unit(sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)])), l = left(h); Lp.push(add(p, mul(l, w))); Rp.push(add(p, mul(l, -w))); });
  return [...Lp, ...Rp.reverse()];
}
function offsetLine(pts, w) {
  const n = pts.length;
  return pts.map((p, i) => { const h = unit(sub(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)])); return add(p, mul(left(h), w)); });
}

/* 車種。len 長さ・wid 幅・wb ホイールベース・fo 前輪から前端・a 加速・b 心地よい減速・T 車間時間・s0 止まったときの車間・vf 出したい速さの倍率 */
const TYPES = {
  car: { len: 4.5, wid: 1.75, wb: 2.7, fo: 0.9, a: 1.7, b: 2.6, T: 1.3, s0: 2.0, vf: 1.0 },
  bike: { len: 2.1, wid: 0.8, wb: 1.4, fo: 0.35, a: 2.8, b: 3.5, T: 1.0, s0: 1.5, vf: 1.05 },
  bus: { len: 11, wid: 2.5, wb: 5.6, fo: 2.5, a: 0.9, b: 2.0, T: 1.7, s0: 2.5, vf: 0.88 },
};

/* リンク上の位置 s の点と向き（端より外は延ばす） */
function at(L, s) {
  const c = L.cum;
  if (s <= 0) { const h = unit(sub(L.pts[1], L.pts[0])); return { x: L.pts[0].x + h.x * s, y: L.pts[0].y + h.y * s, h }; }
  if (s >= L.len) { const n = L.pts.length, h = unit(sub(L.pts[n - 1], L.pts[n - 2])); return { x: L.pts[n - 1].x + h.x * (s - L.len), y: L.pts[n - 1].y + h.y * (s - L.len), h }; }
  let lo = 1, hi = c.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; }
  const t = (s - c[lo - 1]) / (c[lo] - c[lo - 1] || 1);
  const a = L.pts[lo - 1], b = L.pts[lo];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: unit(sub(b, a)) };
}
/* 点をリンクに投影した位置と横のずれ（左が正） */
function project(L, p) {
  let best = { s: 0, d: Infinity, lat: 0 };
  for (let i = 0; i < L.pts.length - 1; i++) {
    const a = L.pts[i], b = L.pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    const q = P(a.x + dx * t, a.y + dy * t), d = dist(q, p);
    if (d < best.d) { const l = Math.sqrt(l2); best = { s: L.cum[i] + t * l, d, lat: cross(P(dx / l, dy / l), sub(p, q)) * -1 }; }
  }
  return best;
}
function polyDist(p, B) { return project(B, p).d; }

class Net {
  constructor() {
    this.links = [];
    this.marks = []; /* 路面の線 {pts, k: 'c' 中央線, 'cy' 黄の中央線, 'd' 車線の境, 'e' 外側, 'st' 停止線, 'y' 譲れの線, lv} */
    this.fills = [];
    this.isles = [];
    this.polys = [];
    this.signs = [];
    this.heads = []; /* 信号 {p, j, arm, d, arrow} */
    this.arrows = []; /* 路面の矢印 {p, h, mvs} */
    this.zebras = []; /* 導流帯 {pts, d} */
    this.rings = [];
    this.waits = []; /* 右折待ちの場所 {pts} */
    this.entries = [];
    this.exits = [];
    this.juncs = [];
  }
  link(pts, o = {}) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    const L = {
      id: this.links.length, pts, cum, len: cum[cum.length - 1], next: [], prev: [], sibs: [], cf: [], veh: [], adj: [],
      lv: o.lv ?? 0, vmax: o.vmax ?? 14, box: !!o.box, ring: !!o.ring, yl: !!o.yl, pri: o.pri ?? 2,
      jn: o.jn ?? null, arm: o.arm ?? null, mv: o.mv ?? null, mvs: o.mvs ?? null, stop: !!o.stop, sigJ: o.sigJ ?? null, exit: o.exit ?? null,
      noLC: !!o.noLC,
    };
    for (let i = 2; i < pts.length - 2; i++) {
      const a = unit(sub(pts[i], pts[i - 2])), b = unit(sub(pts[i + 2], pts[i]));
      const th = Math.abs(Math.atan2(cross(a, b), dot(a, b)));
      if (th > 1e-4) L.vmax = Math.min(L.vmax, Math.max(3.5, Math.sqrt(2 * ((cum[i + 2] - cum[i - 2]) / 2 / th))));
    }
    this.links.push(L);
    return L;
  }
  mark(pts, k, lv = 0) { this.marks.push({ pts, k, lv }); }
  /* 中心線 a→b の単純な道。前向き nF 車線・後ろ向き nB 車線。0 番が中央寄り */
  road(a, b, nF, nB, o = {}) {
    const d = unit(sub(b, a)), l = left(d);
    const f = [], r = [];
    for (let i = 0; i < nF; i++) { const off = mul(l, LW * (i + 0.5)); f.push(this.link([add(a, off), add(b, off)], o)); }
    for (let i = 0; i < nB; i++) { const off = mul(l, -LW * (i + 0.5)); r.push(this.link([add(b, off), add(a, off)], o)); }
    const lv = o.lv ?? 0;
    const wF = nF * LW + SH, wB = nB * LW + SH;
    this.fills.push({ pts: [add(a, mul(l, wF)), add(b, mul(l, wF)), add(b, mul(l, -wB)), add(a, mul(l, -wB))], lv });
    const ln = (off, k) => this.mark([add(a, mul(l, off)), add(b, mul(l, off))], k, lv);
    if (nF && nB) ln(0, o.cline || 'c');
    for (let i = 1; i < nF; i++) ln(LW * i, 'd');
    for (let i = 1; i < nB; i++) ln(-LW * i, 'd');
    ln(LW * nF + 0.15, 'e');
    ln(-LW * nB - 0.15, 'e');
    return { f, r };
  }
  finish(opt) {
    /* 端点が 2 cm 以内ならつなぐ */
    for (const L of this.links) {
      const e = L.pts[L.pts.length - 1];
      for (const M of this.links) if (M !== L && dist(M.pts[0], e) < 0.02) { L.next.push(M); M.prev.push(L); }
    }
    /* 同じ所から分かれるリンク */
    for (const L of this.links) for (const M of this.links) {
      if (L === M || dist(L.pts[0], M.pts[0]) > 0.02) continue;
      let sep = Math.min(L.len, M.len);
      for (let s = 0; s < Math.min(L.len, M.len); s += 0.5) if (dist(at(L, s), at(M, s)) > 2.3) { sep = s; break; }
      L.sibs.push({ l: M, sep });
    }
    this.adjacency();
    this.reach();
    this.conflicts(opt);
  }
  /* 隣の車線（車線変更できる所）。同じ向きで横に 1 車線分ずれて並ぶ区間 */
  adjacency() {
    const Ls = this.links.filter((L) => !L.box && !L.ring && !L.noLC);
    for (const L of Ls) for (const M of Ls) {
      if (L === M || L.lv !== M.lv) continue;
      let run = null;
      const flush = () => { if (run && run.s1 - run.s0 > 8) L.adj.push(run); run = null; };
      for (let s = 1; s < L.len - 1; s += 2) {
        const p = at(L, s), pr = project(M, p);
        const q = at(M, pr.s);
        const ok = Math.abs(pr.d - LW) < 0.35 && dot(p.h, q.h) > 0.995 && pr.s > 0.5 && pr.s < M.len - 0.5;
        if (ok) {
          const side = cross(p.h, sub(q, p)) < 0 ? 'L' : 'R';
          if (!run) run = { l: M, side, s0: s, s1: s, off: pr.s - s };
          else run.s1 = s;
        } else flush();
      }
      flush();
    }
  }
  /* 各リンクから行ける出口。next だけ（reachN）と、車線変更も含めて（reachA） */
  reach() {
    for (const L of this.links) { L.reachN = new Set(L.exit != null ? [L.exit] : []); L.reachA = new Set(L.reachN); }
    for (let it = 0, ch = true; ch && it < 200; it++) {
      ch = false;
      for (const L of this.links) {
        const n0 = L.reachN.size, a0 = L.reachA.size;
        for (const M of L.next) { for (const x of M.reachN) L.reachN.add(x); for (const x of M.reachA) L.reachA.add(x); }
        for (const a of L.adj) for (const x of a.l.reachA) L.reachA.add(x);
        if (L.reachN.size !== n0 || L.reachA.size !== a0) ch = true;
      }
    }
  }
  conflicts(opt) {
    const Ls = this.links;
    let id = 0;
    const bb = Ls.map((L) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of L.pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      return [x0, y0, x1, y1];
    });
    const mk = (a, sa, b, sb, kind) => {
      const r = this.rule(a, b, opt);
      const c = id++;
      const za = zone(a, sa, b, kind), zb = zone(b, sb, a, kind);
      const ha = zone(a, sa, b, kind, 2.5)[0], hb = zone(b, sb, a, kind, 2.5)[0];
      const wa = this.waitable(a, b, opt), wb = this.waitable(b, a, opt);
      a.cf.push({ id: c, s: sa, sh: ha, si: za[0], so: za[1], o: b, os: sb, osi: zb[0], oso: zb[1], y: r === 'a', kind, wt: wa, up: upstream(b, sb) });
      b.cf.push({ id: c, s: sb, sh: hb, si: zb[0], so: zb[1], o: a, os: sa, osi: za[0], oso: za[1], y: r === 'b', kind, wt: wb, up: upstream(a, sa) });
    };
    for (let i = 0; i < Ls.length; i++) for (let j = i + 1; j < Ls.length; j++) {
      const A = Ls[i], B = Ls[j];
      const a = bb[i], b = bb[j];
      if (a[0] > b[2] + 0.1 || b[0] > a[2] + 0.1 || a[1] > b[3] + 0.1 || b[1] > a[3] + 0.1) continue;
      const eA = A.pts[A.pts.length - 1], eB = B.pts[B.pts.length - 1];
      if (dist(A.pts[0], B.pts[0]) < 0.02) continue;
      if (dist(eA, eB) < 0.02) { mk(A, A.len, B, B.len, 'm'); continue; }
      if (A.lv !== B.lv) continue;
      if (dist(eA, B.pts[0]) < 0.02 || dist(eB, A.pts[0]) < 0.02) continue;
      if (A.adj.some((x) => x.l === B)) continue;
      const hits = segHits(A, B);
      let last = -9;
      for (const h of hits) { if (h[0] - last < 3) continue; last = h[0]; mk(A, h[0], B, h[1], 'x'); }
    }
    for (const L of Ls) L.cf.sort((p, q) => p.s - q.s);
  }
  /* 譲る側を決める。'a' か 'b' が譲る。'-' はどちらも譲らない（同時に青にならない） */
  rule(a, b, opt) {
    if (a.ring && b.yl) return opt.ringPri !== false ? 'b' : 'a';
    if (b.ring && a.yl) return opt.ringPri !== false ? 'a' : 'b';
    if (a.jn != null && a.jn === b.jn) {
      const J = this.juncs[a.jn];
      const A = J.arms[a.arm], B = J.arms[b.arm];
      const opp = Math.abs(turnAng(A.u, B.u)) > 2.5;
      if (J.signal) {
        if (!J.signal.phases.some((ph) => ph.includes(a.arm) && ph.includes(b.arm))) return '-';
      } else if (A.rank !== B.rank) return A.rank < B.rank ? 'a' : 'b';
      /* 直進優先: 右折は対向の直進・左折に譲る */
      if (a.mv === 'R' && b.mv !== 'R') return 'a';
      if (b.mv === 'R' && a.mv !== 'R') return 'b';
      if (!J.signal && !opp) {
        /* 左方優先: 左から来る車に譲る */
        const fromLeft = dot(left(mul(A.u, -1)), B.u) > 0;
        return fromLeft ? 'a' : 'b';
      }
      return a.id > b.id ? 'a' : 'b';
    }
    return a.pri < b.pri || (a.pri === b.pri && a.id > b.id) ? 'a' : 'b';
  }
  /* 交差点の中で待てる交わり（右折車が対向の直進・左折を待つ所） */
  waitable(a, b, opt) {
    if (opt.turnWait === 'line' || a.mv !== 'R' || a.jn == null || a.jn !== b.jn || b.mv === 'R') return false;
    const J = this.juncs[a.jn];
    return Math.abs(turnAng(J.arms[a.arm].u, J.arms[b.arm].u)) > 2.5;
  }
}
/* 交わる所の前後で、相手の車線に車体（幅 2.5 m まで）がかかる区間 */
function zone(A, s0, B, kind, R = LW / 2 + 1.25 + 0.3) {
  let si = s0, so = s0;
  for (let s = s0; s >= 0; s -= 0.25) { if (polyDist(at(A, s), B) > R) break; si = s; }
  if (A.stopAt != null && kind === 'm') si = Math.min(si, A.stopAt);
  if (kind === 'm') return [si, A.len];
  for (let s = s0; s <= A.len; s += 0.25) { if (polyDist(at(A, s), B) > R) break; so = s; }
  return [si, so];
}
function upstream(L, s) {
  const out = [];
  const go = (l, d, depth) => {
    out.push({ l, d });
    if (depth > 6) return;
    /* 交わる所から 140 m 以内に端があるリンクまで（長いリンクも含める） */
    for (const p of l.prev) if (d < 140 && !out.some((o) => o.l === p)) go(p, d + p.len, depth + 1);
  };
  go(L, s, 0);
  return out;
}
function segHits(A, B) {
  const o = [];
  for (let i = 0; i < A.pts.length - 1; i++) {
    const p = A.pts[i], r = sub(A.pts[i + 1], p);
    for (let j = 0; j < B.pts.length - 1; j++) {
      const q = B.pts[j], s = sub(B.pts[j + 1], q);
      const den = cross(r, s);
      if (Math.abs(den) < 1e-9) continue;
      const t = cross(sub(q, p), s) / den, u = cross(sub(q, p), r) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) o.push([A.cum[i] + t * (A.cum[i + 1] - A.cum[i]), B.cum[j] + u * (B.cum[j + 1] - B.cum[j])]);
    }
  }
  return o.sort((a, b) => a[0] - b[0]);
}

/* ===== 交差点の部品 ===== */
/* 腕の座標: 中心 c から外向き u に t、入る側（左）に y。y が負なら出る側 */
const armPt = (c, u, t, y) => add(add(c, mul(u, t)), mul(left(mul(u, -1)), y));
/* 平面の交差点。腕ごとに、入る車線の矢印（mvs）に合わせて右折・直進・左折の道筋を作り、角を丸めた路面を張る */
function junction(net, J) {
  J.id = net.juncs.length;
  net.juncs.push(J);
  const lv = J.lv || 0;
  J.arms.forEach((A, k) => {
    A.idx = k;
    A.u = dir(A.ang);
    A.ins = Array.from({ length: A.nIn }, (_, i) => armPt(J.c, A.u, A.r, LW * (i + 0.5)));
    A.outOff = A.outOff || 0;
    A.outs = Array.from({ length: A.nOut }, (_, i) => armPt(J.c, A.u, A.r, -LW * (i + 0.5 + A.outOff)));
    A.mvs = A.mvs || A.ins.map(() => ['L', 'S', 'R']);
  });
  for (const A of J.arms) {
    const din = mul(A.u, -1);
    if (A.nIn) {
      const st = J.signal || A.stop;
      if (st) net.mark([armPt(J.c, A.u, A.r + 0.5, 0.1), armPt(J.c, A.u, A.r + 0.5, A.nIn * LW - 0.1)], 'st', lv);
      if (J.signal) net.heads.push({ p: armPt(J.c, A.u, A.r + 1.4, A.nIn * LW + SH + 1.6), j: J.id, arm: A.idx, d: din });
      if (!J.signal && A.stop) net.signs.push({ p: armPt(J.c, A.u, A.r + 1.4, A.nIn * LW + SH + 1.4) });
      A.mvs.forEach((m, i) => { if (A.nIn > 1 || m.length < 3) for (const t of [8, 30]) net.arrows.push({ p: armPt(J.c, A.u, A.r + t, LW * (i + 0.5)), h: din, mvs: m }); });
    }
    const thr = A.mvs.map((m, i) => (m.includes('S') ? i : -1)).filter((i) => i >= 0);
    A.ins.forEach((p0, i) => {
      for (const B of J.arms) {
        if (B === A || !B.nOut) continue;
        const dout = B.u;
        const g = turnAng(din, dout);
        if (Math.abs(g) > 2.6) continue;
        const cls = clsOf(g);
        if (!A.mvs[i].includes(cls)) continue;
        if (J.ban && J.ban.includes(`${A.idx}>${B.idx}`)) continue;
        const j = cls === 'L' ? B.nOut - 1 : cls === 'R' ? 0 : Math.min(thr.indexOf(i), B.nOut - 1);
        const p3 = B.outs[j];
        const k = dist(p0, p3) * (cls === 'S' ? 0.34 : 0.39);
        net.link(bez(p0, add(p0, mul(din, k)), sub(p3, mul(dout, k)), p3), { box: true, lv, vmax: 14, jn: J.id, arm: A.idx, mv: cls, pri: A.rank * 10 + { S: 3, L: 2, R: 1 }[cls] });
      }
    });
    A.inProps = { sigJ: J.signal ? J.id : null, arm: A.idx, stop: !J.signal && !!A.stop };
  }
  /* 路面 */
  const so = [...J.arms].sort((a, b) => a.ang - b.ang);
  const pts = [];
  so.forEach((A, k) => {
    const B = so[(k + 1) % so.length];
    const eL = armPt(J.c, A.u, A.r, -((A.nOut + A.outOff || 0.5) * LW + SH));
    const eR = armPt(J.c, A.u, A.r, (A.nIn || 0.5) * LW + SH);
    pts.push(eL, eR);
    const bL = armPt(J.c, B.u, B.r, -((B.nOut + B.outOff || 0.5) * LW + SH));
    let gap = B.ang - A.ang;
    if (gap <= 0) gap += 2 * Math.PI;
    const K = gap < Math.PI - 0.15 ? lineX(eR, A.u, bL, B.u) : null;
    if (K) pts.push(...quad(eR, K, bL, 12).slice(1, -1));
  });
  net.fills.push({ pts, lv });
  return J;
}
/* 交差点から外へ延びる腕の道路。nFar 車線で来て、bay なら停止線の手前で右折レーンが増える */
function armRoad(net, J, A, R, o) {
  const c = J.c, u = A.u, r = A.r, nF = o.nFar, m = A.nOut;
  const din = mul(u, -1);
  const vmax = o.vmax ?? 13.9;
  const src = [];
  if (o.bay) {
    const tb = r + BAY + TAPER;
    for (let k = 0; k < nF; k++) {
      const far = net.link([armPt(c, u, R, LW * (k + 0.5)), armPt(c, u, tb, LW * (k + 0.5))], { vmax });
      src.push(far);
      const near = [...shift(armPt(c, u, tb, LW * (k + 0.5)), armPt(c, u, r + BAY, LW * (k + 1.5)), din), armPt(c, u, r, LW * (k + 1.5))];
      net.link(near, { vmax, ...A.inProps, mvs: A.mvs[k + 1] });
    }
    net.link([...shift(armPt(c, u, tb, LW * 0.5), armPt(c, u, r + BAY, LW * 0.5), din).slice(0, 1), armPt(c, u, r + BAY, LW * 0.5), armPt(c, u, r, LW * 0.5)], { vmax, ...A.inProps, mvs: A.mvs[0] });
    /* 線 */
    for (let k = 1; k < nF; k++) net.mark([armPt(c, u, R, LW * k), armPt(c, u, tb, LW * k), armPt(c, u, r + BAY, LW * (k + 1)), armPt(c, u, r + 2, LW * (k + 1))], 'd');
    net.mark([armPt(c, u, tb, 0.3), armPt(c, u, r + BAY, LW), armPt(c, u, r + 2, LW)], 'd');
    net.mark([armPt(c, u, R, nF * LW + 0.15), armPt(c, u, tb, nF * LW + 0.15), armPt(c, u, r + BAY, (nF + 1) * LW + 0.15), armPt(c, u, r, (nF + 1) * LW + 0.15)], 'e');
    /* 出口側は、向かいの右折レーンに合わせて導流帯を置き、出る車線を 1 本分外へずらす */
    const wf = nF * LW + SH, wn = (nF + 1) * LW + SH, wof = m * LW + SH, won = (m + 1) * LW + SH;
    net.fills.push({ pts: [armPt(c, u, R, -wof), armPt(c, u, R, wf), armPt(c, u, tb, wf), armPt(c, u, r + BAY, wn), armPt(c, u, r, wn), armPt(c, u, r, -won), armPt(c, u, r + BAY, -won), armPt(c, u, tb, -wof)], lv: 0 });
    net.zebras.push({ pts: [armPt(c, u, r + 1, -0.15), armPt(c, u, r + BAY, -0.15), armPt(c, u, tb, -0.15), armPt(c, u, r + BAY, -LW), armPt(c, u, r + 1, -LW)], d: u });
    net.mark([armPt(c, u, r + 1, -LW), armPt(c, u, r + BAY, -LW), armPt(c, u, tb, -0.15)], 'e');
    for (let j = 1; j < m; j++) net.mark([armPt(c, u, r + 2, -LW * (j + 1)), armPt(c, u, r + BAY, -LW * (j + 1)), armPt(c, u, tb, -LW * j), armPt(c, u, R, -LW * j)], 'd');
    net.mark([armPt(c, u, r, -((m + 1) * LW + 0.15)), armPt(c, u, r + BAY, -((m + 1) * LW + 0.15)), armPt(c, u, tb, -(m * LW + 0.15)), armPt(c, u, R, -(m * LW + 0.15))], 'e');
  } else {
    for (let k = 0; k < nF; k++) src.push(net.link([armPt(c, u, R, LW * (k + 0.5)), armPt(c, u, r, LW * (k + 0.5))], { vmax, ...A.inProps, mvs: A.mvs[k] }));
    for (let k = 1; k < nF; k++) net.mark([armPt(c, u, R, LW * k), armPt(c, u, r + 2, LW * k)], 'd');
    net.mark([armPt(c, u, R, nF * LW + 0.15), armPt(c, u, r, nF * LW + 0.15)], 'e');
    net.fills.push({ pts: [armPt(c, u, R, -(m * LW + SH)), armPt(c, u, R, nF * LW + SH), armPt(c, u, r, nF * LW + SH), armPt(c, u, r, -(m * LW + SH))], lv: 0 });
  }
  const ex = net.exits.length;
  for (let j = 0; j < m; j++) {
    const pts = o.bay
      ? [armPt(c, u, r, -LW * (j + 1.5)), ...shift(armPt(c, u, r + BAY, -LW * (j + 1.5)), armPt(c, u, r + BAY + TAPER, -LW * (j + 0.5)), u), armPt(c, u, R, -LW * (j + 0.5))]
      : [armPt(c, u, r, -LW * (j + 0.5)), armPt(c, u, R, -LW * (j + 0.5))];
    net.link(pts, { vmax, exit: ex });
  }
  net.exits.push({ label: o.label, ang: A.ang });
  if (!o.bay) {
    for (let j = 1; j < m; j++) net.mark([armPt(c, u, r + 2, -LW * j), armPt(c, u, R, -LW * j)], 'd');
    net.mark([armPt(c, u, r, -(m * LW + 0.15)), armPt(c, u, R, -(m * LW + 0.15))], 'e');
  }
  net.mark([armPt(c, u, r, 0), armPt(c, u, R, 0)], o.cline || 'c');
  net.entries.push({ label: o.label, links: src, ang: A.ang, lanes: nF, hw: !!o.hw });
}
/* 内側の車線ほど右寄りの矢印 */
function laneMvs(n, bay) {
  if (bay) return n === 1 ? [['R'], ['L', 'S']] : [['R'], ['S'], ['L', 'S']];
  return n === 1 ? [['L', 'S', 'R']] : [['S', 'R'], ['L', 'S']];
}

/* ===== 交差点の形 ===== */
const LAYOUTS = {
  cross: { name: '十字路', ctrl: true, lanes: ['1', '1b', '2', '2b'], turn: true },
  tee: { name: 'T字路', ctrl: true, lanes: ['1', '2'], turn: true },
  five: { name: '五叉路', ctrl: true, lanes: ['1'], turn: true },
  round: { name: 'ラウンドアバウト', ring: true },
  ic: { name: 'インターチェンジ', merge: true, term: true },
};
const LANE_NAMES = { 1: '片側 1 車線', '1b': '右折レーン付き', 2: '片側 2 車線', '2b': '片側 2 車線＋右折レーン' };

/* 平面の交差点。ctrl: 'major' 優先道路・'equal' 左方優先・'sig' 信号・'arrow' 信号と右折矢印 */
function buildAtGrade(net, angs, mainSet, opt, phases) {
  const lane = opt.lanes || '1';
  const n = lane[0] === '2' ? 2 : 1, bay = lane.endsWith('b');
  const ctrl = opt.ctrl || 'major';
  const sig = ctrl === 'sig' || ctrl === 'arrow';
  const c = P(0, 0), R = 160;
  let minGap = Math.PI;
  angs.forEach((a, i) => angs.forEach((b, j) => { if (i !== j) { let x = Math.abs(a - b) % (2 * Math.PI); x = Math.min(x, 2 * Math.PI - x); minGap = Math.min(minGap, x); } }));
  const nIn = n + (bay ? 1 : 0);
  const half = (n + (bay ? 1 : 0)) * LW + SH;
  const r = half / Math.tan(Math.min(minGap, Math.PI / 2) / 2) + RC * (minGap < 1.4 ? 0.7 : 1);
  const arms = angs.map((g, k) => ({
    ang: g, r, nIn, nOut: n, outOff: bay ? 1 : 0, rank: mainSet.has(k) || ctrl !== 'major' ? 2 : 1, stop: ctrl === 'major' && !mainSet.has(k), mvs: laneMvs(n, bay),
  }));
  const J = junction(net, { c, arms, signal: sig ? { phases, arrow: ctrl === 'arrow' && bay } : null });
  arms.forEach((A, k) => armRoad(net, J, A, R, { nFar: n, bay, label: name8(A.ang), cline: mainSet.has(k) && ctrl === 'major' ? 'cy' : 'c' }));
  net.focus = r + 30;
}
const NAMES8 = ['東', '南東', '南', '南西', '西', '北西', '北', '北東'];
const name8 = (g) => NAMES8[((Math.round(g / (Math.PI / 4)) % 8) + 8) % 8];
function buildCross(net, opt) { buildAtGrade(net, [0, Math.PI / 2, Math.PI, -Math.PI / 2], new Set([0, 2]), opt, [[1, 3], [0, 2]]); }
function buildTee(net, opt) { buildAtGrade(net, [0, Math.PI / 2, Math.PI], new Set([0, 2]), opt, [[0, 2], [1]]); }
function buildFive(net, opt) {
  const d = Math.PI / 180;
  buildAtGrade(net, [-90 * d, 0, 62 * d, 122 * d, Math.PI], new Set([1, 4]), { ...opt, lanes: '1' }, [[1, 4], [0], [2], [3]]);
}
/* ラウンドアバウトの部品。環道は時計回り。腕ごとに入口（nIn）と出口（nOut）を持つ。
   入口の停止線は環道の外側に引き、車はそこで環道の車に譲る */
function ringJunction(net, o) {
  const c = o.c, Rc = o.Rc, Wr = o.Wr ?? 5.2, ra = o.ra, de = o.de ?? 0.46;
  const r1 = Rc + Wr / 2;
  const nodes = [];
  for (const A of o.arms) {
    const g = A.ang, u = dir(g), din = mul(u, -1);
    A.u = u;
    A.ins = A.nIn ? [armPt(c, u, ra, LW / 2)] : [];
    A.outs = A.nOut ? [armPt(c, u, ra, -LW / 2)] : [];
    const l = left(u);
    if (A.nIn) {
      const ge = g + de, Q = add(c, mul(dir(ge), Rc)), tq = dir(ge + Math.PI / 2), pin = A.ins[0];
      const enL = net.link(bez(pin, add(pin, mul(din, 8)), sub(Q, mul(tq, 6)), Q), { vmax: 8, yl: true, noLC: true });
      let sl = 0;
      for (let s = 0; s < enL.len; s += 0.2) if (dist(at(enL, s), c) < r1 + 1.0) { sl = s; break; }
      enL.stopAt = Math.max(0, sl - 0.3);
      if (o.ringPri !== false) { const yp = at(enL, sl), yl = left(yp.h); net.mark([add(yp, mul(yl, LW / 2 + 0.2)), add(yp, mul(yl, -LW / 2 - 0.2))], 'y'); }
      net.fills.push({ pts: ribbon(enL.pts, LW / 2 + 0.9), lv: 0 });
      nodes.push({ g: ge });
    }
    if (A.nOut) {
      const gx = g - de, X = add(c, mul(dir(gx), Rc)), tx = dir(gx + Math.PI / 2), pout = A.outs[0];
      const exL = net.link(bez(X, add(X, mul(tx, 6)), sub(pout, mul(u, 8)), pout), { vmax: 9, box: true, mv: 'L' });
      net.fills.push({ pts: ribbon(exL.pts, LW / 2 + 0.9), lv: 0 });
      nodes.push({ g: gx });
    }
    if (A.nIn && A.nOut) net.polys.push({ pts: [add(add(c, mul(u, ra + 4)), mul(l, 0.2)), add(add(c, mul(u, r1 + 4.5)), mul(l, 1.6)), add(add(c, mul(u, r1 + 4.5)), mul(l, -1.6)), add(add(c, mul(u, ra + 4)), mul(l, -0.2))] });
  }
  nodes.forEach((n) => (n.g = ((n.g % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)));
  nodes.sort((a, b) => a.g - b.g);
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    net.link(arc(c, Rc, a.g, b.g <= a.g ? b.g + 2 * Math.PI : b.g), { box: true, vmax: Math.min(9, Math.sqrt(2.2 * Rc)), ring: true });
  }
  net.isles.push({ c, r: Rc - Wr / 2 - 0.1 });
  net.rings.push({ c, r0: Rc - Wr / 2, r1 });
  return o;
}
/* ラウンドアバウトの腕から外へ延びる道 */
function ringArmRoad(net, J, A, R, label) {
  const c = J.c, u = A.u, ra = J.ra;
  const ex = net.exits.length;
  net.exits.push({ label, ang: A.ang });
  const inL = net.link([armPt(c, u, R, LW / 2), A.ins[0]], { vmax: 13.9 });
  net.link([A.outs[0], armPt(c, u, R, -LW / 2)], { vmax: 13.9, exit: ex });
  net.fills.push({ pts: [armPt(c, u, R, -(LW + SH)), armPt(c, u, R, LW + SH), armPt(c, u, ra, LW + SH), armPt(c, u, ra, -(LW + SH))], lv: 0 });
  net.mark([armPt(c, u, R, 0), armPt(c, u, ra + 4, 0)], 'c');
  net.mark([armPt(c, u, R, LW + 0.15), armPt(c, u, ra, LW + 0.15)], 'e');
  net.mark([armPt(c, u, R, -LW - 0.15), armPt(c, u, ra, -LW - 0.15)], 'e');
  net.entries.push({ label, links: [inL], ang: A.ang, lanes: 1 });
}
function buildRound(net, opt) {
  const J = ringJunction(net, { c: P(0, 0), Rc: 18, ra: 36, ringPri: opt.ringPri, arms: [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((g) => ({ ang: g, nIn: 1, nOut: 1 })) });
  for (const A of J.arms) ringArmRoad(net, J, A, 160, name8(A.ang));
  net.focus = 62;
}
/* 加速車線で本線に合流する入口と、本線から分かれる出口を持つ高速道路の片側（2 車線）。
   a→b の向き、0 番が中央寄り。exitAt・entAt は a からの距離 */
function highway(net, a, b, o) {
  const d = unit(sub(b, a)), l = left(d), Lh = dist(a, b);
  const P2 = (s, y) => add(add(a, mul(d, s)), mul(l, y));
  const hw = { lv: o.lv ?? 1, vmax: 25 };
  const cuts = [0, ...(o.cuts || []), Lh].sort((x, y) => x - y);
  const lanes = [0, 1].map((k) => cuts.slice(0, -1).map((s0, i) => net.link([P2(s0, LW * (k + 0.5)), P2(cuts[i + 1], LW * (k + 0.5))], hw)));
  const lv = hw.lv;
  net.mark([P2(0, LW), P2(Lh, LW)], 'd', lv);
  net.mark([P2(0, 0.25), P2(Lh, 0.25)], 'e', lv);
  return { lanes, P2, d, l, Lh, lv };
}

/* ダイヤモンド型のインターチェンジ。高速道路（南北・片側 2 車線）が一般道（東西）をまたぐ。
   ランプと一般道の交差点は term で選ぶ: 'stop' とまれ・'sig' 信号・'round' ラウンドアバウト */
function buildIC(net, opt) {
  const H = 320, Y = 150, X = 80, ACC = 150, term = opt.term || 'stop';
  const exS = net.exits.length; net.exits.push({ label: '高速道路の南へ', ang: Math.PI / 2 });
  const exN = net.exits.length; net.exits.push({ label: '高速道路の北へ', ang: -Math.PI / 2 });
  const sb = highway(net, P(0, -H), P(0, H), { cuts: [H - Y, H + Y, H + Y + ACC] });
  const nb = highway(net, P(0, H), P(0, -H), { cuts: [H - Y, H + Y, H + Y + ACC] });
  sb.lanes[0][sb.lanes[0].length - 1].exit = exS; sb.lanes[1][sb.lanes[1].length - 1].exit = exS;
  nb.lanes[0][nb.lanes[0].length - 1].exit = exN; nb.lanes[1][nb.lanes[1].length - 1].exit = exN;
  net.deck = { x0: -2 * LW - SH, x1: 2 * LW + SH, y0: -H, y1: H };
  /* 腕: 0 東・1 西・2 出口ランプから入る・3 入口ランプへ出る */
  const mk = (cx, ang) => {
    const arms = [{ ang: 0, nIn: 1, nOut: 1 }, { ang: Math.PI, nIn: 1, nOut: 1 }, { ang, nIn: 1, nOut: 0 }, { ang: ang + Math.PI, nIn: 0, nOut: 1 }];
    if (term === 'round') return ringJunction(net, { c: P(cx, 0), Rc: 15, ra: 31, de: 0.5, ringPri: opt.ringPri, arms });
    const rt = LW + SH + RC;
    for (const A of arms) Object.assign(A, { r: rt, rank: A.ang === ang ? 1 : 2, stop: term === 'stop' && A.ang === ang });
    arms[2].mvs = [['L', 'R']];
    return junction(net, { c: P(cx, 0), arms, signal: term === 'sig' ? { phases: [[0, 1], [2]] } : null });
  };
  const E = mk(X, -Math.PI / 2), W = mk(-X, Math.PI / 2);
  const rr = (Tj) => (term === 'round' ? Tj.ra : Tj.arms[0].r);
  const rampLink = (pts, o = {}) => {
    const L = net.link(pts, { vmax: 15, noLC: true, ...o });
    net.fills.push({ pts: ribbon(pts, LW / 2 + SH), lv: o.lv ?? 0 });
    net.mark(offsetLine(pts, LW / 2 + 0.15), 'e', o.lv ?? 0);
    net.mark(offsetLine(pts, -LW / 2 - 0.15), 'e', o.lv ?? 0);
    return L;
  };
  for (const [hwy, Tj] of [[sb, E], [nb, W]]) {
    const dd = hwy.d;
    const pA = hwy.P2(H - Y, LW * 1.5), tIn = Tj.arms[2];
    rampLink(bez(pA, add(pA, mul(dd, 70)), sub(tIn.ins[0], mul(mul(tIn.u, -1), 60)), tIn.ins[0]), { ...(tIn.inProps || {}), mvs: tIn.mvs ? tIn.mvs[0] : null, mv: 'L', lv: 0 });
    const tOut = Tj.arms[3];
    const a0 = hwy.P2(H + Y, LW * 2.5), a1 = hwy.P2(H + Y + ACC, LW * 2.5);
    rampLink(bez(tOut.outs[0], add(tOut.outs[0], mul(tOut.u, 60)), sub(a0, mul(dd, 70)), a0), { lv: 0 });
    net.link([a0, a1], { lv: 1, vmax: 25 });
    net.fills.push({ pts: ribbon([a0, add(a1, mul(dd, 30))], LW / 2 + 0.2), lv: 1 });
    net.mark([hwy.P2(H + Y, LW * 2), hwy.P2(H + Y + ACC, LW * 2)], 'd', 1);
    net.mark([hwy.P2(H + Y, LW * 3 + 0.15), hwy.P2(H + Y + ACC, LW * 3 + 0.15), hwy.P2(H + Y + ACC + 30, LW * 2 + 0.15)], 'e', 1);
    net.mark([hwy.P2(0, LW * 2 + 0.15), hwy.P2(H - Y, LW * 2 + 0.15)], 'e', 1);
    net.mark([hwy.P2(H - Y + 60, LW * 2 + 0.15), hwy.P2(H + Y, LW * 2 + 0.15)], 'e', 1);
    net.mark([hwy.P2(H + Y + ACC + 30, LW * 2 + 0.15), hwy.P2(2 * H, LW * 2 + 0.15)], 'e', 1);
  }
  const L = 320;
  for (const [Tj, A, label] of [[E, E.arms[0], '東'], [W, W.arms[1], '西']]) {
    if (term === 'round') ringArmRoad(net, Tj, A, L - X, label);
    else armRoad(net, Tj, A, L - X, { nFar: 1, bay: false, label });
  }
  /* 2 つの交差点のあいだ（高架の下） */
  const mid = net.road(armPt(W.c, W.arms[0].u, rr(W), 0), armPt(E.c, E.arms[1].u, rr(E), 0), 1, 1, { vmax: 13.9 });
  if (term !== 'round') {
    for (const Lk of mid.f) Object.assign(Lk, E.arms[1].inProps, { mvs: E.arms[1].mvs[0] });
    for (const Lk of mid.r) Object.assign(Lk, W.arms[0].inProps, { mvs: W.arms[0].mvs[0] });
  }
  net.entries.push(
    { label: '高速道路の北', links: [sb.lanes[0][0], sb.lanes[1][0]], ang: -Math.PI / 2, lanes: 2, hw: true },
    { label: '高速道路の南', links: [nb.lanes[0][0], nb.lanes[1][0]], ang: Math.PI / 2, lanes: 2, hw: true });
  net.focus = 150;
}
function buildNet(id, opt) {
  const net = new Net();
  ({ cross: buildCross, tee: buildTee, five: buildFive, round: buildRound, ic: buildIC })[id](net, opt);
  net.finish(opt);
  /* 右折待ちの場所の標示: 信号のある交差点で、右折の道筋が対向の車線にかかる手前まで */
  if (opt.turnWait !== 'line') for (const L of net.links) {
    if (!L.box || L.mv !== 'R' || L.jn == null || !net.juncs[L.jn].signal) continue;
    const c = L.cf.find((x) => x.wt);
    if (!c) continue;
    const sw = c.si - 0.4;
    if (sw < 6) continue;
    const seg = [];
    for (let t = 1; t <= sw; t += 0.5) seg.push(at(L, t));
    if (seg.length < 2) continue;
    net.waits.push({ pts: offsetLine(seg, LW / 2) }, { pts: offsetLine(seg, -LW / 2) });
    const e = at(L, sw), l = left(e.h);
    net.waits.push({ pts: [add(e, mul(l, LW / 2)), add(e, mul(l, -LW / 2))] });
  }
  let bx = 0, by = 0;
  for (const L of net.links) for (const p of L.pts) { bx = Math.max(bx, Math.abs(p.x)); by = Math.max(by, Math.abs(p.y)); }
  net.bounds = [-bx, -by, bx, by];
  /* 入り口ごとに、行ける出口と曲がり方 */
  for (const e of net.entries) {
    const d0 = at(e.links[0], 0).h;
    e.dests = [];
    net.exits.forEach((x, i) => {
      if (!e.links.some((L) => L.reachA.has(i))) return;
      const g = turnAng(d0, dir(x.ang));
      if (Math.abs(g) > 2.7) return;
      e.dests.push({ ex: i, cls: Math.abs(g) < 0.35 ? 'S' : g < 0 ? 'L' : 'R' });
    });
  }
  return net;
}

function defaultQ(id, net, o) {
  return net.entries.map((e) => {
    if (id === 'ic') return e.hw ? 1400 : 300;
    if (id === 'round') return 360;
    const sig = o.ctrl === 'sig' || o.ctrl === 'arrow';
    if (id === 'five') return sig ? 160 : o.ctrl === 'major' && (e.label === '東' || e.label === '西') ? 400 : 140;
    const main = o.ctrl !== 'major' || /^[東西]$/.test(e.label);
    return Math.round(((sig ? 300 : main ? (o.ctrl === 'major' ? 480 : 260) : 150) * (e.lanes === 2 ? 1.9 : 1)) / 10) * 10;
  });
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

class Sim {
  constructor(id, opt, seed = 7) {
    this.seed = seed;
    this.opt = { lanes: '1', ctrl: 'major', green: 30, turn: 0.3, bike: 0.1, bus: 0.05, auto: true, ringPri: true, turnWait: 'inside', courtesy: true, noBlock: true, term: 'stop', ...opt };
    this.load(id);
  }
  load(id) {
    this.id = id;
    const L = LAYOUTS[id];
    const o = { ...this.opt };
    if (!L.lanes || !L.lanes.includes(o.lanes)) o.lanes = '1';
    if (!L.ctrl) o.ctrl = 'none';
    else if (o.ctrl === 'arrow' && !o.lanes.endsWith('b')) o.ctrl = 'sig';
    this.eff = o;
    this.net = buildNet(id, o);
    const q = defaultQ(id, this.net, o);
    this.net.entries.forEach((e, i) => (e.q = q[i]));
    this.reset();
  }
  reset() {
    this.t = 0;
    this.t0 = 0;
    this.vs = [];
    this.nid = 0;
    this.exits = [];
    this.hist = [];
    this.rand = rng(this.seed);
    for (const L of this.net.links) L.veh = [];
    for (const e of this.net.entries) { e.r = rng(this.seed * 31 + e.links[0].id * 7 + 1); e.next = this.arrive(e, 0); e.wait = []; }
  }
  warm(sec = 90) {
    for (let t = 0; t < sec; t += 0.1) this.step(0.1);
    this.exits = [];
    this.hist = [];
    this.t0 = this.t;
  }
  arrive(e, t) { return e.q > 0 ? t + (-Math.log(1 - e.r()) * 3600) / e.q : Infinity; }
  setQ(i, q) { const e = this.net.entries[i]; e.q = q; e.next = this.arrive(e, this.t); }
  /* 信号。右折レーン（矢印が右だけ）は、矢印のある信号では青のあとも右折の矢印で進める */
  sigOf(jn, arm, rightOnly) {
    const J = this.net.juncs[jn], S = J.signal;
    if (!S) return 'g';
    const G = this.opt.green, A = S.arrow ? 8 : 0;
    const per = S.arrow ? G + 3 + A + 3 + 2 : G + 3 + 3;
    const t = this.t % (per * S.phases.length);
    const k = Math.floor(t / per), u = t - k * per;
    if (!S.phases[k].includes(arm)) return 'r';
    if (S.arrow && rightOnly) return u < G + 3 + A ? (u < G ? 'g' : 'a') : u < G + 6 + A ? 'y' : 'r';
    return u < G ? 'g' : u < G + 3 ? 'y' : 'r';
  }
  sigState(L) { return L.sigJ == null ? 'g' : this.sigOf(L.sigJ, L.arm, !!(L.mvs && L.mvs.length === 1 && L.mvs[0] === 'R')); }
  pickType(r) { const x = r(); return x < this.opt.bus ? 'bus' : x < this.opt.bus + this.opt.bike ? 'bike' : 'car'; }
  pickDest(e, r, want) {
    const by = {};
    for (const d of e.dests) (by[d.cls] = by[d.cls] || []).push(d);
    let c = want && by[want] ? want : null;
    if (!c) {
      const w = { S: 1 - this.opt.turn, L: this.opt.turn / 2, R: this.opt.turn / 2 };
      const ks = Object.keys(by);
      const tot = ks.reduce((a, k) => a + w[k], 0);
      let x = r() * tot;
      c = ks[ks.length - 1];
      for (const k of ks) { if ((x -= w[k]) < 0) { c = k; break; } }
      if (tot <= 0) c = ks[Math.floor(r() * ks.length)];
    }
    const a = by[c];
    return a[Math.floor(r() * a.length)].ex;
  }
  /* 道順: 車線を変えずに行けるならその道、行けないなら今の車線のまま進める所まで */
  plan(L, D) {
    /* 車線を変えずに行けるなら長さで最短の道。行けないなら、隣へ移れば行ける所まで */
    const direct = L.reachN.has(D);
    const goal = (x) => (direct ? x.exit === D : x.adj.some((a) => a.l.reachN.has(D)));
    const ok = (y) => (direct ? y.reachN.has(D) : y.reachA.has(D));
    const d0 = new Map([[L, 0]]), prev = new Map(), q = [L];
    let g = null;
    while (q.length) {
      q.sort((a, b) => d0.get(a) - d0.get(b));
      const x = q.shift();
      if (goal(x)) { g = x; break; }
      for (const y of x.next) {
        if (!ok(y)) continue;
        const nd = d0.get(x) + x.len;
        if (!d0.has(y) || nd < d0.get(y)) { d0.set(y, nd); prev.set(y, x); q.push(y); }
      }
    }
    if (!g) g = L;
    const path = [];
    for (let x = g; x; x = prev.get(x)) path.unshift(x);
    return { links: path, wall: !direct };
  }
  mkVeh(type, D, link, s, v, t0) {
    const ty = TYPES[type];
    const vf = ty.vf * (0.92 + this.rand() * 0.14);
    const car = { id: this.nid++, type, ty, vf, D, link, s, v, acc: 0, t0, commit: new Set(), stopOk: -1, goSig: -1, col: Math.floor(this.rand() * 6), k: 0, wt: 0, hit: -1, lat: 0, lcSide: null, lcWait: 0 };
    this.setRoute(car, link);
    let free = 0;
    for (const L of car.route) free += L.len / Math.max(3, Math.min(L.vmax * vf, 30));
    car.free = free;
    const fa = this.routeAt(car, -ty.fo), ra = this.routeAt(car, -ty.fo - ty.wb);
    car.rx = ra.x; car.ry = ra.y;
    this.pose(car, fa);
    car.px = car.fx; car.py = car.fy; car.phx = car.hx; car.phy = car.hy;
    this.vs.push(car);
    link.veh.push(car);
    link.veh.sort((a, b) => a.s - b.s);
    return car;
  }
  setRoute(v, L) {
    const p = this.plan(L, v.D);
    const back = v.route ? v.route.slice(0, v.ri) : [];
    v.route = [...back, ...p.links];
    v.ri = back.length;
    v.wall = p.wall;
    v.rset = new Set(v.route.map((x) => x.id));
    v.cum = [0];
    for (const x of v.route) v.cum.push(v.cum[v.cum.length - 1] + x.len);
  }
  routeAt(v, off) {
    let i = v.ri, s = v.s + off;
    while (s < 0 && i > 0) { i--; s += v.route[i].len; }
    while (s > v.route[i].len && i < v.route.length - 1) { s -= v.route[i].len; i++; }
    return at(v.route[i], s);
  }
  pose(v, fa) {
    const ty = v.ty;
    if (v.lat) { const l = left(fa.h); fa = { x: fa.x + l.x * v.lat, y: fa.y + l.y * v.lat, h: fa.h }; }
    let dx = fa.x - v.rx, dy = fa.y - v.ry;
    let d = Math.hypot(dx, dy);
    if (d < 1e-6) { dx = fa.h.x; dy = fa.h.y; d = 1; }
    v.rx = fa.x - (dx / d) * ty.wb;
    v.ry = fa.y - (dy / d) * ty.wb;
    v.hx = dx / d; v.hy = dy / d;
    v.fx = fa.x + v.hx * ty.fo; v.fy = fa.y + v.hy * ty.fo;
  }
  spawn() {
    for (const e of this.net.entries) {
      if (this.opt.auto) while (e.next <= this.t) { e.wait.push(e.next); e.next = this.arrive(e, e.next); }
      let tries = 0;
      while (e.wait.length && tries++ < 3) {
        const type = this.pickType(e.r);
        const D = this.pickDest(e, e.r);
        /* 行き先に合う車線を選ぶ。合う車線がなければ、あとで車線を変える */
        let ls = e.links.filter((L) => L.reachN.has(D));
        if (!ls.length || e.r() < 0.15) ls = e.links.filter((L) => L.reachA.has(D));
        let L = null, best = -Infinity;
        for (const x of ls) { const f = x.veh.length ? x.veh[0].s - x.veh[0].ty.len : 999; const sc = f + e.r() * 3; if (sc > best) { best = sc; L = x; } }
        const ty = TYPES[type];
        if (!L || best - 3 < ty.len + ty.s0 + 2) break;
        /* 隣の車線から移りかけている車の車体もよける */
        const p0 = L.pts[0];
        if (this.vs.some((w) => w.lat && Math.hypot(w.fx - p0.x, w.fy - p0.y) < w.ty.len + ty.len + 4)) break;
        const f = L.veh[0];
        const room = f ? f.s - f.ty.len : 999;
        const v = Math.min(L.vmax * 0.8, Math.max(0, (room - ty.s0 - ty.len) / 2.2), f ? f.v + 3 : 99);
        this.mkVeh(type, D, L, 0, v, e.wait.shift());
      }
    }
  }
  /* 手で置く */
  place(type, L, s, want) {
    const ty = TYPES[type];
    for (const w of L.veh) if (Math.abs(w.s - w.ty.len / 2 - s) < (w.ty.len + ty.len) / 2 + 1.5) return null;
    const h = at(L, s).h;
    const ds = [];
    this.net.exits.forEach((x, i) => {
      if (!L.reachA.has(i)) return;
      const g = turnAng(h, dir(x.ang));
      if (Math.abs(g) > 2.7 && !L.box) return;
      ds.push({ ex: i, cls: Math.abs(g) < 0.35 ? 'S' : g < 0 ? 'L' : 'R', n: L.reachN.has(i) });
    });
    if (!ds.length) return null;
    let pool = ds.filter((d) => d.n && (!want || d.cls === want));
    if (!pool.length) pool = ds.filter((d) => !want || d.cls === want);
    if (!pool.length) pool = ds;
    const D = pool[Math.floor(this.rand() * pool.length)].ex;
    return this.mkVeh(type, D, L, Math.min(L.len - 0.1, s + ty.len / 2), 0, this.t);
  }
  remove(car) { this.vs = this.vs.filter((v) => v !== car); car.link.veh = car.link.veh.filter((v) => v !== car); }
  clearAll() { this.vs = []; for (const L of this.net.links) L.veh = []; for (const e of this.net.entries) e.wait = []; }
  step(dt) {
    /* 描くときに前の位置からなめらかにつなぐ */
    for (const v of this.vs) { v.px = v.fx; v.py = v.fy; v.phx = v.hx; v.phy = v.hy; }
    this.spawn();
    const Ls = this.net.links;
    for (const L of Ls) { L.veh.length = 0; L.load = 0; }
    for (const v of this.vs) v.link.veh.push(v);
    for (const L of Ls) { L.veh.sort((a, b) => a.s - b.s); L.veh.forEach((v, i) => (v.k = i)); }
    for (const v of this.vs) if (v.link.box) { const E = this.exitOf(v); if (E) E.load += v.ty.len + 2; }
    this.grid();
    for (const v of this.vs) this.laneChange(v);
    for (const L of Ls) { L.veh.sort((a, b) => a.s - b.s); L.veh.forEach((v, i) => (v.k = i)); }
    for (const v of this.vs) v.acc = this.accel(v);
    const out = [];
    for (const v of this.vs) {
      const nv = Math.max(0, v.v + v.acc * dt);
      v.s += ((v.v + nv) / 2) * dt;
      v.v = nv;
      v.wt = nv < 0.5 ? v.wt + dt : 0;
      if (v.lat) v.lat = Math.sign(v.lat) * Math.max(0, Math.abs(v.lat) - dt * (0.6 + 0.12 * v.v));
      let gone = false;
      while (v.s >= v.link.len) {
        if (v.ri >= v.route.length - 1) {
          if (v.wall) { v.s = v.link.len - 0.01; v.v = 0; break; }
          out.push(v); gone = true; break;
        }
        v.s -= v.link.len;
        v.ri++;
        v.link = v.route[v.ri];
      }
      if (!gone) this.pose(v, this.routeAt(v, -v.ty.fo));
    }
    if (out.length) {
      const g = new Set(out);
      this.vs = this.vs.filter((v) => !g.has(v));
      for (const v of out) this.exits.push({ t: this.t, d: Math.max(0, this.t - v.t0 - v.free) });
    }
    this.t += dt;
    while (this.exits.length && this.exits[0].t < this.t - 300) this.exits.shift();
    if (Math.floor(this.t / 5) !== Math.floor((this.t - dt) / 5)) {
      this.hist.push({ t: this.t, q60: this.exits.filter((e) => e.t > this.t - 60).length * 60 });
      if (this.hist.length > 240) this.hist.shift();
    }
  }
  exitOf(v) { for (let i = v.ri; i < v.route.length; i++) if (!v.route[i].box) return v.route[i]; return null; }
  grid() {
    const g = new Map();
    for (const v of this.vs) {
      v.cx = v.fx - (v.hx * v.ty.len) / 2; v.cy = v.fy - (v.hy * v.ty.len) / 2;
      const k = `${Math.floor(v.cx / 20)},${Math.floor(v.cy / 20)}`;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(v);
    }
    this.g = g;
  }
  near(x, y) {
    const o = [];
    const gx = Math.floor(x / 20), gy = Math.floor(y / 20);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.g.get(`${gx + i},${gy + j}`); if (a) o.push(...a); }
    return o;
  }
  /* 車線 M の位置 s の前後の車（次のリンク・前のリンクまで見る） */
  around(M, s) {
    let lead = null, lg = Infinity, lag = null, gg = Infinity;
    for (const w of M.veh) {
      if (w.s >= s) { const g = w.s - s; if (g < lg) { lg = g; lead = w; } } else { const g = s - w.s; if (g < gg) { gg = g; lag = w; } }
    }
    if (!lead) for (const N of M.next) for (const w of N.veh) { const g = M.len - s + w.s; if (g < lg) { lg = g; lead = w; } }
    if (!lag) for (const N of M.prev) for (const w of N.veh) { const g = s + N.len - w.s; if (g < gg) { gg = g; lag = w; } }
    return { lead, lg, lag, gg };
  }
  /* 行き先に合わない車線にいるときと、加速車線では、隣の車線へ移る */
  laneChange(v) {
    v.lcSide = null;
    if (!v.wall || v.lat) return;
    const L = v.link, ty = v.ty;
    if (!L.prev.length && v.s < 12) return;
    for (const a of L.adj) {
      if (v.s < a.s0 || v.s > a.s1 + 2 || !a.l.reachA.has(v.D)) continue;
      v.lcSide = a.side;
      const s2 = v.s + a.off;
      const { lead, lg, lag, gg } = this.around(a.l, s2);
      const urg = Math.min(1, Math.max(0, 1 - (this.wallDist(v) - 10) / 80));
      const needLead = lead ? lg - lead.ty.len >= Math.max(1.5, v.v * (0.6 - 0.4 * urg)) : true;
      const needLag = lag ? gg - ty.len >= Math.max(1.5, lag.v * (0.7 - 0.5 * urg) + Math.max(0, lag.v - v.v) * (1.2 - 0.8 * urg)) : true;
      if (!needLead || !needLag) { v.lcWait += 0.1; continue; }
      /* 移る */
      L.veh = L.veh.filter((x) => x !== v);
      v.link = a.l;
      v.s = Math.max(0, Math.min(a.l.len - 0.01, s2));
      v.lat = a.side === 'R' ? LW : -LW;
      v.lcWait = 0;
      v.commit = new Set();
      this.setRoute(v, a.l);
      a.l.veh.push(v);
      v.lcSide = a.side;
      v.lcFlash = this.t + 2.5;
      return;
    }
  }
  wallDist(v) { return v.wall ? v.cum[v.route.length] - (v.cum[v.ri] + v.s) : Infinity; }
  /* 前方に車体があれば、その手前の距離を返す（ぶつかる前に止まる） */
  sweep(v) {
    const ty = v.ty;
    const reach = Math.min(32, Math.max(4, (v.v * v.v) / 6 + 4));
    const cand = this.near(v.fx, v.fy).filter((w) => w !== v && w.link.lv === v.link.lv);
    if (!cand.length) { v.hit = -1; return null; }
    for (let d = 0.3; d <= reach; d += 0.8) {
      const p0 = this.routeAt(v, d), l = left(p0.h);
      const p = v.lat ? { x: p0.x + l.x * v.lat * Math.max(0, 1 - d / 12), y: p0.y + l.y * v.lat * Math.max(0, 1 - d / 12), h: p0.h } : p0;
      const pts = [p, add(p, mul(l, ty.wid * 0.45)), add(p, mul(l, -ty.wid * 0.45))];
      if (d < 2.5 && v.v > 0.05) {
        const fa = this.routeAt(v, d - ty.fo), ra = this.routeAt(v, d - ty.fo - ty.wb);
        const h = unit(sub(fa, ra)), lb = left(h);
        const re = sub(ra, mul(h, ty.len - ty.fo - ty.wb)), mid = mul(add(fa, ra), 0.5);
        for (const q of [re, mid]) pts.push(add(q, mul(lb, ty.wid * 0.45)), add(q, mul(lb, -ty.wid * 0.45)));
      }
      for (const w of cand) for (const q of pts) {
        const dx = q.x - w.cx, dy = q.y - w.cy;
        const a = dx * w.hx + dy * w.hy, b = -dx * w.hy + dy * w.hx;
        if (Math.abs(a) < w.ty.len / 2 + 0.6 && Math.abs(b) < w.ty.wid / 2 + 0.35) {
          if (w.hit === v.id) {
            /* お互いに相手を前に見ているときは、より前に出ている車を行かせる。決まらなければ先に出た車 */
            const av = (v.fx - w.fx) * v.hx + (v.fy - w.fy) * v.hy, aw = (w.fx - v.fx) * w.hx + (w.fy - v.fy) * w.hy;
            if (av > aw + 0.5 || (Math.abs(av - aw) <= 0.5 && v.id < w.id)) continue;
          }
          v.hit = w.id;
          return { d: Math.max(0, d - 0.3), vl: Math.max(0, (w.hx * p.h.x + w.hy * p.h.y) * w.v) };
        }
      }
    }
    v.hit = -1;
    return null;
  }
  accel(v) {
    const ty = v.ty, L = v.link;
    let v0 = Math.max(0.5, v.vf * L.vmax);
    let gap = Infinity, vl = 0;
    if (v.k + 1 < L.veh.length) { const w = L.veh[v.k + 1]; gap = w.s - w.ty.len - v.s; vl = w.v; }
    for (const sb of L.sibs) for (const w of sb.l.veh) if (w.s > v.s && w.s - w.ty.len < sb.sep) { const g = w.s - w.ty.len - v.s; if (g < gap) { gap = g; vl = w.v; } }
    let d = L.len - v.s;
    for (let i = v.ri + 1; i < v.route.length && d < 150; i++) {
      const N = v.route[i];
      v0 = Math.min(v0, Math.sqrt(N.vmax * v.vf * N.vmax * v.vf + 2 * 1.3 * Math.max(0, d)));
      let found = false;
      if (N.veh.length) { const w = N.veh[0]; const g = d + w.s - w.ty.len; if (g < gap) { gap = g; vl = w.v; } found = true; }
      for (const sb of N.sibs) if (sb.l.veh.length) { const w = sb.l.veh[0]; if (w.s - w.ty.len < sb.sep) { const g = d + w.s - w.ty.len; if (g < gap) { gap = g; vl = w.v; } } }
      if (found && gap < d + N.len) break;
      d += N.len;
    }
    const stops = [];
    /* 車線を変えられないまま行き止まりに近づいたら、手前で待つ。長く待ったら行き先を変える */
    if (v.wall) {
      const wd = this.wallDist(v);
      if (wd < 3 && v.wt > 10 && L.reachN.size) { const ds = [...L.reachN]; v.D = ds[Math.floor(this.rand() * ds.length)]; this.setRoute(v, L); }
      else stops.push([Math.max(0, wd - 1), 0]);
    }
    /* 合流で本線の車が譲る */
    if (this.opt.courtesy && L.adj.length && !v.wall) {
      for (const a of L.adj) for (const w of a.l.veh) {
        if (!w.wall || w.lcSide == null || (w.lcWait < 0.8 && this.wallDist(w) > 60)) continue;
        const sw = w.s - a.off;
        if (sw > v.s - 1 && sw - v.s < 30) { const g = sw - w.ty.len - v.s; if (g > -2) stops.push([Math.max(0, g), w.v]); }
      }
    }
    const dl = L.len - v.s;
    if (L.sigJ != null && v.goSig !== L.id) {
      const st = this.sigState(L);
      if (st === 'y' || st === 'r') {
        const need = (v.v * v.v) / (2 * (st === 'y' ? 3.2 : 6));
        if (dl > need - 0.5 || v.v < 1) stops.push([dl, 0]);
        else v.goSig = L.id;
      }
    }
    if (L.stop && v.stopOk !== L.id) {
      if (v.v < 0.4 && dl < 3) v.stopOk = L.id;
      else stops.push([dl, 0]);
    }
    const nx = v.route[v.ri + 1];
    if (this.opt.noBlock && nx && nx.box && !L.box && dl < 40) {
      let E = null;
      for (let i = v.ri + 1; i < v.route.length; i++) if (!v.route[i].box) { E = v.route[i]; break; }
      if (E) { const f = E.veh[0]; const room = (f ? f.s - f.ty.len : 999) - E.load; if (room < ty.len + 3 && (!f || f.v < 3)) stops.push([dl, 0]); }
    }
    for (const c of L.cf) {
      if (c.kind !== 'm' || c.y) continue;
      const N = v.route[v.ri + 1];
      if (!N || !N.veh.length) continue;
      const f = N.veh[0];
      if (f.s - f.ty.len < ty.len + 2 && f.v < 2 && dl > 0.5) stops.push([Math.max(0, L.len - v.s - (c.s - c.si) - 0.4), 0]);
    }
    this.conf(v, stops);
    const sw = this.sweep(v);
    if (sw) stops.push([sw.d, sw.vl]);
    const free = v.v <= v0 ? ty.a * (1 - (v.v / v0) ** 4) : -Math.min(ty.b * 1.5, ty.a * ((v.v / v0) ** 4 - 1));
    const inter = (g, w) => ty.a * ((ty.s0 + Math.max(0, v.v * ty.T + (v.v * (v.v - w)) / (2 * Math.sqrt(ty.a * ty.b)))) / Math.max(g, 0.2)) ** 2;
    let acc = free;
    if (gap < 200) acc = Math.min(acc, free - inter(gap, vl));
    for (const [sg, w] of stops) acc = Math.min(acc, free - inter(sg + ty.s0 - 0.4, w));
    if (sw && sw.d < 0.6 && sw.vl < 0.5) return Math.min(acc, -v.v / 0.1);
    return Math.max(-8, acc);
  }
  atRed(w) { return w.link.sigJ != null && w.goSig !== w.link.id && w.s < w.link.len - 0.1 && this.sigState(w.link) === 'r'; }
  wPos(c, u, w) { return { din: u.d - (c.os - c.osi) - w.s, dout: u.d + (c.oso - c.os) - w.s }; }
  /* 交わる所・合流する所。譲る側は交差点に入る前に、中の交わる所をまとめて見て決める。右折は対向車を中で待てる */
  conf(v, stops) {
    const ty = v.ty;
    const list = [];
    let d0 = -v.s, reg = 0, entry = v.link.box ? -1 : null;
    for (let i = v.ri; i < v.route.length && d0 <= 90; i++) {
      const N = v.route[i];
      if (i > v.ri && N.box && !v.route[i - 1].box) { reg++; if (entry == null) entry = d0; }
      if (i > v.ri && !N.box && v.route[i - 1].box) reg++;
      for (const c of N.cf) {
        const din = d0 + c.si, dout = d0 + c.so;
        if (dout + ty.len < 0 || din > 90) continue;
        list.push({ c, din, dout, dc: d0 + c.s, dh: d0 + c.sh, reg: N.box && c.kind === 'x' ? reg : -1 - list.length, box: N.box && c.kind === 'x', wt: c.wt });
      }
      d0 += N.len;
    }
    const tOf = (it) => { const x = Math.max(it.dout, 0) + ty.len + 0.5; return v.v > 3 ? x / v.v : Math.sqrt((2 * x) / ty.a) + 0.4; };
    const tArr = (it) => (it.din <= 0 ? 0 : v.v > 3 ? it.din / v.v : Math.sqrt((2 * it.din) / ty.a));
    const canStop = (sg) => sg > -0.2 && sg >= (v.v * v.v) / (2 * 5) - 0.6;
    const force = v.wt > 25 && v.link.box;
    for (const it of list) {
      const { c } = it;
      if (c.y || force) continue;
      const sg = it.din >= -0.2 ? it.din - 0.4 : it.dh - 0.4, tV = tOf(it);
      if (sg < -0.2 && c.kind !== 'm') continue;
      for (const u of c.up) for (const w of u.l.veh) {
        /* 相手が自分の車体を見て止まっている・止まったまま動けないなら、こちらが先に行く（ぶつかる所は前方の確認で止まる） */
        if (!w.rset.has(c.o.id) || this.atRed(w) || w.hit === v.id || (w.wt > 3 && v.wt > 3)) continue;
        const { din, dout } = this.wPos(c, u, w);
        if (dout + w.ty.len < 0) continue;
        if (c.kind === 'm') {
          const dW = u.d - w.s;
          if (dW < 0 || !(w.commit.has(c.id) || din < 0)) continue;
          if (dW < it.dc - 2) stops.push([it.dc - dW - w.ty.len - 0.5, w.v]);
          else if (it.din > -0.2 && dW < it.dc + 3 && canStop(it.din - 0.4)) stops.push([it.din - 0.4, 0]);
        } else if (canStop(sg) && (din <= 0 || (w.commit.has(c.id) && w.v > 0.3 && din / w.v < tV + 0.3 && din < 25))) stops.push([sg, 0]);
      }
    }
    for (const it of list) {
      const { c } = it;
      if (!c.y || !v.commit.has(c.id) || c.kind === 'm' || force || it.din < -0.2) continue;
      const sg = it.din - 0.4;
      if (!canStop(sg)) continue;
      for (const u of c.up) for (const w of u.l.veh) {
        if (!w.rset.has(c.o.id) || this.atRed(w) || w.hit === v.id || (w.wt > 3 && v.wt > 3)) continue;
        const { din, dout } = this.wPos(c, u, w);
        if (din <= 0 && dout + w.ty.len > 0) stops.push([sg, 0]);
      }
    }
    for (const it of list) if (it.wt) {
      const before = list.filter((x) => x.reg === it.reg && x.din < it.din && x !== it);
      if (before.some((x) => it.din - 0.4 - ty.len < x.dout + 0.5)) it.wt = false;
    }
    const ys = list.filter((it) => it.c.y && !v.commit.has(it.c.id) && it.din > -0.2);
    let k = 0;
    while (k < ys.length) {
      const g = [ys[k]];
      let j = k + 1;
      if (ys[k].reg >= 0) while (j < ys.length && ys[j].reg === ys[k].reg && !ys[j].wt) g.push(ys[j++]);
      const first = g[0];
      let sg = first.din - 0.4;
      const firstInReg = !ys.slice(0, k).some((y) => y.reg === first.reg);
      if (first.box && firstInReg && entry != null && entry >= 0 && !first.wt) sg = Math.min(sg, entry);
      const bl = !force && g.some((it) => this.blocked(it.c, tOf(it), v, tArr(it)));
      if (bl) {
        if (canStop(sg)) { stops.push([sg, 0]); return; }
        for (const it of g) v.commit.add(it.c.id);
      } else if (sg < (v.v * v.v) / (2 * 2.5) + 3) {
        for (const it of g) v.commit.add(it.c.id);
      } else return;
      k = j;
    }
  }
  /* 相手が来るまでの時間が、自分が抜けきる時間より十分長いか（直進車を減速させない） */
  blocked(c, tV, v, tA) {
    const gapT = c.kind === 'm' ? 2.2 : 2.6;
    if (c.kind === 'm') {
      const nx = c.o.next[0];
      if (nx && v.rset.has(nx.id) && nx.veh.length) { const f = nx.veh[0]; if (f.s - f.ty.len < v.ty.len + v.ty.s0 + 1 && f.v < 3) return true; }
    }
    for (const u of c.up) for (const w of u.l.veh) {
      if (!w.rset.has(c.o.id) || this.atRed(w)) continue;
      const { din, dout } = this.wPos(c, u, w);
      if (c.kind === 'm' ? u.d - w.s < 0 : dout + w.ty.len < 0) continue;
      if (din <= 0) return true;
      if (w.v < 0.5 && din > (c.kind === 'm' ? 12 : 3)) continue;
      const vw = Math.max(w.v, 0.5);
      const tWa = din / vw;
      if (tWa > tV + gapT) continue;
      const tWc = (dout + w.ty.len + 1) / vw;
      if (w.v > 2 && (c.kind === 'm' ? tWa < tA - 1.3 : tWc < tA - 0.8)) continue;
      return true;
    }
    return false;
  }
  stats() {
    const W = Math.min(300, Math.max(this.t - (this.t0 || 0), 1));
    const n = this.exits.length;
    let stopped = 0, wait = 0;
    for (const v of this.vs) if (v.v < 1) stopped++;
    for (const e of this.net.entries) wait += e.wait.length;
    return { flow: (n / W) * 3600, delay: n ? this.exits.reduce((a, e) => a + e.d, 0) / n : 0, stopped, wait, demand: this.net.entries.reduce((a, e) => a + (e.q || 0), 0), n: this.vs.length };
  }
  /* 方向指示器。曲がる道筋の 30 m 手前から抜けるまで、車線を変えたい間と変えたあと少し */
  blink(v) {
    if (v.lcSide) return v.lcSide;
    if (v.lcFlash && this.t < v.lcFlash) return v.lat > 0 ? 'R' : v.lat < 0 ? 'L' : null;
    const x = v.cum[v.ri] + v.s;
    for (let i = v.ri; i < v.route.length; i++) {
      const N = v.route[i];
      if (v.cum[i] - x > 30) break;
      if (N.mv === 'L' || N.mv === 'R') return N.mv;
    }
    return null;
  }
}

if (typeof module !== 'undefined') module.exports = { Sim, LAYOUTS, TYPES, at, LW, LANE_NAMES };
