/** カーブと緩和曲線: 道の形と走りの計算が資料の値と合うこと、遠心力の矢印が映像に収まること、音が割れず、止めたときに止まること */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Clock } from '../src/tools/road-curve/clock';
import { drive, EDGE, G, type Pair, pair, shotAt, wheelOf } from '../src/tools/road-curve/drive';
import { bank, NODES, render } from '../src/tools/road-curve/engine-bank';
import { type CourseId, Line, type ShapeId, zones } from '../src/tools/road-curve/line';
import { EXAMPLES, HAND, MU, nameOf, OWN, R, type RoadId, type Setup, SHAPES, V } from '../src/tools/road-curve/params';
import { compose, Sound } from '../src/tools/road-curve/sound';
import { arrowScale, camOf, forceArrow, MARGIN, panes, projector, type Rect } from '../src/tools/road-curve/view';
import { Voice } from '../src/tools/road-curve/voice';
import { LATE, lateCar, lateRoad, steer } from '../src/tools/road-curve/way';

const IDS = SHAPES.map(([id]) => id);
const run2 = (c: Setup): Pair =>
  pair(
    [c.a, c.b].map((shape) => ({ shape, course: c.course, r: c.r, l: c.l })),
    { v: c.v / 3.6, mu: MU[c.road], pace: c.pace, hand: HAND.v },
  );

describe('道の形', () => {
  const lines = IDS.flatMap((shape) =>
    (['bend', 's'] as CourseId[]).flatMap((course) =>
      [40, 150, 800].flatMap((r) => [5, 50, 150].map((l) => new Line({ shape, course, r, l }))),
    ),
  );
  it('位置と向きが途切れずにつながり、向きの変化は曲率の合計になる', () => {
    for (const line of lines) {
      let turn = 0;
      for (let s = -1; s < line.len + 1; s += 0.1) {
        const [a, b] = [line.at(s), line.at(s + 0.1)];
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(0.1, 2);
        turn += line.k(s + 0.05) * 0.1;
        expect(Math.abs(b.h - turn)).toBeLessThan(0.006);
      }
    }
  });
  it('緩和曲線のある形は、曲率が急に変わらない。円弧だけの形は入口で変わる', () => {
    for (const line of lines) {
      const { shape, r } = line.spec,
        jump = Math.max(line.k(0.001), ...line.segs.slice(1).map((q, i) => Math.abs(q.k0 - line.segs[i].k1)));
      if (shape === 'arc') expect(line.k(0.001)).toBeCloseTo(1 / r, 6);
      else if (shape !== 'tight') expect(jump).toBeLessThan(1e-4);
    }
  });
  it('区間の色分けが、入口から出口までをすき間なく覆う', () => {
    for (const line of lines) {
      const z = zones(line);
      expect(z[0].from).toBe(0);
      expect(z.at(-1)?.to).toBeCloseTo(line.len, 6);
      for (let i = 1; i < z.length; i++) expect(z[i].from).toBe(z[i - 1].to);
      expect(z.some((q) => q.kind === 'hard')).toBe(line.spec.shape === 'tight');
    }
  });
});

