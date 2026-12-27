/*
 * 取り込み時に、particles.ts（fig.ts が読む）と board-solid.ts がキャンバスを 1 つずつ（空気の場・基板のマス）作る。
 * 作る番号が前の場面の記録に左右されないよう、記録を空にしてから読む（トップレベルの await）。
 * 基板は、時刻の代わりに数える偽の now で 1 歩ずつ進める（実時間に頼らない）。ワーカーの経由はしない
 */
import { resetLog, type Scenes } from '../support';

resetLog();
const fig = await import('../../../src/tools/wire-heating/fig');
const boardFig = await import('../../../src/tools/wire-heating/board-fig');
const boardView = await import('../../../src/tools/wire-heating/board-solid');
const wireView = await import('../../../src/tools/wire-heating/wire-solid');
const graph = await import('../../../src/tools/wire-heating/graph');
const pathFig = await import('../../../src/tools/wire-heating/path');
const section = await import('../../../src/tools/wire-heating/section');
const { boardSim, BD } = await import('../../../src/tools/wire-heating/board');
const { PARAMS, PRESET } = await import('../../../src/tools/wire-heating/params');
const { wireSim } = await import('../../../src/tools/wire-heating/sim');
const { pathOf, PVC } = await import('../../../src/tools/wire-heating/wire');
const { canvas } = await import('../support');

import type { Particle } from '../../../src/tools/wire-heating/particles';
import type { WireSim } from '../../../src/tools/wire-heating/sim';
import type { TMap } from '../../../src/tools/wire-heating/time';
import type { BoardRec, Ctx, WireOpt } from '../../../src/tools/wire-heating/types';
import type { WireIn } from '../../../src/tools/wire-heating/wire';

/** ページの入力の既定値（client.ts の val と同じ単位の換算の前の値） */
const V = Object.fromEntries(PARAMS.map((d) => [d.k, d.v])) as Record<string, number>;

/** client.ts の wireIn と同じ。丸い線・直流・連続を基準にして、変える所だけ渡す */
function wireIn(o: Partial<WireIn> = {}, path = false): WireIn {
  const base: WireIn = {
    mat: 'cu',
    shape: 'round',
    d: V.d * 1e-3,
    w: V.w * 1e-3,
    t: V.t * 1e-3,
    len: V.len,
    surf: 'oxid',
    ends: 'sink',
    I: V.I,
    f: 0,
    mode: 'cont',
    tp: V.tp,
    span: 0,
    Ta: V.Ta,
    wind: V.wind,
  };
  if (path)
    base.path = pathOf(
      PRESET.zig.map(([x, y]) => [x * V.scale, y * V.scale] as [number, number]),
      120,
    );
  return { ...base, ...o };
}

const maxOf = (T: ArrayLike<number>): number => {
  let m = Number.NEGATIVE_INFINITY;
  for (let k = 0; k < T.length; k++) m = Math.max(m, T[k]);
  return m;
};

/** 記録の i 番目の時刻の描画の状態（client.ts の draw の c） */
function ctxOf(
  times: number[],
  frames: Float32Array[],
  i: number,
  limits: [number, string][],
  lin = false,
  idx?: Int32Array,
): Ctx {
  let top = V.Ta + 20,
    now = V.Ta + 5;
  frames.forEach((f, j) => {
    const m = idx ? Math.max(...Array.from(idx, (k) => f[k])) : maxOf(f);
    top = Math.max(top, m);
    if (j === i) now = m;
  });
  const te = times[times.length - 1] || 1;
  const tm: TMap = { t0: Math.max(1e-4, te / 200), te, lin: false };
  return {
    Ta: V.Ta,
    top: Math.max(top, now),
    topAll: top,
    pt: times[i],
    tm,
    gm: { ...tm, lin },
    T: frames[i],
    i,
    limits,
    dt: 0.016,
  };
}

const pick = (n: number, ...u: number[]) => u.map((x) => Math.min(n - 1, Math.round(x * (n - 1))));

