/**
 * 1 段目の図: 電波が届くまでの時間を測る。
 * 上の空では、衛星が作ったマスが電波で受信機へ進む。届くと空が縮み、下に 2 本の並びが現れる。
 * 受信機の並びを動かして届いた並びに重ねると、届いたマスが何時に作られたかが分かる
 */
import { CELL, chip, clock, sec } from './code';
import { box, dial, type G, type Ink, NIGHT, night, receiver, satellite, tag, text } from './parts';

export interface TimeView {
  /** 電波が届くまでの時間 [ms] */
  tau: number;
  /** 12:00:00 からの、2 つの時計の時刻 [ms] */
  now: number;
  /** 受信機の並びを動かした量 [ms] */
  shift: number;
  /** 届いた後に、空が縮んで 2 本の並びが現れる割合。0〜1 */
  open: number;
  /** 並びをつかんでいる */
  held: boolean;
  /** 案内の矢印を揺らす時計 [秒] */
  t: number;
}

export const ease = (v: number): number => {
  const u = Math.max(0, Math.min(1, v));
  return u * u * (3 - 2 * u);
};
/** 動かした量が、届くまでの時間に合ったか */
export const matched = (v: { tau: number; shift: number }): boolean => Math.abs(v.shift - v.tau) < 0.05;

/** スマートフォンの幅と、時計を地面に置く幅 */
const PHONE = 620;
const WIDE = 1040;
const skyH = (w: number): number => (w < WIDE ? 256 : 206);
/** 2 本の並びが出ているときの、図の高さ */
export const timeH = (w: number): number => skyH(w) + (w < PHONE ? 250 : 226);

/** 下の 2 本の並びの置き方 */
export interface Rows {
  /** 左端の x と、1 ms の長さ [px] */
  x0: number;
  k: number;
  /** 左端と右端の時刻 [ms] */
  t0: number;
  t1: number;
  /** 届いた並び・受信機の並びの上端と、マスの高さ */
  y1: number;
  y2: number;
  h: number;
}
export function rowsOf(w: number): Rows {
  const n = w < PHONE,
    t0 = n ? -35 : -55,
    span = n ? 125 : 160,
    x0 = n ? 10 : 24,
    s = skyH(w);
  return {
    x0,
    t0,
    t1: t0 + span,
    k: (w - 2 * x0) / span,
    y1: s + (n ? 48 : 38),
    y2: s + (n ? 126 : 112),
    h: n ? 34 : 36,
  };
}

/** 1 マス。空でも下の並びでも、配色によらず同じ色と模様にする */
function cell(g: G, c: Ink, x: number, y: number, w: number, h: number, k: number, key: boolean, done: boolean): void {
  const one = chip(k) === 1,
    fill = key ? NIGHT.key : one ? (done ? NIGHT.ok : NIGHT.ink) : NIGHT.paper,
    edge = key ? NIGHT.keyEdge : done ? NIGHT.ok : NIGHT.edge;
  box(g, x + 1, y, w - 2, h, 3, fill, edge, key ? 2 : 1.2);
  const font = `700 ${w > 22 ? 16 : 11}px ${c.mono}`;
  text(g, one ? '1' : '0', x + w / 2, y + h / 2 + 1, font, key || !one ? NIGHT.ink : '#fff', 'center');
}

/** 描く間に何度も使う値 */
interface Ctx {
  g: G;
  c: Ink;
  w: number;
  r: Rows;
  v: TimeView;
  /** スマートフォンの幅 */
  n: boolean;
  /** 今の時刻。届いたら止める */
  ms: number;
  there: boolean;
  done: boolean;
  /** ms の時点で作っているマス */
  made: number;
  font: (size: number, weight?: number) => string;
}