describe('走りの計算', () => {
  /** 道路構造令の設計速度 [km/h]・半径と緩和区間の長さの最小値 [m] */
  const LEAST = [
    [40, 60, 35],
    [60, 150, 50],
    [80, 280, 70],
    [100, 460, 85],
    [120, 710, 100],
  ] as const;
  it.each(LEAST)('設計速度 %i km/h の最小値では、どちらの形でも白線の中を走れる', (kmh, r, l) => {
    const c = { v: kmh / 3.6, mu: MU.dry, pace: 'keep', hand: HAND.v } as const,
      [arc, spiral] = (['arc', 'spiral'] as const).map((shape) => drive({ shape, course: 'bend', r, l }, c));
    expect(spiral.off).toBeLessThan(EDGE);
    expect(arc.off).toBeLessThan(EDGE);
    expect(arc.off).toBeGreaterThan(spiral.off);
    expect(arc.jerk).toBeGreaterThan(spiral.jerk);
    expect(arc.rate).toBeGreaterThan(spiral.rate);
    /* 落ち着いた後の遠心力は v²/R。緩和曲線では、増え方が v³/(R·L) になる */
    const mid = spiral.shots.find((s) => s.s > spiral.line.len / 2);
    expect((mid?.ay ?? 0) / (c.v ** 2 / r)).toBeCloseTo(1, 1);
    expect((spiral.jerk * G) / (c.v ** 3 / (r * l))).toBeGreaterThan(0.9);
    expect((spiral.jerk * G) / (c.v ** 3 / (r * l))).toBeLessThan(1.45);
  });
  it('ハンドルの角度は、半径 150 m で 15 倍のとき約 15°', () => {
    expect(wheelOf(1 / 150)).toBeCloseTo(15.5, 1);
    expect(wheelOf(-1 / 150)).toBeCloseTo(-15.5, 1);
  });
  it('横向きの力はタイヤの限界を超えず、白線をはみ出す速度の前後で結果が変わる', () => {
    for (const road of ['dry', 'wet'] as RoadId[])
      for (const shape of IDS) {
        const spec = { shape, course: 'bend', r: 150, l: 50 } as const,
          go = (kmh: number) => drive(spec, { v: kmh / 3.6, mu: MU[road], pace: 'keep', hand: HAND.v }),
          { top } = go(60);
        expect(go(top - 2).off).toBeLessThan(EDGE);
        expect(go(top + 3).off).toBeGreaterThan(EDGE - 0.02);
        expect(go(120).g).toBeLessThanOrEqual(MU[road] + 1e-6);
      }
  });
  it('手前で減速すると、はみ出す速度でも白線の中を走れる', () => {
    const e = EXAMPLES.find((q) => q.pace === 'slow');
    if (!e) throw new Error('例がない');
    for (const r of run2(e).runs) {
      expect(e.v).toBeGreaterThan(r.top);
      expect(r.braked).toBe(true);
      expect(r.enter).toBeLessThan(r.top);
      expect(r.off).toBeLessThan(EDGE);
    }
  });
  it('手前で減速しても、2 台とも時刻 0 にカーブの入口を通る', () => {
    for (const [v, r] of [
      [110, 150],
      [120, 40],
    ]) {
      const { runs } = run2({ ...EXAMPLES[0], v, r, road: 'wet', pace: 'slow' });
      for (const q of runs) expect(Math.abs(shotAt(q, 0).shot.s)).toBeLessThan(0.01);
    }
  });
  it('はみ出す速度とちょうど同じ速度では減速しない', () => {
    const q = drive({ shape: 'arc', course: 'bend', r: 60, l: 50 }, { v: 60 / 3.6, mu: 0.7, pace: 'slow', hand: 1 });
    expect(q.top).toBe(60);
    expect(q.braked).toBe(false);
  });
  it('どの条件でも走りが終わり、値が数である', () => {
    for (const shape of IDS)
      for (const course of ['bend', 's'] as const)
        for (const [r, v] of [
          [R.min, V.max],
          [R.min, V.min],
          [R.max, V.max],
          [R.max, V.min],
        ])
          for (const hand of [HAND.min, HAND.max]) {
            const q = drive({ shape, course, r, l: 50 }, { v: v / 3.6, mu: MU.wet, pace: 'keep', hand });
            /* いちばん長い道を最も遅く走るときだけ、130 秒で打ち切る */
            expect(q.time).toBeLessThan(130.1);
            for (const s of q.shots) expect(Object.values(s).every(Number.isFinite)).toBe(true);
          }
  });
});

