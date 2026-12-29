/** 電流則の図。分岐点の拡大で、矢印の幅が電流に比例する */
import { area, BOARD, ceil, equals, equation, head, hue, INK, shown, type Term, text } from './draw';
import { amp, num } from './format';
import type { Pt } from './geo';

/** 分岐点から出る線。d は向き、i は流れ込む電流（流れ出すなら負）[mA] */
export interface Arm {
  id: string;
  d: Readonly<Pt>;
  i: number;
}
/** 入る線から出る線への流れ。w は幅、pts は中心線 */
export interface Stream {
  color: string;
  w: number;
  pts: Pt[];
}
/** これより小さい電流は、表示すると 0.00 になるので描かない */
const SHOW = 5e-4;
const inward = (a: Arm): boolean => a.i > SHOW;
const outward = (a: Arm): boolean => a.i < -SHOW;
/** 曲がり角の丸み */
const BEND = 9;

/**
 * 流れ込む電流を流れ出す線へ割り当てる。per は 1 mA の幅、len は線の長さ。
 * 向きの順に隣どうしを組み合わせるので、流れは交わらない
 */
export function streams(c: Pt, arms: readonly Arm[], per: number, len: (a: Arm) => number): Stream[] {
  const flow = pair(arms),
    side = offsets(arms, flow, per),
    split = arms.filter(outward).length > 1;
  return flow.map((q) => {
    const at = (a: Arm, t: number): Pt => {
      const e = side.get(q)?.get(a) ?? 0;
      return [c[0] + a.d[0] * t - a.d[1] * e, c[1] + a.d[1] * t + a.d[0] * e];
    };
    const { from: a, to: b } = q,
      turns = Math.abs(a.d[0] * b.d[1] - a.d[1] * b.d[0]) > 0.5;
    return {
      color: hue(split ? b.id : a.id),
      w: q.i * per,
      pts: [
        at(a, len(a)),
        ...(turns ? corner(at(a, 0), at(b, 0), a.d, b.d) : ease(at(a, 16), at(b, 16), a.d)),
        at(b, len(b)),
      ],
    };
  });
}
interface Flow {
  from: Arm;
  to: Arm;
  i: number;
}
const angle = (a: Arm): number => Math.atan2(a.d[1], a.d[0]);
function pair(arms: readonly Arm[]): Flow[] {
  const ring = arms.filter((a) => inward(a) || outward(a)).sort((x, y) => angle(x) - angle(y)),
    n = ring.length,
    /* 入る線のすぐ次にある、出る線 */
    k0 = ring.findIndex((a, k) => a.i < 0 && ring[(k + n - 1) % n].i > 0);
  if (k0 < 0) return [];
  const outs = ring.map((_, k) => ring[(k0 + k) % n]).filter((a) => a.i < 0),
    ins = ring.map((_, k) => ring[(k0 - 1 - k + 2 * n) % n]).filter((a) => a.i > 0),
    rest = new Map(ring.map((a) => [a, Math.abs(a.i)])),
    left = (a: Arm) => rest.get(a) ?? 0,
    flow: Flow[] = [];
  for (let p = 0, q = 0; p < ins.length && q < outs.length; ) {
    const [from, to] = [ins[p], outs[q]],
      i = Math.min(left(from), left(to));
    if (i > 1e-6) flow.push({ from, to, i });
    rest.set(from, left(from) - i);
    rest.set(to, left(to) - i);
    if (left(from) < 1e-6) p++;
    else q++;
  }
  return flow;
}
/** 線の中心から流れの中心までの、横のずれ。相手の向きの順に並べる */
function offsets(arms: readonly Arm[], flow: readonly Flow[], per: number): Map<Flow, Map<Arm, number>> {
  const out = new Map(flow.map((q) => [q, new Map<Arm, number>()]));
  for (const a of arms) {
    const turn = (q: Flow) => (angle(q.from === a ? q.to : q.from) - angle(a) + Math.PI * 4) % (Math.PI * 2);
    let s = (Math.abs(a.i) * per) / 2;
    for (const q of flow.filter((z) => z.from === a || z.to === a).sort((x, y) => turn(x) - turn(y))) {
      out.get(q)?.set(a, s - (q.i * per) / 2);
      s -= q.i * per;
    }
  }
  return out;
}
/** 直角に曲がる流れの、丸めた角 */
function corner(u: Pt, v: Pt, da: Readonly<Pt>, db: Readonly<Pt>): Pt[] {
  const m: Pt = da[0] ? [v[0], u[1]] : [u[0], v[1]],
    p: Pt = [m[0] + da[0] * BEND, m[1] + da[1] * BEND],
    q: Pt = [m[0] + db[0] * BEND, m[1] + db[1] * BEND];
  return Array.from({ length: 7 }, (_, k) => {
    const s = k / 6,
      mix = (i: 0 | 1) => (1 - s) ** 2 * p[i] + 2 * s * (1 - s) * m[i] + s * s * q[i];
    return [mix(0), mix(1)];
  });
}
/** まっすぐ抜ける流れ。横のずれが違うときは、なめらかに寄せる */
function ease(u: Pt, v: Pt, d: Readonly<Pt>): Pt[] {
  return Array.from({ length: 9 }, (_, k) => {
    const s = k / 8,
      e = s * s * (3 - 2 * s),
      mix = (i: 0 | 1) => u[i] + (v[i] - u[i]) * (d[i] ? s : e);
    return [mix(0), mix(1)];
  });
}