export function drawTime(g: G, w: number, h: number, c: Ink, v: TimeView): void {
  const n = w < PHONE,
    ms = Math.min(v.now, v.tau),
    there = v.now >= v.tau,
    x: Ctx = {
      g,
      c,
      w,
      r: rowsOf(w),
      v,
      n,
      ms,
      there,
      done: there && matched(v),
      made: Math.floor(ms / CELL),
      font: (size, weight = 600) => `${weight} ${n ? size - 1.5 : size}px ${c.sans}`,
    },
    s = h + (skyH(w) - h) * ease(v.open);
  g.save();
  g.beginPath();
  g.rect(0, 0, w, s);
  g.clip();
  drawSky(x, s);
  g.restore();
  if (v.open <= 0) return;
  g.save();
  g.beginPath();
  g.rect(0, s, w, h - s);
  g.clip();
  drawRows(x);
  g.restore();
}

/** 高さ s の空。先に送ったマスほど左の受信機に近いので、下の並びと同じ向きになる */
function drawSky(x: Ctx, s: number): void {
  const { g, c, w, v, n, ms, done, there, made } = x,
    { tau } = v,
    { k } = x.r,
    ground = w < WIDE,
    o = ease(v.open),
    far = tau * k;
  night(g, w, s, ground ? 74 : 40);
  /* 受信機と衛星の位置。届くと、電波の道は寝る */
  const rx = ground ? (n ? 26 : 60) : 236,
    ry = ground ? s - 98 : s - 66,
    steep = n ? 0.95 : ground ? 0.55 : 0.42,
    a = steep + ((ground ? 0.2 : 0.13) - steep) * o,
    start = n ? 24 : 28,
    reach = start + far + (n ? 24 : 40),
    sx = rx + reach * Math.cos(a),
    sy = ry - reach * Math.sin(a),
    cw = CELL * k,
    ch = n ? 22 : 28;
  g.save();
  g.translate(rx, ry);
  g.rotate(-a);
  g.strokeStyle = 'rgb(255 255 255 / .33)';
  g.lineWidth = 1.5;
  g.setLineDash([4, 6]);
  g.beginPath();
  g.moveTo(start, 0);
  g.lineTo(start + far, 0);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.rect(start, -ch, far, 2 * ch);
  g.clip();
  for (let q = Math.floor((ms - tau) / CELL); q * CELL <= ms; q++) {
    g.globalAlpha = q === 0 ? 1 : 0.82;
    cell(g, c, start + (tau - ms + q * CELL) * k, -ch / 2, cw, ch, q, q === 0, done);
  }
  g.restore();
  receiver(g, rx, ry + 2, n ? 0.95 : 1.15);
  satellite(g, sx, sy, n ? 0.72 : 1);
  if (!n)
    text(
      g,
      '約 60 倍のスロー再生（文字盤は 1 周 0.1 秒）',
      ground ? 12 : 20,
      20,
      `600 12.5px ${c.sans}`,
      NIGHT.label,
    );

  /* 時計と、その時刻に作っているマス。衛星と受信機で同じになる */
  const born = v.now >= 0 && v.now < CELL,
    bw = n ? 176 : 206,
    side = n ? 0 : o,
    bx = ground ? Math.min(w - bw - 6, sx - bw / 2 + (bw / 2 + 46) * side) : sx + 48,
    by = ground ? Math.max(n ? 8 : 6, sy - 88 + 61 * side) : sy - 27,
    qx = ground ? 8 : 14,
    qy = ground ? s - 62 : ry - 28,
    badge = (px: number, py: number, name: string, since: number | null, lit: boolean): void => {
      box(g, px, py, bw, 54, 9, NIGHT.paper, lit ? NIGHT.key : '#aeb6bc', lit ? 3 : 1.5);
      if (!n) dial(g, px + 25, py + 27, 18, ms, since);
      const p = px + (n ? 9 : 50);
      text(g, name, p, py + 16, `600 12.5px ${c.sans}`, '#48505a');
      text(g, clock(ms), p, py + 37, `700 14.5px ${c.mono}`, NIGHT.ink);
      cell(g, c, px + bw - 38, py + 11, 32, 32, made, made === 0, false);
    };
  badge(bx, by, '衛星の時計', null, born);
  badge(qx, qy, '受信機の時計', there ? 0 : null, born || (there && !done));

  if (born) {
    /* 2 つの時計を線で結ぶ */
    const s1 = '同じ時刻に同じマス',
      font = x.font(15, 700);
    g.font = font;
    const half = g.measureText(s1).width / 2 + 12,
      mx = n ? Math.min(w - half - 8, w * 0.72) : ground ? bx + bw - 14 : (qx + bw + bx) / 2 - 40,
      my = ground ? s - 36 : by - 34,
      up = Math.min(mx + half - 14, bx + bw - 14);
    g.strokeStyle = NIGHT.key;
    g.lineWidth = 2;
    g.beginPath();
    if (ground) {
      g.moveTo(qx + bw, my);
      g.lineTo(up, my);
      g.lineTo(up, by + 54);
    } else {
      g.moveTo(bx + 20, by);
      g.lineTo(bx + 20, my);
      g.lineTo(qx + 110, my);
      g.lineTo(qx + 110, qy);
    }
    g.stroke();
    const o2 = { fill: NIGHT.note, ink: NIGHT.noteInk, stroke: NIGHT.key, lo: 0, hi: w, pad: 12, h: 28 };
    tag(g, s1, mx, my, font, o2);
  } else if (v.now >= CELL) {
    /* 12:00:00.000 のマスに付ける札。送った時刻は、並びが重なるまで分からない */
    const u = start + (tau - ms + CELL / 2) * k,
      px = rx + u * Math.cos(a),
      py = ry - u * Math.sin(a),
      str = done ? `${clock(0)} に送られた` : '送った時刻 ？',
      beside = n && o < 0.5,
      font = x.font(13.5, 700),
      lift = ch / 2 + (n && done ? 46 : 28);
    g.font = font;
    const half = g.measureText(str).width / 2 + 9;
    tag(g, str, beside ? px + 20 + half : px, beside ? py : Math.max(ground ? 14 : 38, py - lift), font, {
      fill: NIGHT.note,
      ink: NIGHT.noteInk,
      stroke: NIGHT.key,
      lo: ground ? 6 : rx - 18,
      hi: (ground ? w : bx) - 6,
      pad: 9,
      h: 23,
    });
  }
}