describe('右カーブでの曲がる向き', () => {
  it('「しくみ」の図の車は、入口まで真っすぐ進み、その後は右へだけ曲がる', () => {
    for (let s = 1; s <= LATE.len; s++) {
      const [was, now] = [lateCar.at(s - 1), lateCar.at(s)];
      expect(now.a).toBeGreaterThanOrEqual(was.a);
      expect(steer(s)).toBeGreaterThanOrEqual(steer(s - 1));
      /* 図では下が右に当たる。線が上へ動くと、左へ寄ったように見える */
      expect(now.p[1]).toBeGreaterThanOrEqual(was.p[1]);
      /* 車の絵の向きは、線の向きと同じ */
      expect(Math.atan2(now.p[1] - was.p[1], now.p[0] - was.p[0])).toBeCloseTo((was.a + now.a) / 2, 6);
    }
    expect(lateCar.at(LATE.turn).a).toBe(0);
    expect(lateCar.at(LATE.turn + LATE.ramp).a).toBeGreaterThan(0.2);
    /* 道の中央より外側（上）を通る */
    const s = LATE.turn + LATE.ramp;
    expect(lateRoad.at(s).p[1] - lateCar.at(s).p[1]).toBeGreaterThan(3);
  });
  it('映像の車は、入口まで真っすぐ進み、カーブの前半では左へ向かない', () => {
    for (const shape of IDS)
      for (const r of [40, 150, 460])
        for (const road of ['dry', 'wet'] as const)
          for (const v of [30, 60, 84, 110, 120])
            for (const pace of ['keep', 'slow'] as const) {
              const { shots, line } = drive(
                  { shape, course: 'bend', r, l: 50 },
                  { v: v / 3.6, mu: MU[road], pace, hand: 1 },
                ),
                name = `${shape} R${r} ${road} ${v} km/h ${pace}`;
              const half = shots.filter((s) => s.s < line.len / 2);
              expect(
                half.filter((s) => s.s < 0).every((s) => s.h === 0 && s.wheel === 0),
                name,
              ).toBe(true);
              expect(Math.min(...half.map((s) => s.wheel)), name).toBeGreaterThanOrEqual(0);
              expect(
                half.every((s, i) => !i || s.h >= half[i - 1].h),
                name,
              ).toBe(true);
              /* 遠心力とハンドルの向きは、いつもそろう */
              expect(
                shots.every((s) => s.ay * s.wheel >= 0),
                name,
              ).toBe(true);
            }
  });
});

describe('例', () => {
  it('名前と中身が重ならず、2 台の形が違い、選べる範囲に収まる', () => {
    expect(new Set(EXAMPLES.map((e) => e.name)).size).toBe(EXAMPLES.length);
    expect(EXAMPLES[OWN]).toBeUndefined();
    for (const e of EXAMPLES) {
      expect(e.a).not.toBe(e.b);
      expect(nameOf(e.a) && nameOf(e.b)).toBeTruthy();
      expect(e.v).toBeGreaterThanOrEqual(V.min);
      expect(e.v).toBeLessThanOrEqual(V.max);
      expect(e.r).toBeGreaterThanOrEqual(R.min);
    }
  });
});

describe('遠心力の矢印', () => {
  const still = { turn: 0, tilt: 0 };
  /** 映像の大きさ [px]。幅 412 と 1440 の画面で測った値 */
  const SIZES = [
    [412, 620, true],
    [1385, 520, false],
  ] as const;
  /** 倍率は 2 コマおきに調べて決めるので、間のコマの分だけ MARGIN より小さくなる [px] */
  const SAFE = MARGIN - 2;
  /** 矢印の先から映像の左右の端までの、いちばん短い距離 [px] */
  function room({ runs }: Pair, rects: readonly Rect[]): { room: number; per: number } {
    const per = arrowScale(runs, rects, still);
    let least = 1e9;
    runs.forEach((r, i) => {
      const rect = rects[i];
      for (const c of r.shots) {
        const at = forceArrow(projector(camOf('back', r, c, rect, still), rect), c, rect, per);
        for (const p of at ?? []) least = Math.min(least, p.x - rect.x, rect.x + rect.w - p.x);
      }
    });
    return { room: least, per };
  }
  it.each(SIZES)('幅 %i の映像で、速度 30〜120 km/h のどの時刻でも端に掛からない', (w, h, stack) => {
    const rects = panes(w, h, stack);
    for (let v = V.min; v <= V.max; v += 10)
      for (const r of [40, 150])
        for (const road of ['dry', 'wet'] as const)
          for (const course of ['bend', 's'] as const) {
            const got = room(
              run2({ v, r, l: 50, road, course, pace: 'keep', a: 'arc' as ShapeId, b: 'tight' as ShapeId }),
              rects,
            );
            expect(got.room, `${v} km/h R${r} ${road} ${course}`).toBeGreaterThan(SAFE);
            expect(got.per).toBeGreaterThan(1);
          }
  });
  it.each(SIZES)('幅 %i の映像で、すべての例の矢印が端に掛からない', (w, h, stack) => {
    for (const e of EXAMPLES) expect(room(run2(e), panes(w, h, stack)).room, e.name).toBeGreaterThan(SAFE);
  });
});

