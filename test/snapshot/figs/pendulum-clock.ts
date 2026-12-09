import { epochNow } from '../../../src/lib/num/clock';
import { TYPES } from '../../../src/tools/pendulum-clock/esc';
import { hitAt, hitsOf, minutesOf, readColors, viewOf } from '../../../src/tools/pendulum-clock/fig';
import { BOX, drawDial, drawFront } from '../../../src/tools/pendulum-clock/fig-front';
import { drawSection } from '../../../src/tools/pendulum-clock/fig-section';
import { Clock, type EscType, type Pt } from '../../../src/tools/pendulum-clock/model';
import { canvas, type Scenes } from '../support';

/** 時計をこの秒数だけ、client.ts と同じ 1/60 秒刻みで進める */
function run(c: Clock, sec: number, k = 1): void {
  for (let t = 0; t < sec; t += 1 / 60) c.advance(1 / 60, k);
}

/** 箱の範囲 box を、画面の縦横比に合わせて中心 c・高さ h で切る（client.ts の frontBox） */
const boxOf = (c: Pt, h: number, a: number): number[] => [
  c[0] - (h * a) / 2,
  c[1] - h / 2,
  c[0] + (h * a) / 2,
  c[1] + h / 2,
];

/** 正面図（全体・ミニ・拡大）・文字盤・展開図を、脱進機 4 種で描く。時打ち・巻き上げ・揺れの途中も */
export default (): Scenes => {
  const C = readColors();
  const out: Scenes = {};
  const all = (c: Clock, wind = { T: false, S: false }, hl: string | null = null) => {
    const f = c.snap(),
      front = canvas(560, 400),
      mini = canvas(240, 180),
      dial = canvas(200, 200),
      sec = canvas(420, 220);
    drawFront(front, f, C, { box: [...BOX.full], full: true, hl });
    drawFront(mini, f, C, { full: false, labels: false, lens: boxOf([0, 33], 36, 1.4), shake: false, hl });
    drawDial(dial, f, C, wind);
    drawSection(sec, f, C, hl);
    return { f, front };
  };
  for (const type of Object.keys(TYPES) as EscType[]) {
    out[type] = () => {
      const c = new Clock(type, epochNow());
      c.setMode('live');
      run(c, 1);
      const { f, front } = all(c);
      /* 拡大した範囲（脱進機・時打ち）と、部品を指したときの強調 */
      const zoom = canvas(560, 400);
      drawFront(zoom, f, C, { box: boxOf([0, 33], 36, 1.4), full: false, hl: 'anc' });
      drawFront(zoom, f, C, { box: boxOf([-30, 12], 50, 1.4), full: false, hl: 'w2' });
      const hs = hitsOf(front),
        h0 = hs[hs.length - 1],
        mid = h0.t === 'c' ? [h0.a[0], h0.a[1]] : [(h0.a[0] + h0.a[2]) / 2, (h0.a[1] + h0.a[3]) / 2];
      return {
        type,
        hits: hs.length,
        hit: [h0.id, hitAt(front, mid[0], mid[1])?.id ?? null, hitAt(front, 1, 1)?.id ?? null],
        view: viewOf(front),
        min: minutesOf(f),
        A: f.A,
      };
    };
  }
  /** 時打ちの途中（打つ直前から 3 秒） */
  out.strike = () => {
    const c = new Clock('recoil', epochNow());
    c.setMode('live');
    c.toBeforeStrike(1);
    run(c, 1);
    const a = all(c);
    run(c, 2);
    const b = all(c);
    return { sst: [a.f.sst, b.f.sst], s: b.f.s };
  };
  /** 2 つのゼンマイを巻いている途中・巻き切り */
  out.wind = () => {
    const c = new Clock('recoil', epochNow());
    c.setMode('live');
    c.setWind('T', 2);
    c.setWind('S', 1);
    c.windT = true;
    c.windS = true;
    run(c, 0.5);
    all(c, { T: true, S: true });
    run(c, 1.5);
    return { nT: c.nT, nS: c.nS, events: c.events.length };
  };
  /** 台を揺らす（押す・地震）。図が揺れの分だけずれる */
  out.quake = () => {
    const c = new Clock('recoil', epochNow());
    c.setMode('live');
    c.shake('quake', 2.5, 12345);
    run(c, 1.5);
    const { f } = all(c);
    return { gx: f.gx, A: f.A };
  };
  /** 止まった振り子 */
  out.stopped = () => {
    const c = new Clock('recoil', epochNow());
    c.stopped = true;
    c.setMode('avg');
    run(c, 1, 600);
    const { f } = all(c);
    return { min: minutesOf(f), nT: c.nT };
  };
  return out;
};