/** 流れをどちらの線の色で塗ったか。出る線が 2 本以上なら出る側、1 本なら入る側 */
export const colored = (arms: readonly Arm[], a: Arm): boolean => (arms.filter(outward).length > 1 ? a.i < 0 : a.i > 0);
/** 出る線の矢じりの色 */
export function tipColor(arms: readonly Arm[], a: Arm): string {
  const ins = arms.filter(inward);
  if (colored(arms, a)) return hue(a.id);
  return ins.length > 1 ? INK : hue(ins[0]?.id ?? a.id);
}

export function currentFig(W: number, H: number, arms: readonly Arm[]): string {
  const g = head(W, 'キルヒホッフの電流則', '入る電流 = 出る電流'),
    room = H - 62 - 50,
    total = arms.reduce((a, x) => a + Math.max(0, x.i), 0);
  if (total < SHOW) return g + text(W / 2, 62 + room / 2, '電流なし', 's');
  const ups = arms.some((a) => a.d[1] < 0),
    downs = arms.some((a) => a.d[1] > 0),
    big = total >= 1000,
    thick = Math.min(110, H * 0.2),
    per = thick / ceil(total, [3, 6, 12, 24, 60]),
    R = Math.min(W * (big ? 0.24 : 0.29), ups && downs ? room / 2 - 4 : room - thick / 2 - 10),
    /* 上か下の一方にしか線がなければ、線のある側を広く取る */
    c: Pt = [W / 2, 62 + room / 2 + (ups === downs ? 0 : ((ups ? 1 : -1) * (R - thick / 2)) / 2)];
  const flows = streams(c, arms, per, (a) => R - (a.i < 0 ? 15 : 0)).map(
    (s) =>
      `<polyline points="${s.pts.map((p) => p.map((v) => v.toFixed(1)).join()).join(' ')}" fill="none" stroke="${s.color}" stroke-width="${Math.max(1, s.w - 1.5).toFixed(1)}" stroke-linejoin="round"/>`,
  );
  const live = arms.filter((a) => inward(a) || outward(a));
  const labels = live.map((a) => {
    const w = (Math.abs(a.i) * per) / 2,
      at = (t: number, e: number) =>
        `${(c[0] + a.d[0] * t - a.d[1] * e).toFixed(1)} ${(c[1] + a.d[1] * t + a.d[0] * e).toFixed(1)}`,
      level = a.d[0] !== 0,
      x = c[0] + (level ? a.d[0] * (R + 14) : w + 20),
      y = c[1] + (level ? 0 : a.d[1] * (R - 20)),
      anchor = level && a.d[0] < 0 ? 'end' : 'start';
    return (
      (a.i < 0
        ? area(`M${at(R - 16, w + 7)}L${at(R + 6, 0)}L${at(R - 16, -w - 7)}Z`, tipColor(arms, a))
        : area(`M${at(R + 1, w)}L${at(R - 9, 0)}L${at(R + 1, -w)}Z`, BOARD)) +
      text(x, y - 4, big ? amp(Math.abs(a.i)) : num(Math.abs(a.i)), 'v', anchor) +
      text(x, y + 15, a.i > 0 ? '入る' : '出る', 'c', anchor)
    );
  });
  /* 大きな電流が混ざるときは、小さい電流も同じ単位で足せるように、A の小数 3 桁で書く */
  const value = (a: Arm) => (big ? Math.round(Math.abs(a.i)) / 1000 : shown(Math.abs(a.i))),
    sum = (as: readonly Arm[]) => as.reduce((q, a) => q + value(a), 0),
    terms = (as: readonly Arm[]): Term[] =>
      as.flatMap((a, k): Term[] => [
        ...(k ? [['+'] as const] : []),
        [num(value(a), big ? 3 : 2), colored(arms, a) ? hue(a.id) : INK],
      ]),
    [ins, outs] = [live.filter(inward), live.filter(outward)];
  return (
    g +
    flows.join('') +
    labels.join('') +
    equation(W, H - 18, [...terms(ins), [equals(sum(ins), sum(outs))], ...terms(outs), [big ? 'A' : 'mA', '#b9c7d5']])
  );
}