describe('音の大きさ', () => {
  const fs = 24000,
    tables = bank(
      fs,
      NODES.map((n) => render(n, true, fs)),
      NODES.map((n) => render(n, false, fs)),
    );
  /** 左右へ振り分けて足した音の最大。寄せ方は StereoPannerNode と同じ計算 */
  function peak(e: Setup): { most: number; sound: number } {
    const { runs, t1 } = run2(e),
      track = { runs, mu: MU[e.road], wet: e.road === 'wet', t1 },
      voices = [0, 1].map((i) => new Voice(tables, i)),
      len = fs / 10,
      near = Math.cos((0.2 * Math.PI) / 2),
      far = Math.sin((0.2 * Math.PI) / 2);
    let most = 0,
      sum = 0,
      n = 0;
    for (let t = -2; t < Math.min(t1, 9); t += 0.1) {
      const y = [new Float32Array(len), new Float32Array(len)];
      compose(voices, y, track, t, 1, fs);
      for (let i = 0; i < len; i++) {
        const [a, b] = [y[0][i], y[1][i]];
        most = Math.max(most, Math.abs(a * near + b * far), Math.abs(a * far + b * near));
        sum += a * a;
        n++;
      }
    }
    return { most, sound: Math.sqrt(sum / n) };
  }
  it.each(EXAMPLES.map((e) => [e.name, e] as const))('%s: 既定の音量で割れない', (_, e) => {
    const { most, sound } = peak(e);
    expect(sound).toBeGreaterThan(0.01);
    expect(most).toBeLessThan(0.7);
  });
  it('最高速度・最もきついカーブでも割れない', () => {
    for (const road of ['dry', 'wet'] as const)
      expect(
        peak({ v: V.max, r: R.min, l: 5, road, course: 's', pace: 'keep', a: 'arc', b: 'tight' }).most,
      ).toBeLessThan(0.7);
  });
  it('走りの終わりで音が消える', () => {
    const { runs, t1 } = run2(EXAMPLES[0]),
      y = [new Float32Array(fs / 10), new Float32Array(fs / 10)],
      voices = [0, 1].map((i) => new Voice(tables, i));
    compose(voices, y, { runs, mu: 0.7, wet: false, t1 }, t1 - 0.05, 1, fs);
    expect(Math.abs(y[0].at(-1) ?? 1)).toBe(0);
  });
});

