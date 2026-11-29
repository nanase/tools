/* 上から見た地図（4 回目）。拡大縮小・移動は道路の端より外へ出ない */
/* 路面の矢印（進行方向別通行区分）。h は進む向き、mvs は 'L'・'S'・'R'。長さ 5 m ほど */
function laneArrow(c, a, col) {
  const h = a.h, l = left(h);
  const P0 = (f, s) => ({ x: a.p.x + h.x * f + l.x * s, y: a.p.y + h.y * f + l.y * s });
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 0.34; c.lineCap = 'butt'; c.lineJoin = 'round';
  const head = (tip, d, w = 1.15, len = 1.3) => {
    const n = { x: -d.y, y: d.x };
    c.beginPath(); c.moveTo(tip.x, tip.y); c.lineTo(tip.x - d.x * len + n.x * w / 2, tip.y - d.y * len + n.y * w / 2); c.lineTo(tip.x - d.x * len - n.x * w / 2, tip.y - d.y * len - n.y * w / 2); c.closePath(); c.fill();
  };
  const S = a.mvs.includes('S');
  const base = P0(-3.2, 0), stem = P0(S ? 1.4 : -0.6, 0);
  c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(stem.x, stem.y); c.stroke();
  if (S) head(P0(2.6, 0), h);
  for (const [k, sg] of [['L', 1], ['R', -1]]) {
    if (!a.mvs.includes(k)) continue;
    const d = { x: l.x * sg, y: l.y * sg };
    const b0 = P0(-1.0, 0), q = P0(0.9, 0), b1 = P0(0.9, sg * 1.2);
    c.beginPath(); c.moveTo(b0.x, b0.y); c.quadraticCurveTo(q.x, q.y, b1.x, b1.y); c.stroke();
    head(P0(0.9, sg * 2.35), d, 1.15, 1.2);
  }
}
const CARCOL = {
  light: ['#f4f4ef', '#3d6fb6', '#c23b30', '#3b4248', '#d9a521', '#6b9a52'],
  dark: ['#e4e6e0', '#5b8fd8', '#d4574b', '#9aa3aa', '#e0b23a', '#7fb565'],
};
function cssv(name, fb) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;
}
class View {
  constructor(wrap, getSim, o = {}) {
    this.wrap = wrap;
    this.getSim = getSim;
    this.o = o;
    this.cv = document.createElement('canvas');
    this.cv.className = 'ix-map';
    wrap.prepend(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.sc = 4;
    this.cx = 0;
    this.cy = 0;
    this.ptrs = new Map();
    this.hover = null;
    this.bind();
    new ResizeObserver(() => this.size()).observe(this.cv);
    this.size();
  }
  size() {
    const r = this.cv.getBoundingClientRect();
    const d = devicePixelRatio || 1;
    if (!r.width) return;
    this.W = r.width;
    this.H = r.height;
    this.cv.width = Math.round(r.width * d);
    this.cv.height = Math.round(r.height * d);
    this.dpr = d;
    if (!this.fitted) { this.fit(); this.fitted = true; }
    this.clamp();
  }
  /* 道路の端の外が見えないように、縮小と移動を抑える */
  clamp() {
    const b = this.getSim().net.bounds;
    const bw = b[2] - b[0], bh = b[3] - b[1];
    const min = Math.max(this.W / bw, this.H / bh);
    this.sc = Math.max(min, Math.min(40, this.sc));
    const hw = this.W / 2 / this.sc, hh = this.H / 2 / this.sc;
    this.cx = Math.max(b[0] + hw, Math.min(b[2] - hw, this.cx));
    this.cy = Math.max(b[1] + hh, Math.min(b[3] - hh, this.cy));
  }
  fit() {
    const f = this.getSim().net.focus;
    this.sc = Math.min(this.W, this.H) / (2 * f);
    this.cx = 0;
    this.cy = 0;
    this.clamp();
  }
  fitAll() {
    this.sc = 0;
    this.clamp();
  }
  zoom(k, sx = this.W / 2, sy = this.H / 2) {
    const w = this.toW(sx, sy);
    this.sc = this.sc * k;
    this.clamp();
    this.cx = w.x - (sx - this.W / 2) / this.sc;
    this.cy = w.y - (sy - this.H / 2) / this.sc;
    this.clamp();
  }
  toW(sx, sy) { return { x: this.cx + (sx - this.W / 2) / this.sc, y: this.cy + (sy - this.H / 2) / this.sc }; }
  toS(x, y) { return { x: (x - this.cx) * this.sc + this.W / 2, y: (y - this.cy) * this.sc + this.H / 2 }; }
  bind() {
    const cv = this.cv;
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      const r = cv.getBoundingClientRect();
      this.ptrs.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
      this.drag = { moved: false, x: e.clientX, y: e.clientY };
      if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    cv.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      this.hover = p;
      const q = this.ptrs.get(e.pointerId);
      if (!q) return;
      if (this.ptrs.size === 2) {
        this.ptrs.set(e.pointerId, p);
        const [a, b] = [...this.ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.zoom(d / this.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
        this.pinch = d;
        this.drag.moved = true;
        return;
      }
      if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 5) this.drag.moved = true;
      if (this.drag.moved) { this.cx -= (p.x - q.x) / this.sc; this.cy -= (p.y - q.y) / this.sc; this.clamp(); cv.classList.add('pan'); }
      this.ptrs.set(e.pointerId, p);
    });
    const up = (e) => {
      const r = cv.getBoundingClientRect();
      const was = this.ptrs.size;
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size < 2) this.pinch = null;
      cv.classList.remove('pan');
      if (was === 1 && this.drag && !this.drag.moved && e.type === 'pointerup' && this.o.onTap) this.o.onTap(this.toW(e.clientX - r.left, e.clientY - r.top), this);
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => (this.hover = null));
  }
  /* 押した所に近い車線 */
  pick(w) {
    const sim = this.getSim();
    let best = null, bd = Math.max(2.2, 12 / this.sc);
    for (const L of sim.net.links) {
      for (let i = 0; i < L.pts.length - 1; i++) {
        const a = L.pts[i], b = L.pts[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((w.x - a.x) * dx + (w.y - a.y) * dy) / l2));
        const d = Math.hypot(a.x + dx * t - w.x, a.y + dy * t - w.y) - L.lv * 0.6;
        if (d < bd) { bd = d; best = { L, s: L.cum[i] + t * (L.cum[i + 1] - L.cum[i]) }; }
      }
    }
    return best;
  }
  vehAt(w) {
    const sim = this.getSim();
    for (const v of sim.vs) {
      const cx = v.fx - (v.hx * v.ty.len) / 2, cy = v.fy - (v.hy * v.ty.len) / 2;
      const u = (w.x - cx) * v.hx + (w.y - cy) * v.hy, q = -(w.x - cx) * v.hy + (w.y - cy) * v.hx;
      if (Math.abs(u) < v.ty.len / 2 + 0.6 && Math.abs(q) < v.ty.wid / 2 + 0.6) return v;
    }
    return null;
  }
  draw() {
    if (!this.W) return;
    const sim = this.getSim(), net = sim.net, c = this.ctx, d = this.dpr;
    const dark = document.documentElement.dataset.theme === 'dark';
    const col = {
      g: cssv('--ix-ground', '#dfe4d6'), r: cssv('--ix-road', '#8d9399'), m: cssv('--ix-mark', '#f6f7f2'), y: cssv('--ix-mark-y', '#e8b21e'),
      i: cssv('--ix-isle', '#b9c8a4'), dk: cssv('--ix-deck', '#9aa0a6'), sh: cssv('--ix-shadow', 'rgba(0,0,0,.22)'), e: cssv('--ix-edge', '#5d646a'),
    };
    const cars = dark ? CARCOL.dark : CARCOL.light;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.fillStyle = col.g;
    c.fillRect(0, 0, this.W, this.H);
    c.setTransform(d * this.sc, 0, 0, d * this.sc, d * (this.W / 2 - this.cx * this.sc), d * (this.H / 2 - this.cy * this.sc));
    const px = 1 / this.sc;
    const poly = (pts) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); };
    const blinkOn = Math.floor(sim.t * 3) % 2 === 0;
    const roads = (lv) => {
      c.lineCap = 'butt'; c.lineJoin = 'round';
      c.fillStyle = lv ? col.dk : col.r;
      c.strokeStyle = lv ? col.dk : col.r;
      for (const f of net.fills) if (f.lv === lv) { poly(f.pts); c.closePath(); c.fill(); }
      if (!lv) for (const g of net.rings) { c.beginPath(); c.arc(g.c.x, g.c.y, g.r1 + 0.6, 0, 7); c.fill(); }
      c.lineWidth = LW + 0.4;
      for (const L of net.links) if (L.lv === lv && L.box) { poly(L.pts); c.stroke(); }
      if (!lv) {
        for (const s of net.isles) {
          c.fillStyle = col.i; c.beginPath(); c.arc(s.c.x, s.c.y, s.r, 0, 7); c.fill();
          c.strokeStyle = col.m; c.lineWidth = Math.max(0.15, 1.2 * px); c.stroke();
        }
        c.fillStyle = col.i;
        for (const p of net.polys) { poly(p.pts); c.closePath(); c.fill(); }
      }
      for (const m of net.marks) {
        if (m.lv !== lv) continue;
        c.setLineDash(m.k === 'd' ? [3, 4.5] : m.k === 'y' ? [0.6, 0.6] : []);
        c.strokeStyle = m.k === 'cy' ? col.y : col.m;
        c.lineWidth = m.k === 'st' ? Math.max(0.45, 2.2 * px) : m.k === 'y' ? Math.max(0.35, 1.6 * px) : Math.max(0.15, (m.k === 'cy' ? 1.6 : 1.1) * px);
        poly(m.pts); c.stroke();
      }
      c.setLineDash([]);
      if (!lv) for (const a of net.arrows) laneArrow(c, a, col.m);
      if (!lv) for (const g of net.rings) { c.strokeStyle = col.m; c.lineWidth = Math.max(0.15, 1.1 * px); c.beginPath(); c.arc(g.c.x, g.c.y, g.r1 + 0.3, 0, 7); c.stroke(); }
      if (!lv) {
        /* 導流帯: 枠の中に斜めの線 */
        c.strokeStyle = col.m; c.lineWidth = 0.3;
        for (const z of net.zebras) {
          c.save(); poly(z.pts); c.closePath(); c.clip();
          const l = left(z.d), cx = z.pts[0].x, cy = z.pts[0].y;
          for (let t = -6; t < 70; t += 2.2) {
            const a0 = { x: cx + z.d.x * t, y: cy + z.d.y * t };
            c.beginPath(); c.moveTo(a0.x - l.x * 5, a0.y - l.y * 5); c.lineTo(a0.x + z.d.x * 5 + l.x * 5, a0.y + z.d.y * 5 + l.y * 5); c.stroke();
          }
          c.restore();
        }
        /* 右折待ちの場所 */
        c.setLineDash([1.2, 1.2]); c.lineWidth = 0.2;
        for (const w of net.waits) { poly(w.pts); c.stroke(); }
        c.setLineDash([]);
      }
    };
    const vehs = (lv) => {
      for (const v of sim.vs) {
        if (v.link.lv !== lv) continue;
        const L = Math.max(v.ty.len, 3 * px), W = Math.max(v.ty.wid, 2 * px);
        const k = sim.alpha ?? 1, ix = v.px + (v.fx - v.px) * k, iy = v.py + (v.fy - v.py) * k;
        const ihx = v.phx + (v.hx - v.phx) * k, ihy = v.phy + (v.hy - v.phy) * k;
        c.save();
        c.translate(ix, iy);
        c.rotate(Math.atan2(ihy, ihx));
        if (v.type === 'bus') {
          c.fillStyle = dark ? '#d58a2c' : '#e2902a';
          c.beginPath(); c.roundRect(-L, -W / 2, L, W, 0.35); c.fill();
          c.fillStyle = dark ? '#3a3f44' : '#3b4248';
          c.fillRect(-L + 0.8, -W / 2 + 0.3, L - 1.6, 0.32); c.fillRect(-L + 0.8, W / 2 - 0.62, L - 1.6, 0.32);
          c.fillRect(-0.55, -W / 2 + 0.3, 0.35, W - 0.6);
        } else if (v.type === 'bike') {
          c.fillStyle = dark ? '#c9cdc6' : '#22272b';
          c.fillRect(-L, -W / 2, L, W);
          c.fillStyle = dark ? '#5b8fd8' : '#c23b30';
          c.beginPath(); c.arc(-L * 0.5, 0, Math.max(0.42, 1.2 * px), 0, 7); c.fill();
        } else {
          c.fillStyle = cars[v.col];
          c.beginPath(); c.roundRect(-L, -W / 2, L, W, 0.5); c.fill();
          c.strokeStyle = dark ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.35)'; c.lineWidth = Math.max(0.1, 0.8 * px); c.stroke();
          c.fillStyle = dark ? 'rgba(0,0,0,.45)' : 'rgba(30,40,50,.42)';
          c.fillRect(-L * 0.42, -W / 2 + 0.25, L * 0.22, W - 0.5);
        }
        if (v.acc < -0.9 || v.v < 0.3) { c.fillStyle = '#ff3b30'; c.fillRect(-L - 0.05, -W / 2 + 0.1, 0.35, 0.42); c.fillRect(-L - 0.05, W / 2 - 0.52, 0.35, 0.42); }
        /* 方向指示器 */
        const side = sim.blink(v);
        if (side && blinkOn) {
          const y = side === 'L' ? -W / 2 : W / 2 - 0.5;
          const s = Math.max(0.5, 2.4 * px);
          c.fillStyle = '#ffb020';
          c.fillRect(-0.1 - s * 0.5, y + (side === 'L' ? -s * 0.25 : 0.5 - s * 0.75), s, s);
          c.fillRect(-L - s * 0.5 + 0.1, y + (side === 'L' ? -s * 0.25 : 0.5 - s * 0.75), s, s);
        }
        c.restore();
      }
    };
    roads(0);
    for (const s of net.signs) {
      c.fillStyle = '#d0342c'; c.strokeStyle = '#fff'; c.lineWidth = Math.max(0.15, 1 * px);
      const r = Math.max(1.0, 5 * px);
      c.beginPath(); c.moveTo(s.p.x - r, s.p.y - r * 0.6); c.lineTo(s.p.x + r, s.p.y - r * 0.6); c.lineTo(s.p.x, s.p.y + r); c.closePath(); c.fill(); c.stroke();
    }
    vehs(0);
    if (net.links.some((L) => L.lv === 1)) {
      c.fillStyle = col.sh;
      if (net.deck) { const k = net.deck; c.fillRect(k.x0 + 1.6, k.y0, k.x1 - k.x0, k.y1 - k.y0); c.fillStyle = col.e; c.fillRect(k.x0 - 0.4, k.y0, k.x1 - k.x0 + 0.8, k.y1 - k.y0); }
      for (const f of net.fills) if (f.lv === 1 && !net.deck) { c.save(); c.translate(1.4, 1.4); poly(f.pts); c.closePath(); c.fill(); c.restore(); }
      roads(1);
      vehs(1);
    }
    /* 信号: 3 灯（運転席から見て左から青・黄・赤）。右折矢印のある信号は下に矢印の灯 */
    for (const h of net.heads) {
      const st = sim.sigOf(h.j, h.arm, false), ar = sim.sigOf(h.j, h.arm, true) === 'a';
      const hasArrow = !!(net.juncs[h.j].signal && net.juncs[h.j].signal.arrow);
      const k = Math.max(1, 5 * px);
      const l = left(h.d);
      c.save();
      c.translate(h.p.x, h.p.y);
      c.rotate(Math.atan2(l.y, l.x) + Math.PI);
      c.fillStyle = dark ? '#0d1012' : '#1d2226';
      c.beginPath(); c.roundRect(-1.9 * k, -0.7 * k, 3.8 * k, 1.4 * k, 0.5 * k); c.fill();
      const off = dark ? '#2a3035' : '#3a4147';
      [['g', '#2fbf8a'], ['y', '#f2b41b'], ['r', '#e8392e']].forEach(([s, cl], i) => {
        c.fillStyle = st === s ? cl : off;
        c.beginPath(); c.arc((i - 1) * 1.2 * k, 0, 0.48 * k, 0, 7); c.fill();
      });
      if (hasArrow) {
        /* 矢印の灯は運転席から見て下（手前）。図では停止線の側 */
        c.fillStyle = dark ? '#0d1012' : '#1d2226';
        c.beginPath(); c.roundRect(0.6 * k, 0.6 * k, 1.2 * k, 1.2 * k, 0.3 * k); c.fill();
        c.strokeStyle = ar ? '#2fbf8a' : off; c.lineWidth = 0.22 * k; c.lineCap = 'round';
        /* 右向きの矢印（運転席から見て右 = 図の -x 側の反対） */
        const cx = 1.2 * k, cy = 1.2 * k;
        c.beginPath(); c.moveTo(cx - 0.35 * k, cy); c.lineTo(cx + 0.35 * k, cy); c.moveTo(cx + 0.1 * k, cy - 0.25 * k); c.lineTo(cx + 0.35 * k, cy); c.lineTo(cx + 0.1 * k, cy + 0.25 * k); c.stroke();
        c.lineCap = 'butt';
      }
      c.restore();
    }
    /* 手で置くときの影 */
    if (this.o.ghost && this.hover && !this.ptrs.size) {
      const type = this.o.ghost();
      if (type) {
        const w = this.toW(this.hover.x, this.hover.y);
        const hit = this.vehAt(w);
        if (hit) {
          c.strokeStyle = '#e8392e'; c.lineWidth = Math.max(0.25, 2 * px);
          c.beginPath(); c.arc(hit.fx - hit.hx * hit.ty.len / 2, hit.fy - hit.hy * hit.ty.len / 2, hit.ty.len / 2 + 1, 0, 7); c.stroke();
          this.cv.style.cursor = 'pointer';
        } else {
          const pk = this.pick(w);
          this.cv.style.cursor = pk ? 'copy' : '';
          if (pk) {
            const ty = TYPES[type];
            const p = at(pk.L, pk.s + ty.len / 2);
            c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(p.h.y, p.h.x));
            c.strokeStyle = dark ? '#fff' : '#15191c'; c.lineWidth = Math.max(0.2, 1.5 * px); c.setLineDash([0.6, 0.5]);
            c.strokeRect(-ty.len, -ty.wid / 2, ty.len, ty.wid);
            c.restore(); c.setLineDash([]);
          }
        }
      }
    } else if (this.o.ghost) this.cv.style.cursor = '';
    /* 縮尺と北 */
    c.setTransform(d, 0, 0, d, 0, 0);
    const ink = dark ? '#e6e8e4' : '#15191c';
    const mpp = 1 / this.sc;
    const nice = [5, 10, 20, 50, 100, 200, 500].find((m) => m / mpp >= 60) || 500;
    const wpx = nice / mpp;
    const y0 = this.H - 12;
    c.strokeStyle = ink; c.lineWidth = 2;
    c.beginPath(); c.moveTo(12, y0); c.lineTo(12 + wpx, y0); c.moveTo(12, y0 - 5); c.lineTo(12, y0 + 5); c.moveTo(12 + wpx, y0 - 5); c.lineTo(12 + wpx, y0 + 5); c.stroke();
    c.fillStyle = ink; c.font = '600 12px system-ui,sans-serif'; c.textBaseline = 'alphabetic';
    c.fillText(`${nice} m`, 18 + wpx, y0 + 4);
    const nx = 22, ny = y0 - 30;
    c.beginPath(); c.moveTo(nx, ny - 9); c.lineTo(nx + 5, ny + 3); c.lineTo(nx, ny); c.lineTo(nx - 5, ny + 3); c.closePath(); c.fill();
    c.font = '700 11px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('北', nx, ny - 12); c.textAlign = 'left';
  }
}