/** 下の 2 本の並び。横は受信機の時計。まだ届いていないマスと、まだ作っていないマスは描かない */
function drawRows(x: Ctx): void {
  const { g, c, r, v, n, ms, done, there, made } = x,
    { tau, shift } = v,
    X = (t: number): number => r.x0 + (t - r.t0) * r.k,
    end = X(r.t1),
    cw = CELL * r.k,
    mid = (t: number): number => X(t + CELL / 2),
    head = x.font(15, 700),
    small = `600 ${n ? 10.5 : 13}px ${c.mono}`,
    label = { fill: c.key, ink: c.dark ? NIGHT.ink : '#fff', lo: r.x0, hi: end },
    strip = (y: number, by: number, last: number, key: boolean): void => {
      g.save();
      g.beginPath();
      g.rect(r.x0, y - 3, end - r.x0, r.h + 6);
      g.clip();
      for (let q = Math.floor((r.t0 - by) / CELL); q <= last && q * CELL + by < r.t1; q++)
        cell(g, c, X(q * CELL + by), y, cw, r.h, q, key && q === 0, done);
      g.restore();
    };
  text(g, '衛星から届いた並び', r.x0, r.y1 - 15, head, c.ink);
  strip(r.y1, tau, 0, true);
  const own = '受信機が作った並び';
  text(g, own, r.x0, r.y2 - 15, head, c.ink);
  text(g, '下の数字は作った時刻', r.x0 + g.measureText(own).width + 8, r.y2 - 14, x.font(12.5), c.sub);
  strip(r.y2, shift, made, done);

  /* 上下のマスが同じ所 */
  g.fillStyle = c.ok;
  for (let t = r.t0; t < Math.min(tau, shift + made * CELL) + CELL; t += 0.5)
    if (chip(Math.floor((t - tau) / CELL)) === chip(Math.floor((t - shift) / CELL)))
      g.fillRect(X(t), r.y1 + r.h + 4, 0.5 * r.k + 0.3, 5);

  /* 受信機が作った時刻。マスと一緒に動く */
  const under = r.y2 + r.h;
  g.strokeStyle = c.sub;
  g.lineWidth = 1.4;
  for (let q = 0; q <= made && q * CELL + shift < r.t1; q += 4) {
    const px = X(q * CELL + shift);
    if (px > end - 20 || (done && Math.abs(px - mid(shift)) < (n ? 110 : 125))) continue;
    g.beginPath();
    g.moveTo(px, under + 1);
    g.lineTo(px, under + 6);
    g.stroke();
    text(g, q ? sec(q * CELL).slice(1) : clock(0), px, under + 14, small, c.sub, 'center');
  }
  tag(
    g,
    done ? `${clock(0)} に送られたマス` : `${clock(tau)} に届いたマス`,
    mid(tau),
    r.y1 - 15,
    x.font(13, 700),
    label,
  );
  if (done) tag(g, `${clock(0)} に作ったマス`, mid(shift), under + 15, x.font(13, 700), label);
  if (there && v.open >= 1 && shift < 0.5 && !v.held) guide(x, end, r.y2 - 15);
  axis(x, X, end);
}