/* ---------- 音を止める ---------- */
class Param {
  value = 1;
  goal: number | null = null;
  setValueAtTime(): void {}
  linearRampToValueAtTime(): void {}
  cancelScheduledValues(): void {}
  setTargetAtTime(v: number): void {
    this.goal = v;
  }
}
/** 使う属性だけを持つ、音のノードの代わり */
class FakeNode {
  readonly gain = new Param();
  readonly pan = new Param();
  readonly threshold = new Param();
  readonly knee = new Param();
  readonly ratio = new Param();
  readonly attack = new Param();
  readonly release = new Param();
  buffer: unknown;
  onended: (() => void) | null = null;
  readonly to: FakeNode[] = [];
  connect(n: FakeNode): FakeNode {
    this.to.push(n);
    return n;
  }
  disconnect(): void {
    this.to.length = 0;
  }
  start(): void {
    FakeAc.last.started.push(this);
  }
}
class FakeAc {
  static last: FakeAc;
  state: AudioContextState = 'suspended';
  readonly sampleRate = 8000;
  currentTime = 0;
  readonly destination = new FakeNode();
  readonly started: FakeNode[] = [];
  constructor() {
    FakeAc.last = this;
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  createGain = () => new FakeNode();
  createChannelSplitter = () => new FakeNode();
  createStereoPanner = () => new FakeNode();
  createDynamicsCompressor = () => new FakeNode();
  /** 出口のリミッタに短く通す音（master-out.ts） */
  createConstantSource = () => ({
    offset: {},
    connect: () => undefined,
    start: () => undefined,
    stop: () => undefined,
  });
  createBufferSource = () => new FakeNode();
  createBuffer = (n: number, len: number) => {
    const d = Array.from({ length: n }, () => new Float32Array(len));
    return { getChannelData: (i: number) => d[i] };
  };
}

describe('音を止める', () => {
  let sound: Sound, clock: Clock, ac: FakeAc;
  /** 60 分の 1 秒ずつ、映像と音の時計を進める */
  const go = (sec: number): void => {
    for (let i = 0; i < sec * 60; i++) {
      if (ac.state === 'running') ac.currentTime += 1 / 60;
      clock.step(1 / 60);
    }
  };
  /** 鳴っている流れの、捨てるときに絞る音量。音源 → tail → fade → off の順につながる */
  const off = (): FakeNode => {
    const s = ac.started.at(-1);
    if (!s) throw new Error('鳴っていない');
    return s.to[0].to[0].to[0];
  };
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', FakeAc);
    vi.stubGlobal('Worker', undefined);
    vi.stubGlobal('document', { addEventListener: () => undefined, removeEventListener: () => undefined });
    sound = new Sound(-10);
    clock = new Clock(sound, true);
    const { runs, t0, t1 } = run2(EXAMPLES[0]);
    sound.load({ runs, mu: MU.dry, wet: false, t1 });
    clock.load(t0, t1, -2);
    clock.ready = true;
    sound.set(true);
    ac = FakeAc.last;
    await vi.runAllTimersAsync();
    expect(sound.ready).toBe(true);
    go(0.5);
    expect(ac.started.length).toBeGreaterThan(4);
    expect(off().gain.goal).toBeNull();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** 止める操作。次のコマを待たずに止まるもの */
  const STOPS: readonly (readonly [string, () => void])[] = [
    ['一時停止', () => clock.play(false)],
    ['ページを隠す', () => clock.hide(true)],
    ['「音」を切る', () => sound.set(false)],
  ];
  it.each(STOPS)('%sと、その場で絞り、0.5 秒後に AudioContext を休ませる', (_, stop) => {
    const flow = off(),
      n = ac.started.length;
    stop();
    expect(flow.gain.goal).toBe(0);
    vi.advanceTimersByTime(250);
    expect(flow.to).toHaveLength(0);
    expect(ac.state).toBe('running');
    vi.advanceTimersByTime(300);
    expect(ac.state).toBe('suspended');
    go(1);
    expect(ac.started).toHaveLength(n);
  });
  it('時刻のバーを押している間は鳴らさない', () => {
    const flow = off();
    clock.held = true;
    go(0.05);
    expect(flow.gain.goal).toBe(0);
  });
  it('再開すると、新しい流れで鳴り始める', () => {
    clock.play(false);
    vi.advanceTimersByTime(600);
    const n = ac.started.length;
    clock.play(true);
    go(0.3);
    expect(ac.state).toBe('running');
    expect(ac.started.length).toBeGreaterThan(n);
    expect(off().gain.goal).toBeNull();
  });
  it('休ませる前に再開したら、休ませない', () => {
    clock.hide(true);
    vi.advanceTimersByTime(200);
    clock.hide(false);
    go(0.1);
    vi.advanceTimersByTime(1000);
    expect(ac.state).toBe('running');
  });
  it('条件を変えると、前の音を捨てる', () => {
    const flow = off(),
      { runs, t1 } = run2(EXAMPLES[4]);
    sound.load({ runs, mu: MU.dry, wet: false, t1 });
    expect(flow.gain.goal).toBe(0);
  });
  it('音の時刻と映像の時刻が 0.05 秒より離れない', () => {
    go(2);
    expect(clock.t).toBeGreaterThan(0.3);
    expect(Math.abs(clock.t - (ac.currentTime - 2))).toBeLessThan(0.05);
  });
});
