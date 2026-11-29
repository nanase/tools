/* 交差点のカードの図柄の案。viewBox 0 0 120 48、t [s]。クラスは site.css の .ic と同じ。動きはコマ送り（12 コマ/s） */
const r1 = (v) => Math.round(v * 10) / 10;
const P = (c, d) => `<path class="${c}" d="${d}"/>`;
const FPS = 12;
const fr = (t) => Math.floor(t * FPS + 1e-9) / FPS;
const mod = (a, n) => ((a % n) + n) % n;
/* 車: 中心 (x, y)、向き (ux, uy)、長さ L、幅 W */
const car = (cls, x, y, ux, uy, L = 6, W = 3.4) => {
  const hx = L / 2, hy = W / 2, vx = -uy, vy = ux;
  const p = [[hx, hy], [hx, -hy], [-hx, -hy], [-hx, hy]].map(([a, b]) => `${r1(x + ux * a + vx * b)} ${r1(y + uy * a + vy * b)}`);
  return P(cls, `M${p[0]}L${p[1]}L${p[2]}L${p[3]}Z`);
};
/* 1 車線の列。s は進む向きの位置で、長さ Lw で一周する。赤のあいだは停止線 stop の手前で止まり、前が空くまで動かない */
function lane(n, Lw, v, stop, green, t, per, off = 0, warm = 4) {
  let s = Array.from({ length: n }, (_, i) => (i * Lw) / n + off);
  const dt = 1 / FPS;
  const steps = Math.round((mod(fr(t), per) + per * warm) * FPS);
  for (let k = 0; k < steps; k++) {
    const g = green(mod(k * dt, per));
    const ns = s.slice();
    for (let i = n - 1; i >= 0; i--) {
      const lead = i === n - 1 ? ns[0] + Lw : ns[i + 1];
      let x = s[i] + v * dt;
      if (lead - s[i] < 11) x = s[i];
      x = Math.min(x, lead - 9);
      if (!g && s[i] <= stop - 3.5 + 1e-6 && x > stop - 3.5) x = stop - 3.5;
      ns[i] = Math.max(s[i], x);
    }
    s = ns;
    if (s[n - 1] >= Lw) s = [s[n - 1] - Lw, ...s.slice(0, n - 1)];
  }
  return s;
}
function arcPts(cx, cy, R, g0, g1) {
  const o = [];
  const n = Math.max(2, Math.ceil(Math.abs(g1 - g0) * R / 1.5));
  for (let i = 0; i <= n; i++) { const g = g0 + ((g1 - g0) * i) / n; o.push([cx + R * Math.cos(g), cy + R * Math.sin(g)]); }
  return o;
}
/* 折れ線に沿った位置 u（0〜1）の点と向き */
function along(pts, u) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1], s = u * L;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const a = pts[i - 1], b = pts[i], d = cum[i] - cum[i - 1] || 1, k = (s - cum[i - 1]) / d;
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, ux: (b[0] - a[0]) / d, uy: (b[1] - a[1]) / d };
}