/** 受信機の並びの右端に出す、動かす向きの案内 */
function guide(x: Ctx, end: number, y: number): void {
  const { g, c, n, v } = x,
    half = n ? 48 : 62,
    at = end - half,
    d = Math.sin(v.t * 3) * 3,
    tip = at + half - 18 + d;
  box(g, at - half, y - 11, 2 * half, 22, 11, c.ink);
  text(g, '右へ動かす', at - 7, y + 1, x.font(13.5, 700), c.surface, 'center');
  g.fillStyle = c.surface;
  g.beginPath();
  g.moveTo(tip, y - 5);
  g.lineTo(tip + 8, y);
  g.lineTo(tip, y + 5);
  g.fill();
}

/** 受信機の時計の目盛り。並びが重なったら、動かした量を矢印で示す */
function axis(x: Ctx, X: (t: number) => number, end: number): void {
  const { g, c, r, v, n, ms, done } = x,
    y = r.y2 + r.h + (n ? 48 : 44),
    under = r.y2 + r.h,
    size = n ? 10.5 : 13;
  g.strokeStyle = c.sub;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(r.x0, y);
  g.lineTo(end, y);
  for (let m = Math.ceil(r.t0 / 10) * 10; m <= r.t1; m += 10) {
    g.moveTo(X(m), y);
    g.lineTo(X(m), y + (m % 50 ? 5 : 9));
  }
  g.stroke();
  const cur = X(ms);
  g.strokeStyle = c.key;
  g.lineWidth = 2;
  g.setLineDash([3, 4]);
  g.beginPath();
  g.moveTo(cur, r.y1 + r.h + 4);
  g.lineTo(cur, r.y2 - 27);
  g.moveTo(cur, under + 23);
  g.lineTo(cur, y + 9);
  g.stroke();
  g.setLineDash([]);
  if (Math.abs(X(0) - cur) > (n ? 82 : 104))
    text(g, clock(0), X(0), y + 18, `600 ${size}px ${c.mono}`, c.sub, 'center');
  text(g, clock(ms), Math.min(cur, end - (n ? 38 : 50)), y + 18, `700 ${size}px ${c.mono}`, c.key, 'center');
  text(g, '受信機の時計', n ? r.x0 : end, n ? y + 33 : y - 10, x.font(12.5), c.sub, n ? 'left' : 'right');
  if (!done) return;
  const to = X(v.shift),
    ay = y - 10,
    str = `${sec(v.shift)} 秒`,
    font = x.font(15, 700);
  g.strokeStyle = c.key;
  g.fillStyle = c.key;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(X(0), ay);
  g.lineTo(to - 8, ay);
  g.stroke();
  g.beginPath();
  g.moveTo(to, ay);
  g.lineTo(to - 10, ay - 7);
  g.lineTo(to - 10, ay + 7);
  g.fill();
  const tail = Math.min(to, to + (CELL / 2) * r.k - (n ? 90 : 100));
  tag(g, str, (X(0) + tail) / 2, ay, font, { fill: c.surface, ink: c.key, lo: r.x0, hi: end, pad: 6, h: 20 });
}
