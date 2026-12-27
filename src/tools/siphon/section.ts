/** サイフォンの断面図: 例ごとの絵の呼び分けと、図の左上の状態の文言 */

import { cup, POUR_X } from './cup';
import { type Box, COL, type Ctx, fitView, type G, label, labels, len, line, type View } from './fig';
import { gapSpot } from './gap';
import { aquarium, kerosene } from './home';
import { height } from './lab';
import type { Pt, Siphon } from './model';
import { cave } from './nature';
import { CUP, KUS, PER, type Scene } from './scenes';
import type { Vals } from './sim';
import { toilet } from './toilet';

const PAINT: Record<Scene['id'], (c: Ctx, W: number, H: number) => void> = {
  kerosene,
  aquarium,
  cup,
  toilet,
  kusama: (c, W, H) => cave(c, KUS, '佐伏川', W, H),
  periodic: (c, W, H) => cave(c, PER, '川', W, H),
  height,
};
/**
 * 描く範囲。奥の物が上と右へはみ出す例は、その分だけ広げる。高さの限界の小さな絵は管の頂上までに詰める。
 * 灯油ポンプは台を高くすると管の頂上が上へ出るので、頂上の名前が入る所まで広げる
 */
function drawView({ id, view: [x0, x1, z0, z1] }: Scene, small: boolean, crest: number): number[] {
  if (id === 'height') return small ? [x0, x1, z0, 7.4] : [x0, x1, z0 - 0.5, z1];
  if (id === 'kerosene') return [x0, x1, z0, Math.max(z1, crest + 0.13)];
  const up = id === 'toilet' ? 0.07 : id === 'kusama' || id === 'periodic' ? 0.1 : 0;
  return [x0, x1 + (up === 0.1 ? (x1 - x0) * 0.13 : 0), z0, z1 + (z1 - z0) * up];
}
/** 管・水路と、落差のラベルが避けたい水の範囲 */
function wet(sc: Scene, S: Siphon, V: View): Box[] {
  const r = (S.c.d * V.k) / 2 + 5,
    out: Box[] = [],
    run = (pts: readonly Pt[]): void => {
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0, x1, y1] = [V.X(pts[i - 1][0]), V.Z(pts[i - 1][1]), V.X(pts[i][0]), V.Z(pts[i][1])],
          n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4));
        for (let j = 0; j <= n; j++) {
          const x = x0 + ((x1 - x0) * j) / n,
            y = y0 + ((y1 - y0) * j) / n;
          out.push([x - r, y - r, x + r, y + r]);
        }
      }
    };
  run(S.pts);
  if (sc.id === 'kusama') for (const b of KUS.branches) run(b);
  if (sc.id === 'periodic') for (const b of PER.branches) run(b);
  /* 杯と受け皿 */
  if (sc.id === 'cup')
    out.push(
      [V.X(-0.05), V.Z(CUP.rim + 0.006), V.X(0.05), V.Z(CUP.foot)],
      [V.X(-0.088), V.Z(CUP.table + 0.03), V.X(0.088), V.Z(CUP.table)],
    );
  return out;
}
/** 断面図を描く。small は例の選択ボタンの小さな図（ラベルなし） */
export function drawScene(
  g: G,
  sc: Scene,
  S: Siphon,
  v: Vals,
  W: number,
  H: number,
  o: { phase?: number; small?: boolean; pour?: boolean } = {},
): void {
  const small = !!o.small,
    V = fitView(drawView(sc, small, S.zC), W, H, small ? 2 : 10);
  labels.length = 0;
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  g.lineJoin = 'round';
  PAINT[sc.id]({ sc, g, V, S, v, small, phase: o.phase ?? 0, pour: o.pour ?? true }, W, H);
  if (small) return;
  /* 頂上の負圧 */
  const cp = S.pts[S.ic],
    dp = S.patm - S.crestP();
  const txt = S.vapor
    ? '頂上: 沸騰で水柱分離'
    : S.full
      ? `頂上の負圧 ${(dp / 1000).toFixed(dp < 10000 ? 1 : 0)} kPa`
      : '頂上: 空気';
  const crestCol = S.vapor ? COL.warn : S.full ? COL.low : COL.ink;
  if (sc.id === 'cup') {
    /* 教訓茶碗の頂上のすぐ上は、急須から注ぐ水が落ちる。水の右で杯の縁より上に書き、頂上まで線を引く */
    const x0 = Math.max(V.X(cp[0]) - 8, V.X(POUR_X) + 10),
      y = V.Z(sc.view[3]) + (V.Z(CUP.rim) - V.Z(sc.view[3])) * 0.5;
    let size = 15;
    for (; size > 12; size--) {
      g.font = `700 ${size}px ${COL.sans}`;
      if (x0 + g.measureText('頂上の負圧 0.6 kPa').width < W - 4) break;
    }
    const lead: Pt[] = [
      [cp[0], sc.view[3] + (CUP.rim - sc.view[3]) * 0.5 - (size * 0.7) / V.k],
      [cp[0], cp[1] + 0.006],
    ];
    line(g, V, lead, COL.screen, 3);
    line(g, V, lead, crestCol, 1.2);
    label(g, txt, x0, y, { size, w: 700, color: crestCol });
  } else {
    const cx = Math.min(W - 100, Math.max(100, V.X(cp[0])));
    label(g, txt, cx, V.Z(cp[1]) - 18, { align: 'center', size: 15, w: 700, color: crestCol });
  }
  /* 落差 */
  const zo = S.outRef,
    xr = sc.view[1] - (sc.view[1] - sc.view[0]) * 0.03,
    op = S.pts[S.pts.length - 1];
  if (S.h1 > zo + 1e-4) {
    const xs = Math.max(...S.src.poly.map((p) => p[0]));
    const lines: [Pt[], number, number[]][] = [
      [
        [
          [xs, S.h1],
          [xr, S.h1],
        ],
        1.2,
        [3, 3],
      ],
      [
        [
          [op[0], zo],
          [xr, zo],
        ],
        1.2,
        [3, 3],
      ],
      [
        [
          [xr, S.h1],
          [xr, zo],
        ],
        1.5,
        [],
      ],
    ];
    /* 物に重なっても読めるように、下に背景色の線を敷く */
    g.save();
    g.lineCap = 'butt';
    g.globalAlpha = 0.6;
    for (const [l] of lines) line(g, V, l, COL.screen, 3.6);
    g.restore();
    for (const [l, w, dash] of lines) line(g, V, l, COL.ch1, w, dash);
    const name = '落差',
      val = len(S.h1 - zo),
      o = { size: 15, w: 700, color: COL.ch1 },
      yt = V.Z(S.h1),
      yb = V.Z(zo);
    if (W >= 560) label(g, `${name} ${val}`, V.X(xr) + 7, (yt + yb) / 2, o);
    else {
      /* 狭い画面では線の外に余白がないので、管・水・ほかの文字に重ならない所を選ぶ */
      g.font = `700 15px ${COL.sans}`;
      const w = (s: string): number => g.measureText(s).width,
        p = gapSpot(sc, {
          x: V.X(xr),
          top: yt,
          bottom: yb,
          one: w(`${name} ${val}`),
          two: Math.max(w(name), w(val)),
          W,
          H,
          avoid: [...labels, ...wet(sc, S, V)],
        });
      if (p.two) {
        label(g, name, p.x, p.y - 8, { ...o, align: 'right' });
        label(g, val, p.x, p.y + 9, { ...o, align: 'right' });
      } else label(g, `${name} ${val}`, p.x, p.y, { ...o, align: 'right' });
    }
  }
  /* イベント */
  const msg = status(S, sc);
  if (msg)
    label(g, msg[0], 12, W < 560 ? H - 16 : 18, {
      size: W < 560 ? 13 : 15,
      w: 700,
      color: msg[1] ? COL.warn : COL.ink,
    });
}
/** 図の左上に出す今の状態 [文言, 警告か] */
export function status(S: Siphon, sc: Scene): [string, boolean] | null {
  const last = S.ev[S.ev.length - 1];
  if (S.over && (S.spill2 > 0 || (last?.k === 'over' && S.t - last.t < 3)))
    return [sc.id === 'kerosene' ? 'カートリッジタンクから灯油があふれた' : 'バケツから水があふれた', true];
  if (last && S.t - last.t < sc.win / 15) {
    const m: Record<string, [string, boolean]> = {
      prime: ['呼び水で管が満ちて流れ始めた', false],
      air: ['入口から空気が入り停止', false],
      stop: ['管に空気を入れて停止', false],
      vap: ['頂上の水が沸騰して水柱が分離', true],
      over: ['あふれた', true],
    };
    return m[last.k] ?? null;
  }
  if (S.choke) return ['頂上で沸騰が始まり流量が頭打ち', true];
  return null;
}
