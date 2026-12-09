import { dur, len, qConv, readCols } from '../../../src/tools/siphon/fig';
import { drawTime } from '../../../src/tools/siphon/graph';
import { SCENES } from '../../../src/tools/siphon/scenes';
import { drawScene, status } from '../../../src/tools/siphon/section';
import { DEFAULTS, makeSim, run, start } from '../../../src/tools/siphon/sim';
import { canvas, type Scenes } from '../support';

/** 7 つの例を、client.ts と同じ start・run で進めて、断面・時間のグラフ・例の選択ボタンの小さな絵を描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  const out: Scenes = {};
  for (const sc of SCENES) {
    out[sc.id] = () => {
      const S = start(sc.id, DEFAULTS, true);
      const w = 560,
        h = sc.id === 'height' ? 460 : 320;
      const cv = canvas(w, h),
        tv = canvas(w, 140),
        g = cv.getContext('2d') as CanvasRenderingContext2D,
        gt = tv.getContext('2d') as CanvasRenderingContext2D;
      const msgs: unknown[] = [];
      /* 開いた直後・少し進めた後・もっと進めた後 */
      for (const T of [0, Math.min(sc.win * 0.2, 30), Math.min(sc.win * 0.4, 60)]) {
        run(S, sc, T);
        drawScene(g, sc, S, DEFAULTS, w, h, { phase: T, pour: true });
        drawTime(gt, sc, S, w, 140);
        msgs.push(status(S, sc));
      }
      /* 狭い画面（凡例を下に出す分岐） */
      drawScene(g, sc, S, DEFAULTS, 360, h, { phase: 1, pour: false });
      /* 例の選択ボタンの小さな絵 */
      const small = makeSim(sc, DEFAULTS);
      if (sc.group === 'nature') {
        small.v1 = small.src.cap * 0.55;
        small.step(0);
      }
      if (sc.id !== 'cup' && sc.id !== 'toilet') small.prime();
      drawScene(canvas(70, 44).getContext('2d') as CanvasRenderingContext2D, sc, small, DEFAULTS, 70, 44, {
        small: true,
        pour: false,
      });
      return { t: S.t, q: S.q, out: S.out, msgs, qc: qConv(sc.qUnit), dur: dur(S.t), len: len(S.h1 - S.outRef) };
    };
  }
  return out;
};