/** 線を横から・周りの空気・断面・熱の内訳・温度のグラフ（線形と対数）を描く */
function lineScene(o: Partial<WireIn>, wopt: Partial<WireOpt> = {}) {
  const s: WireSim = wireSim(wireIn(o));
  const lim: [number, string][] = [
    [s.m.mp, '融点'],
    ...(o.surf === 'pvc' ? ([[PVC.lim, '被覆の耐熱']] as [number, string][]) : []),
  ];
  const wo: WireOpt = {
    shape: s.g.shape,
    d: V.d,
    t: V.t,
    surf: o.surf ?? 'oxid',
    ends: 'sink',
    I: V.I,
    f: o.f ?? 0,
    wind: V.wind,
    ...wopt,
  };
  const cm = s.len < 1,
    xs = Array.from({ length: s.N }, (_, k) => ((k + 0.5) / s.N) * s.len * (cm ? 100 : 1));
  const parts = { wire: [] as Particle[], air: [] as Particle[] };
  const ids = pick(s.times.length, 0.15, 0.6, 1);
  for (const [q, i] of ids.entries()) {
    const c = ctxOf(s.times, s.frames, i, lim, q === 1);
    wireView.drawWire(canvas(520, 180), s, c, wo, parts.wire);
    fig.drawAir(canvas(520, 260), s, c, wo, parts.air);
    graph.drawProf(canvas(420, 160), c, xs, cm ? 'cm' : 'm');
    graph.drawTime(canvas(420, 160), c, s.times, s.frames, null, s.tOff, s.tMelt);
    section.drawXs(canvas(260, 220), s, c, wo, 'cu');
    section.drawBal(canvas(300, 170), s.bal[i]);
  }
  return {
    n: s.times.length,
    tMelt: s.tMelt,
    tau: s.tau,
    Tss: s.Tss,
    I30: s.I30,
    top: Math.max(...s.frames.map(maxOf)),
  };
}

export default (): Scenes => ({
  /** 丸い銅線を直流で流し続ける。端子は冷やす */
  'line-dc': () => lineScene({}),
  /** 角線を交流（表皮効果）で。端子は断熱 */
  'line-ac-rect': () => lineScene({ shape: 'rect', f: 1e6, ends: 'free', I: 20 }, { shape: 'rect', f: 1e6, I: 20 }),
  /** 被覆つきの線に大電流を流して溶断させる */
  'line-melt': () => lineScene({ surf: 'pvc', I: 45, span: 20 }, { surf: 'pvc', I: 45 }),
  /** ジグザグの経路。空気の場（図の幅つき）、温度の列、ドラッグ中の線 */
  path: () => {
    const s = wireSim(wireIn({ span: 10, I: 20 }, true));
    const lim: [number, string][] = [[s.m.mp, '融点']];
    const ctrl = PRESET.zig.map((p) => [...p]) as [number, number][];
    const parts: Particle[] = [];
    const wo = { d: V.d, ends: 'sink' as const, scale: V.scale, air: true };
    for (const i of pick(s.times.length, 0.2, 1)) {
      const c = ctxOf(s.times, s.frames, i, lim);
      pathFig.drawPath(canvas(420, 300), s, c, wo, ctrl, null, parts);
      pathFig.drawPath(canvas(420, 300), s, c, { ...wo, air: false }, ctrl, null, parts);
    }
    const drag = { k: 2, path: pathOf(ctrl, 120) };
    pathFig.drawPath(canvas(420, 300), null, null, { ...wo, air: false }, ctrl, drag, parts);
    return { n: s.times.length, tMelt: s.tMelt, len: s.len, box: pathFig.pathBox(420, 300) };
  },
  /** 基板（くびれ・ミアンダ）を 20 歩進め、温度と電流密度の 2 つの見え方・プロファイル・グラフ */
  ...Object.fromEntries(
    (['neck', 'meander'] as const).map((kind) => [
      `board-${kind}`,
      () => {
        const sim = boardSim({
          kind,
          w: V.bw,
          tcu: V.tcu * 1e-6,
          tb: V.tb * 1e-3,
          Ta: V.Ta,
          I: kind === 'neck' ? 12 : 20,
          f: 0,
          mode: 'cont',
          tp: V.tp,
          span: 30,
        });
        let n = 0;
        sim.step(20, () => n++);
        const b: BoardRec = sim;
        const idx = b.idx;
        const lim: [number, string][] = [[BD.tg, 'Tg']];
        const hist = pick(b.times.length, 0.3, 1);
        const cv = canvas(520, 340),
          size = { tcu: V.tcu, tb: V.tb };
        for (const i of hist) {
          const c = ctxOf(b.times, b.frames, i, lim, false, idx);
          boardView.drawBoard(cv, b, c, b.Ion[i] ?? 0, 'T', [10, 20], size);
          boardView.drawBoard(cv, b, c, b.Ion[i] ?? 0, 'J', [10, 20], size);
          boardFig.drawBprof(canvas(420, 160), b, c);
          graph.drawTime(canvas(420, 160), c, b.times, b.frames, b.idx, b.tOff, b.tOpen);
        }
        const c = ctxOf(b.times, b.frames, b.times.length - 1, lim, false, idx);
        return {
          steps: n,
          frames: b.times.length,
          t: b.t,
          jmax: boardFig.jMax(b, 12),
          cell: boardView.boardCell(cv, 100, 100),
          top: c.top,
        };
      },
    ]),
  ),
});
