import { readCols } from '../../../src/lib/gfx/wave-canvas';
import { CARS, type CarId, modeOf, type Run } from '../../../src/tools/vvvf/cars';
import { drawCycle, drawMap, LiveSpec, modeName, ratioText } from '../../../src/tools/vvvf/fig';
import { canvas, type Scenes } from '../support';

/** 停車・発車直後・加速中・惰行・電気ブレーキの 5 つの走行を、8 形式の車両ごとに描く。流れるスペクトログラムは別に */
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
        return [ratioText(M, r), modeName(M, r)];
      });
    };
  }
  out.spec = () => {
    const cv = canvas(500, 160),
      spec = new LiveSpec(cv);
    /* 発車前（案内の文）→ 音を取り込んで流れる */
    spec.draw(null, false, 0);
    const an = {
      frequencyBinCount: 64,
      fftSize: 128,
      context: { sampleRate: 8000 },
      getFloatFrequencyData: (a: Float32Array) => {
        for (let i = 0; i < a.length; i++) a[i] = -100 + ((i * 7) % 64);
      },
    } as unknown as AnalyserNode;
    spec.draw(an, true, 0.1);
    spec.draw(an, false, 0.1);
  };
  return out;
};
