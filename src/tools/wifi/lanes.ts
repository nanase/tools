/** 時間の図。端末ごとの行に、残りの数の減り方（階段）・中断（斜線）・送信・確認応答を並べる */
import { f1 } from '@lib/gfx/iso';
import type { Mac } from './mac';

export interface Row {
  name: string;
  hue: string;
}
export interface LaneBox {
  /** 図の左端と幅 [px] */
  x: number;
  w: number;
  /** 1 行目の上端と、行の高さ・間 [px] */
  y: number;
  h: number;
  gap: number;
  /** 幅に入る時間 [µs] と、「現在」の位置（幅に対する割合） */
  span: number;
  now: number;
  /** 「現在」の線を、1 行目の上へ出す長さ [px] */
  head: number;
}
/** 残りの数を高さ（0〜1）にする。大きい数も差が残るように、上ほど詰める */
export const tall = (n: number): number => (n + 0.4) / (n + 13);
/** 端末ごとの行。右端に寄せた「現在」の線より左が、過ぎた時間 */
export function lanes(m: Mac, rows: readonly Row[], b: LaneBox): string {
  const t = m.t,
    k = b.w / b.span,
    X = (v: number): number => Math.max(b.x, b.x + b.w * b.now + (v - t) * k),
    left = t - b.span * b.now,
    H = (n: number): number => b.h * 0.95 * tall(n);
  let s =
    '<pattern id="wi-l-hp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="wi-l-hs" d="M0 0V6"/></pattern>';
  rows.forEach((r, i) => {
    const y = b.y + i * (b.h + b.gap),
      base = y + b.h,
      st = m.st[i];
    s += `<rect class="wi-l-bg" x="${b.x}" y="${f1(y)}" width="${b.w}" height="${b.h}" rx="3"/>`;
    if (!st) return;
    if (!m.w.rate[i]) {
      s += `<text class="wi-l-off" x="${b.x + 10}" y="${f1(y + b.h * 0.64)}">電波が親機に届かない</text>`;
      return;
    }
    const segs = m.waits[i].slice(),
      wait = !st.tx && !st.hold,
      /* 送信が終わってから確認応答が始まるまでも、数えずに待つ */
      stop = wait && (st.busy > 0 || t <= st.idle);
    if (wait && !stop) segs.push({ t0: st.idle, ifs: st.ifs, b: st.b, t1: t });
    let num = '';
    const flat = (a: number, z: number, n: number): void => {
      const x0 = X(a),
        x1 = X(z);
      if (x1 - x0 > 0.3)
        s += `<rect class="wi-l-hold" fill="url(#wi-l-hp)" x="${f1(x0)}" y="${f1(base - H(n))}" width="${f1(x1 - x0)}" height="${f1(H(n))}"/>`;
    };
    segs.forEach((g, q) => {
      const c0 = g.t0 + g.ifs,
        n = Math.max(0, Math.min(g.b, Math.floor((g.t1 - c0) / m.T.slot)));
      if (g.t1 >= left) {
        let d = `M${f1(X(g.t0))} ${f1(base)}V${f1(base - H(g.b))}`;
        for (let j = 0; j < n; j++) d += `H${f1(X(c0 + (j + 1) * m.T.slot))}V${f1(base - H(g.b - j - 1))}`;
        d += `H${f1(X(g.t1))}V${f1(base)}Z`;
        s += `<path d="${d}" fill="${r.hue}" opacity=".42"/>`;
      }
      const rem = g.b - n,
        nx = segs[q + 1],
        z = nx ? nx.t0 : stop ? t : g.t1;
      const sent = m.frames.some((f) => !f.ack && f.src === i && f.t0 === g.t1);
      if (!sent && z > g.t1 && z >= left) flat(g.t1, z, rem);
      const xn = X(g.t0);
      if (g.t0 >= left && g.b > 0 && k * (g.ifs + g.b * m.T.slot) > 13 && (g.t1 < t || X(t) - xn > 16))
        num += `<text class="wi-l-n" x="${f1(xn + 3)}" y="${f1(Math.max(y + 11, base - H(g.b) - 3))}">${g.b}</text>`;
    });
    if (!segs.length && stop) flat(left, t, st.b);
    for (const f of m.frames) {
      if (f.src !== i || f.t1 < left) continue;
      const x0 = X(f.t0),
        x1 = X(Math.min(t, f.t1)),
        w = x1 - x0;
      if (w <= 0) continue;
      if (f.ack) {
        s += `<rect x="${f1(x0)}" y="${f1(y + b.h * 0.3)}" width="${f1(w)}" height="${f1(b.h * 0.7)}" fill="var(--wi-ok)"/>`;
        if (t >= f.t1 && k * (f.t1 - f.t0) > 8)
          s += `<path class="wi-l-ck" d="M${f1(x0 + w / 2 - 3.4)} ${f1(y + b.h * 0.66)}l2.6 2.8l4.4 -5.6"/>`;
        continue;
      }
      /* 途中で重なっても送信の全体が無駄になるので、初めから赤にする */
      s += `<rect x="${f1(x0)}" y="${f1(y)}" width="${f1(w)}" height="${b.h}" rx="2" fill="${f.bad < 0 ? r.hue : 'var(--wi-bad)'}"/>`;
      if (w > 40)
        s += `<text class="wi-l-t" x="${f1(x0 + w / 2)}" y="${f1(y + b.h * 0.64)}" text-anchor="middle">${f.bad >= 0 ? (w > 66 ? '衝突' : '✕') : f.rate < 54 && w > 92 ? `送信 ${f.rate} Mbps` : '送信'}</text>`;
    }
    s += num;
  });
  const xn = b.x + b.w * b.now,
    y1 = b.y + rows.length * (b.h + b.gap) - b.gap;
  s += `<path class="wi-l-now" d="M${f1(xn)} ${b.y - b.head}V${f1(y1 + 4)}"/><text class="wi-l-nt" x="${f1(xn)}" y="${b.y - (b.head + 4)}" text-anchor="middle">現在</text>`;
  return s;
}
/** 時間の目盛り。長さ us の線を右端に寄せて描く */
export function scale(b: LaneBox, us: number, y: number): string {
  const w = (us * b.w) / b.span,
    x = b.x + b.w * b.now - 26 - w;
  return `<path class="wi-l-sc" d="M${f1(x)} ${y - 4}v8M${f1(x)} ${y}h${f1(w)}M${f1(x + w)} ${y - 4}v8"/><text class="wi-l-nt" x="${f1(x - 6)}" y="${y + 4}" text-anchor="end">${us / 1000} ミリ秒</text>`;
}
