import { P, r1 } from '@lib/cards/draw';
import { DEFS as RB_DEFS, type Frame as RbFrame, inspect as rbInspect, runTrace as rbRun } from './model';

/**
 * 赤黒木の図柄のコマ。1〜15 を順に入れ、比べるだけのコマを省く。
 * 全部入れたら少し止め、同じコマを逆に再生して空へ戻す
 */
const RB_FRAMES: RbFrame[] = [];

function rbFrames(): RbFrame[] {
  if (RB_FRAMES.length) return RB_FRAMES;
  const t = rbRun(RB_DEFS[0], [Array.from({ length: 15 }, (_, i) => ({ t: 'add' as const, k: i + 1 })), [], []]),
    a = t.frames.filter((f) => f.s === 0 && f.say && (!f.cmp.length || f.mov.length || f.bad.length)),
    hold = (f: RbFrame): RbFrame[] => Array(6).fill(f);
  RB_FRAMES.push(...a, ...hold(a[a.length - 1]), ...[...a].reverse(), ...hold(a[0]));
  return RB_FRAMES;
}

/** 赤黒木の図柄の 1 秒あたりのコマ数 */
const RB_FPS = 5;

export const loop = rbFrames().length / RB_FPS;

/* 赤黒木: 赤と黒の丸の木。黒は他のカードの丸と同じ灰で描く。1〜15 を順に入れ、回転で根が入れ替わる。赤が続く枝は破線 */
export function art(t: number): string {
  const F = rbFrames(),
    /* 止まった絵は 10 個以上入った木で、祖父で回転した直後 */
    start = F.findIndex((q) => q.rule === 'i3' && Object.keys(q.N).length >= 10),
    f = F[(start + Math.floor(t * RB_FPS)) % F.length],
    s = rbInspect(f),
    dx = 114 / Math.max(s.order.length, 1),
    dy = 38 / 5,
    r = 2.9,
    pos = new Map(s.order.map((k, i) => [k, [3 + (i + 0.5) * dx, 5 + s.depth[k] * dy] as const])),
    dot = (x: number, y: number, q: number): string =>
      `M${r1(x - q)} ${r1(y)}a${q} ${q} 0 1 0 ${r1(2 * q)} 0a${q} ${q} 0 1 0 ${r1(-2 * q)} 0Z`;
  let lines = '',
    bad = '',
    red = '',
    blk = '',
    ring = '';
  for (const k of s.order) {
    const n = f.N[k],
      [x, y] = pos.get(k) as readonly [number, number];
    for (const c of [n.l, n.r]) {
      if (c === null) continue;
      const [cx, cy] = pos.get(c) as readonly [number, number],
        d = `M${r1(x)} ${r1(y)}L${r1(cx)} ${r1(cy)}`;
      if (n.c === 1 && f.N[c].c === 1) bad += d;
      else lines += d;
    }
    if (n.c === 1) red += dot(x, y, r);
    else blk += dot(x, y, r);
    if (f.mov.includes(k)) ring += dot(x, y, r + 1.6);
  }
  return P('c t', lines) + P('d a', bad) + P('fc', blk) + P('fr', red) + P('a', ring);
}
