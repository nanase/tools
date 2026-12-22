/*
 * 取り込み時に section.ts と fig.ts が裏のキャンバスを作る。作る番号が前の場面の記録に
 * 左右されないよう、記録を空にしてから読む（トップレベルの await）。
 * 計算は worker.ts の run を直接呼ぶ（Worker は使わない）。標本化周波数は軽くするため 8000 Hz にしてある
 */
import { resetLog, type Scenes } from '../support';

resetLog();
const fig = await import('../../../src/tools/thunder/fig');
const section = await import('../../../src/tools/thunder/section');
const { CH0, makeChannel, shape } = await import('../../../src/tools/thunder/channel');
const { SCENE0, Via } = await import('../../../src/tools/thunder/path');
const { run } = await import('../../../src/tools/thunder/worker');
const { canvas } = await import('../support');

import type { Track } from '../../../src/tools/thunder/fig';
import type { Section } from '../../../src/tools/thunder/section';
import type { Job } from '../../../src/tools/thunder/worker';

const FS = 8000,
  DT = 0.05;

/** client.ts の job と同じ形。dist は x [m]（負なら左）、hillH が 0 なら山なし */
function jobOf(o: {
  dist?: number;
  hillH?: number;
  hillX?: number;
  strokes?: number;
  env?: string;
  terrain?: string;
}): Job {
  return {
    id: 1,
    fs: FS,
    dt: DT,
    env: o.env ?? '0',
    terrain: o.terrain ?? '0',
    ch: { ...CH0, strokes: o.strokes ?? 1 },
    scene: {
      ...SCENE0,
      dist: o.dist ?? 3000,
      ground: 1,
      hillX: o.hillX ?? 5000,
      hillH: o.hillH ?? 0,
      lapse: 6.5,
    },
  };
}

/** 色: テーマの 2 つ（断面は夜の色、ほかはテーマの色）を同じ偽の変数から取る */
const root = document.documentElement as unknown as Element,
  pal = fig.palette(root),
  secPal = section.sectionPalette(root);

/** 断面・N 波の量・波形・スペクトルを、計算前・計算後・再生の途中の 3 つの時刻で描く */
function scene(j: Job, name: string) {
  const r = run(j),
    branches = makeChannel(j.ch);
  const pts = fig.arrivalPts(r, [Via.Direct]),
    echo = fig.arrivalPts(r, [Via.Hill, Via.Both]);
  let xmin = 0,
    xmax = 0;
  for (const b of branches)
    for (let i = 0; i < b.p.length; i += 3) {
      xmin = Math.min(xmin, b.p[i]);
      xmax = Math.max(xmax, b.p[i]);
    }
  const hill = j.scene.hillH > 0 ? { x: j.scene.hillX, h: j.scene.hillH } : null,
    view = section.sectionView(620, 430, j.scene.dist, hill ? hill.x : null, xmin, xmax),
    narrow = section.sectionView(360, 300, j.scene.dist, hill ? hill.x : null, xmin, xmax);
  const tEnd = r.t0 + r.y.length / r.fs;
  const sec = (v: typeof view, ready: boolean): Section => ({
    branches,
    pts: ready ? pts : null,
    echo: ready ? echo : null,
    r: ready ? r : null,
    view: v,
    base: CH0.base,
    dist: j.scene.dist,
    ground: true,
    hill,
    env: j.env,
    terrain: j.terrain,
    strokes: ready ? r.strokes : [],
    pal: secPal,
    c: 343,
  });
  const tr: Track = { r, pal, t1: tEnd, first: r.first },
    tr0: Track = { r: null, pal, t1: r.first + 12, first: r.first };
  const cvs = { sec: canvas(620, 430), hist: canvas(620, 74), wave: canvas(620, 92), spec: canvas(620, 150) };
  /* 計算が届く前（放電路は灰、波形は目盛りだけ） */
  section.drawSection(cvs.sec, sec(view, false), { tau: null, drag: null }, `${name}|p`);
  fig.drawWave(cvs.wave, tr0, null, `${name}|p`);
  fig.drawHist(cvs.hist, tr0, null, `${name}|p`);
  fig.drawSpectrum(cvs.spec, 150, null, pal, 0);
  /* 計算が届いたあと: 止まっている・光った直後・音が届いている途中・ドラッグ中の窓 */
  const key = `${name}|r`;
  const peak = fig.spectrumPeak(r);
  for (const tau of [null, 0.02, r.first + 0.5 * (tEnd - r.first)]) {
    section.drawSection(cvs.sec, sec(view, true), { tau, drag: null }, key);
    fig.drawWave(cvs.wave, tr, tau, key);
    fig.drawHist(cvs.hist, tr, tau, key);
  }
  section.drawSection(canvas(360, 300), sec(narrow, false), { tau: null, drag: 'lis' }, `${name}|n`);
  fig.drawSpectrum(cvs.spec, 150, r, pal, peak);
  return {
    first: r.first,
    strokes: r.strokes,
    n: pts.n,
    echoN: echo.n,
    peak,
    ypk: r.ypk,
    km: [fig.fmtKm(900), fig.fmtKm(4200), fig.fmtKm(26000)],
    legs: shape(j.ch).legs.length,
  };
}

export default (): Scenes => ({
  /** 3 km 先の雷を、野原で聞く */
  field: () => scene(jobOf({}), 'field'),
  /** 山の崖で返る音を足す（反射音の層が出る）。林と山あいの響き */
  hill: () => scene(jobOf({ dist: 2500, hillH: 600, hillX: 4500, env: 'wood', terrain: 'valley' }), 'hill'),
});
