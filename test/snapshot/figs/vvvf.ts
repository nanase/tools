import { readCols } from '../../../src/lib/gfx/wave-canvas';
import { CARS, type CarId, modeOf, type Run } from '../../../src/tools/vvvf/cars';
import type { DriveNow } from '../../../src/tools/vvvf/drive';
import { drawCycle, drawMap, modeName, modeNote, RecordView, timesText } from '../../../src/tools/vvvf/fig';
import { canvas, type Scenes } from '../support';

/** 停車・発車直後・加速中・惰行・電気ブレーキの 5 つの走行を、8 形式の車両ごとに描く。走行の記録は別に */
const RUNS: Run[] = [
  { v: 0, a: 0, power: false, brake: false },
  { v: 4, a: 3, power: true, brake: false, slip: 3 },
  { v: 45, a: 2, power: true, brake: false, slip: 1.5 },
  { v: 70, a: 0, power: false, brake: false },
  { v: 85, a: -3, power: false, brake: true },
];

export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  const out: Scenes = {};
  for (const id of Object.keys(CARS) as CarId[]) {
    out[id] = () => {
      const car = CARS[id],
        cvC = canvas(520, 200),
        cvM = canvas(520, 300);
      return RUNS.map((r, i) => {
        const M = modeOf(car, r);
        drawCycle(cvC, M, r, car, i / 5);
        drawMap(cvM, r, M.on, car);
        return [timesText(M), modeName(M, r), modeNote(M, r)];
      });
    };
  }
  out.record = () => {
    const rec = new RecordView(canvas(720, 290)),
      an = {
        frequencyBinCount: 64,
        fftSize: 128,
        context: { sampleRate: 8000 },
        getFloatFrequencyData: (a: Float32Array) => {
          for (let i = 0; i < a.length; i++) a[i] = -100 + ((i * 7) % 64);
        },
      } as unknown as AnalyserNode,
      s: DriveNow = { v: 0, a: 0, power: false, brake: false, slip: 0, kind: 'stop', lever: 0, notch: 0 },
      go = (sec: number, p: Partial<DriveNow>, car = CARS.tokyu5000) => {
        Object.assign(s, p);
        /* 状態は 0.1 秒ごとに届くとする */
        for (let i = 0; i < Math.max(1, sec * 10); i++) rec.add(s, car, t++ / 10);
        rec.draw(an, s, car);
      };
    /* 発車前の予定 → 自動 → 手動の惰行で予定が消える → 走行中に車種を替える → 緊急停止 → 変わらなければ描かない */
    let t = 0;
    rec.draw(null, s, CARS.tokyu5000);
    go(0, { kind: 'auto', lever: 3, notch: 1, power: true });
    go(0.1, { v: 2, a: 1, notch: 3, slip: 0.2 });
    go(4, { v: 14, a: 3, slip: 2.6 });
    go(0.1, { kind: 'hand', lever: 0, notch: 0, power: false });
    go(3, { v: 13 }, CARS.keikyu);
    rec.halt();
    go(0.1, { kind: 'stop', v: 0, a: 0 }, CARS.keikyu);
    go(0.1, {}, CARS.keikyu);
  };
  return out;
};
