/*
 * 写真（loadTex）は new Image を使うので呼ばない。読み込みが終わらない前提の、1 色の円の分岐を固定する
 */
import { epochNow } from '../../../src/lib/num/clock';
import { drawGraph, drawToday, type GraphFig, moonPhase, readCols, type Span } from '../../../src/tools/tide/fig';
import { drawHarbor } from '../../../src/tools/tide/harbor';
import {
  angles,
  DAY,
  extrema,
  HOUR,
  jstMidnight,
  K_MOON,
  K_SUN,
  makeRing,
  portTide,
  pullRatio,
  quarters,
  shioAt,
  sky,
  stepRing,
} from '../../../src/tools/tide/model';
import { drawSky } from '../../../src/tools/tide/sky';
import { canvas, type Scenes } from '../support';

const SYN = 29.530589;
const F0 = 0.3,
  SUN_K = K_SUN / K_MOON;
const WD = (ms: number) => new Date(ms + 9 * HOUR).getUTCDay();

/** client.ts の stepSea と同じ。開いたときに 60 回進めておく */
function sea(t: number, sun: boolean, moonD: number) {
  const ring = makeRing();
  const s = sky(t),
    p = pullRatio(s),
    a = angles(s),
    F: [number, number][] = [[F0 * (4 / moonD) ** 3 * p.moon, a.moon]];
  if (sun) F.push([F0 * SUN_K * p.sun, Math.PI]);
  for (let i = 0; i < 60 * 8; i++) stepRing(ring, 0.012, F, 0.25);
  return { ring, s, a };
}

/** client.ts の graphData と同じ作り方（月の範囲は今日の 3 日前から 30 日） */
function graphOf(span: Span, t: number): Omit<GraphFig, 't' | 'now' | 'v'> {
  const d0 = jstMidnight(t);
  const x0 = span === 'day' ? d0 : span === 'week' ? d0 - ((WD(t) + 6) % 7) * DAY : jstMidnight(t - 3 * DAY);
  const x1 = span === 'day' ? d0 + DAY : span === 'week' ? x0 + 7 * DAY : x0 + 30 * DAY;
  const step = (span === 'day' ? 5 : span === 'week' ? 15 : 30) * 60000,
    curve: [number, number][] = [];
  for (let u = x0; u <= x1; u += step) curve.push([u, portTide(u)]);
  const at = (u: number): number => curve[Math.min(curve.length - 1, Math.max(0, Math.round((u - x0) / step)))][1];
  const ex = span === 'month' ? [] : extrema(at, x0 + step, x1 - step, step);
  const marks = span === 'day' ? [] : quarters(x0, x1);
  return { span, x0, x1, curve, ex, marks };
}

/** 引力の図（太陽あり・月だけ 2 通りの矢印・切り替えの途中）、港の潮位の 3 つの期間、港の岸の風景、月の形を描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  const out: Scenes = {};
  const sky0 = (name: string, sun: boolean, arrows: 'pull' | 'diff', sE: number, moonD: number, dt: number) => {
    out[name] = () => {
      const t = epochNow() + dt * DAY;
      const { ring, a } = sea(t, sun, moonD);
      const cv = canvas(520, 360);
      const geo = drawSky(cv, {
        sun,
        arrows,
        sE,
        moonTh: a.moon,
        portTh: a.port,
        moonD,
        sunK: SUN_K,
        ring,
        shio: shioAt(t),
        portTag: ['満潮', '満ち潮', '干潮', '引き潮'][Math.abs(dt) % 4],
        drops: true,
      });
      /* 動きを減らす設定（水の粒なし）でも描く */
      drawSky(canvas(300, 240), {
        ...{ sun, arrows, sE, moonTh: a.moon, portTh: a.port, moonD, sunK: SUN_K },
        ring,
        shio: shioAt(t),
        portTag: '満潮',
        drops: false,
      });
      return geo;
    };
  };
  sky0('sky-sun', true, 'diff', 1, 4, 0);
  sky0('sky-sun-new', true, 'diff', 1, 4, 5);
  sky0('sky-pull', false, 'pull', 0, 3, 3);
  sky0('sky-diff', false, 'diff', 1, 5.5, 8);
  sky0('sky-mid', false, 'diff', 0.5, 4, 11);
  for (const span of ['day', 'week', 'month'] as const)
    out[`graph-${span}`] = () => {
      const t = epochNow(),
        f = graphOf(span, t),
        cv = canvas(span === 'day' ? 600 : 420, 260);
      const gx = [t, f.x0 + (f.x1 - f.x0) * 0.6].map((u) => drawGraph(cv, { ...f, t: u, now: t, v: portTide(u) }));
      return gx;
    };
  /* 港の岸の風景: 昼の満潮・日の入りの途中・夜の干潮（幅の狭い画面） */
  for (const [name, w, v, tag, sun, t] of [
    ['day', 600, 45, '満潮', 0.9, 0],
    ['dusk', 600, 8, '引き潮', 0, 2.5],
    ['night', 360, -30, '干潮', -0.8, 7],
  ] as const)
    out[`harbor-${name}`] = () => drawHarbor(canvas(w, 112), { v, tag, sun, t });
  out.moon = () => {
    for (const el of [0, 45, 90, 135, 180, 225, 270, 315]) drawToday(canvas(40, 40), el);
    const g = canvas(80, 80).getContext('2d') as CanvasRenderingContext2D;
    moonPhase(g, 40, 40, 30, 100);
    return (epochNow() / DAY / SYN) % 1;
  };
  return out;
};