const ARTS = {
  /* 案 A: 信号のある十字路。横の流れと縦の流れが交互に進み、止まった側の停止線に赤い点 */
  A: {
    name: '信号の十字路',
    loop: 6,
    art(t) {
      let s = P('c', 'M0 15H51M69 15H120M0 33H51M69 33H120M51 0V15M69 0V15M51 33V48M69 33V48');
      s += P('c t', 'M0 24H45M75 24H120M60 0V9M60 39V48');
      s += P('c', 'M48 15V24M72 24V33M60 12H69M51 36H60');
      /* 横が青 0〜2 秒、縦が青 3〜5 秒。あいだの 1 秒で交差点の中の車が抜ける */
      const hg = (x) => x < 2, vg = (x) => x >= 3 && x < 5;
      const ph = mod(fr(t), 6);
      const eb = lane(5, 150, 30, 48 + 15, hg, t, 6);
      for (const x of eb) if (x - 15 > -5 && x - 15 < 125) s += car('fa', x - 15, 19.5, 1, 0);
      const wb = lane(5, 150, 30, 135 - 72, hg, t, 6, 17);
      for (const x of wb) { const X = 135 - x; if (X > -5 && X < 125) s += car('fa', X, 28.5, -1, 0); }
      const sb = lane(4, 80, 30, 24 + 12, vg, t, 6);
      for (const y of sb) { const Y = y - 24; if (Y > -5 && Y < 53) s += car('fb', 64.5, Y, 0, 1); }
      const nb = lane(4, 80, 30, 72 - 36, vg, t, 6, 14);
      for (const y of nb) { const Y = 72 - y; if (Y > -5 && Y < 53) s += car('fb', 55.5, Y, 0, -1); }
      const dot = (x, y) => P('fr', `M${x - 1.6} ${y}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0Z`);
      if (!hg(ph)) s += dot(45, 12) + dot(75, 36);
      if (!vg(ph)) s += dot(72, 9) + dot(48, 39);
      return s;
    },
  },
  /* 案 B: ラウンドアバウト。左から来た車は上を、右から来た車は下を時計回りに回って抜ける */
  B: {
    name: 'ラウンドアバウト',
    loop: 4,
    art(t) {
      const cx = 60, cy = 24, Ro = 15, a = Math.asin(6 / Ro), b2 = Math.asin(6 / Ro);
      let s = '';
      const arcD = (g0, g1) => { const p = arcPts(cx, cy, Ro, g0, g1); return `M${p.map((q) => `${r1(q[0])} ${r1(q[1])}`).join('L')}`; };
      const H = Math.PI / 2;
      s += P('c', arcD(a, H - b2) + arcD(H + b2, Math.PI - a) + arcD(Math.PI + a, 3 * H - b2) + arcD(3 * H + b2, 2 * Math.PI - a));
      const xo = Ro * Math.cos(a), yo = Ro * Math.cos(b2);
      s += P('c', `M0 18H${r1(cx - xo)}M0 30H${r1(cx - xo)}M${r1(cx + xo)} 18H120M${r1(cx + xo)} 30H120`);
      s += P('c', `M54 0V${r1(cy - yo)}M66 0V${r1(cy - yo)}M54 ${r1(cy + yo)}V48M66 ${r1(cy + yo)}V48`);
      s += P('c', `M${cx - 6.5} ${cy}a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0Z`);
      s += P('c t', 'M0 24H36M84 24H120');
      const R = 10.6, e = 0.5;
      const we = [[-8, 21]].concat([[cx - 20, 21]], arcPts(cx, cy, R, Math.PI + e, 2 * Math.PI - e), [[cx + 20, 21], [128, 21]]);
      const ew = [[128, 27]].concat([[cx + 20, 27]], arcPts(cx, cy, R, e, Math.PI - e), [[cx - 20, 27], [-8, 27]]);
      const tt = fr(t);
      for (let i = 0; i < 3; i++) {
        const p = along(we, mod(tt / 4 + i / 3, 1));
        s += car('fa', p.x, p.y, p.ux, p.uy, 5.4, 3.2);
        const q = along(ew, mod(tt / 4 + i / 3 + 0.17, 1));
        s += car('fb', q.x, q.y, q.ux, q.uy, 5.4, 3.2);
      }
      return s;
    },
  },
  /* 案 C: インターチェンジ。縦の高速道路が横の一般道をまたぎ、両脇に出入りの道 */
  C: {
    name: 'インターチェンジ',
    loop: 4,
    art(t) {
      let s = P('c', 'M51 0V48M69 0V48');
      s += P('c t', 'M60 0V48');
      s += P('c', 'M0 19H47M73 19H120M0 29H47M73 29H120');
      s += P('c', 'M69 2C76 4 86 9 88 19M88 29C86 39 76 44 69 46M51 46C44 44 34 39 32 29M32 19C34 9 44 4 51 2');
      const tt = fr(t);
      for (let i = 0; i < 3; i++) {
        const y1 = mod(tt * 18 + i * 24, 72) - 12;
        s += car('fb', 64.5, y1, 0, 1, 5.4, 3.2);
        const y2 = 60 - mod(tt * 18 + i * 24 + 9, 72);
        s += car('fb', 55.5, y2, 0, -1, 5.4, 3.2);
      }
      for (let i = 0; i < 2; i++) {
        const x1 = mod(tt * 30 + i * 60, 120);
        if (x1 < 46 || x1 > 74) s += car('fa', x1, 21.5, 1, 0, 5.4, 3.2);
        const x2 = 120 - mod(tt * 30 + i * 60 + 25, 120);
        if (x2 < 46 || x2 > 74) s += car('fa', x2, 26.5, -1, 0, 5.4, 3.2);
      }
      /* 出口を下りる車 */
      const ramp = [[66, 1]].concat(Array.from({ length: 13 }, (_, k) => {
        const u = k / 12, v = 1 - u;
        return [v * v * v * 69 + 3 * v * v * u * 76 + 3 * v * u * u * 86 + u * u * u * 88, v * v * v * 2 + 3 * v * v * u * 4 + 3 * v * u * u * 9 + u * u * u * 19];
      }), [[88, 21.5], [122, 21.5]]);
      const p = along(ramp, mod(tt / 4, 1));
      s += car('fa', p.x, p.y, p.ux, p.uy, 5.4, 3.2);
      return s;
    },
  },
  /* 案 D: 一時停止の T字路。下の道の車が止まって待ち、流れの切れ目で左へ入る */
  D: {
    name: 'T字路で待つ',
    loop: 4,
    art(t) {
      let s = P('c', 'M0 12H120M0 30H54M66 30H120M54 30V48M66 30V48');
      s += P('c t', 'M0 21H120M60 36V48');
      s += P('c', 'M54 33H60');
      const tt = mod(fr(t), 4);
      for (let i = 0; i < 2; i++) {
        const x1 = mod(tt * 30 + i * 60 + 10, 120) - 4;
        s += car('fa', x1, 16.5, 1, 0);
        const x2 = mod(-tt * 30 + i * 60 + 75, 120);
        s += car('fa', x2, 25.5, -1, 0);
      }
      /* 待つ車と、その後ろに来る車 */
      if (tt < 2) s += car('fb', 57, 37, 0, -1);
      else {
        const pth = [[57, 37], [57, 32]].concat(arcPts(50.5, 32, 6.5, 0, -Math.PI / 2).slice(1), [[-10, 25.5]]);
        const p = along(pth, ((tt - 2) / 2) ** 2);
        s += car('fb', p.x, p.y, p.ux, p.uy);
        const y = 37 + (4 - tt) * 9;
        if (y < 52) s += car('fb', 57, y, 0, -1);
      }
      return s;
    },
  },
};
const DESC = {
  A: '十字路を上から · 横と縦の車が信号で交互に進み、待つ側の停止線に赤い点 · 1 回目から、あいだに全赤の 1 秒を入れて交差点の中で車が重ならないように直した',
  B: 'ラウンドアバウトを上から · 左右から来た車が島の周りを時計回りに回って抜ける',
  C: 'ダイヤモンド型のインターチェンジ · 高速道路が一般道をまたぎ、右上の出口を車が下りる',
  D: '一時停止の T字路 · 下の道の車が止まって待ち、流れの切れ目で左へ入る',
};
if (typeof module !== 'undefined') module.exports = { ARTS };
