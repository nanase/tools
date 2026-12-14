/** サイフォンの断面図: 例ごとの絵の呼び分けと、図の左上の状態の文言 */

import { COL, type Ctx, fitView, type G, label, len, line, ST } from './fig';
import { aquarium, cup, kerosene, toilet } from './home';
import { height } from './lab';
import type { Siphon } from './model';
import { cave } from './nature';
import { KUS, PER, type Scene } from './scenes';
import type { Vals } from './sim';

const PAINT: Record<string, (c: Ctx) => void> = {
  kerosene,
  aquarium,
  cup,
  toilet,
  kusama: (c) => cave(c, KUS, '佐伏川'),
  periodic: (c) => cave(c, PER, '川'),
  height,
};
/** 断面図を描く。small は例の選択ボタンの小さな絵（札なし） */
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
    V = fitView(sc.view, W, H, small ? 2 : 10);
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  g.lineJoin = 'round';
  ST.small = small;
  ST.e = small ? 0.75 : 2.2;
  PAINT[sc.id]({ sc, g, V, S, v, small, phase: o.phase ?? 0, pour: o.pour ?? true });
  if (small) return;
  /* 頂上の負圧 */
  const cp = S.pts[S.ic],
    dp = S.patm - S.crestP();
  const txt = S.vapor
    ? '頂上: 沸騰で分断'
    : S.full
      ? `頂上の負圧 ${(dp / 1000).toFixed(dp < 10000 ? 1 : 0)} kPa`
      : '頂上: 空気';
  const cx = Math.min(W - 100, Math.max(100, V.X(cp[0])));
  label(g, txt, cx, V.Z(cp[1]) - 18, {
    align: 'center',
    size: 15,
    w: 700,
    color: S.vapor ? COL.warn : S.full ? COL.low : COL.ink,
  });
  /* 落差 */
  const zo = S.outRef,
    xr = sc.view[1] - (sc.view[1] - sc.view[0]) * 0.03,
    op = S.pts[S.pts.length - 1];
  if (S.h1 > zo + 1e-4) {
    const xs = Math.max(...S.src.poly.map((p) => p[0]));
    line(
      g,
      V,
      [
        [xs, S.h1],
        [xr, S.h1],
      ],
      COL.ch1,
      1.2,
      [3, 3],
    );
    line(
      g,
      V,
      [
        [op[0], zo],
        [xr, zo],
      ],
      COL.ch1,
      1.2,
      [3, 3],
    );
    line(
      g,
      V,
      [
        [xr, S.h1],
        [xr, zo],
      ],
      COL.ch1,
      1.5,
    );
    label(g, `落差 ${len(S.h1 - zo)}`, V.X(xr) - 6, (V.Z(S.h1) + V.Z(zo)) / 2, {
      align: 'right',
      size: 15,
      w: 700,
      color: COL.ch1,
    });
  }
  /* 出来事 */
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
    return [sc.id === 'kerosene' ? 'カートリッジタンクからあふれ' : 'バケツからあふれ', true];
  if (last && S.t - last.t < sc.win / 15) {
    const m: Record<string, [string, boolean]> = {
      prime: ['呼び水で管が満ちて流れ始め', false],
      air: ['入口から空気が入り停止', false],
      stop: ['管に空気を入れて停止', false],
      vap: ['頂上の水が沸騰して水柱が分断', true],
      over: ['あふれ', true],
    };
    return m[last.k] ?? null;
  }
  if (S.choke) return ['頂上で沸騰が始まり流量が頭打ち', true];
  return null;
}
