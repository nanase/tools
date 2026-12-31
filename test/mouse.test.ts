import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shapes } from '../src/tools/mouse/assemble';
import { BALL, Ball, lit } from '../src/tools/mouse/ball';
import { Drive } from '../src/tools/mouse/drive';
import { STEPS } from '../src/tools/mouse/how';
import { K, Match, R } from '../src/tools/mouse/match';
import { apply, ident, mul, spin } from '../src/tools/mouse/matrix';
import { deskPose, HALF, LIM, MONITOR, PAD, STAND } from '../src/tools/mouse/place';
import {
  detail,
  fpsAt,
  isFaint,
  PITCH,
  Shot,
  SPECS,
  type SpecKey,
  seedNoise,
  shoot,
  subPixel,
  Tracker,
} from '../src/tools/mouse/sensor';
import { MATS, type Mat, makeSurface, type Surface } from '../src/tools/mouse/surface';
import { Surfaces } from '../src/tools/mouse/surfaces';
import { pxPerMm } from '../src/tools/mouse/tracks';
import { stubWorker } from './helpers/fake-page';

const surfaces = Object.fromEntries(MATS.map((m) => [m, makeSurface(m)])) as Record<Mat, Surface>;
const CLEAR = MATS.filter((m) => !isFaint(m));
const FAINT = MATS.filter(isFaint);
beforeEach(() => seedNoise(1));

describe('面の撮影', () => {
  it('明るさのばらつきは、ガラス板と鏡で他の面より 1 桁小さい', () => {
    const middle = (m: Mat): number => {
      const s = new Shot(18),
        d = Array.from({ length: 60 }, (_, k) => detail(shoot(s, surfaces[m], k * 3331, k * 2117)));
      return d.sort((a, b) => a - b)[30];
    };
    expect(middle('wood')).toBeCloseTo(0.1145, 2);
    expect(middle('cloth')).toBeCloseTo(0.0812, 2);
    expect(middle('paper')).toBeCloseTo(0.0519, 2);
    for (const m of FAINT) expect(middle(m), m).toBeLessThan(0.007);
  });
  it('持ち上げると陰影が消える', () => {
    const s = new Shot(18);
    expect(detail(shoot(s, surfaces.wood, 40000, 21000, 2))).toBeLessThan(0.0045);
  });
});

/** 決まった動きで n 回撮って比べ、実際の動きと一致した回数 */
function agreed(m: Mat, n: number): number {
  const a = new Match(surfaces[m]);
  let ok = 0;
  for (let i = 0; i < n; i++) {
    a.next();
    if (a.best[0] === a.real[0] && a.best[1] === a.real[1]) ok++;
  }
  return ok;
}
describe('動きの検出', () => {
  it('なし・布・紙では、いつも実際の動きと一致する', () => {
    for (const m of CLEAR) expect(agreed(m, 80), m).toBe(80);
  });
  it('ガラス板と鏡では、実際の動きと違う位置を選ぶことがある', () => {
    for (const m of FAINT) {
      const n = agreed(m, 80);
      expect(n, m).toBeGreaterThan(20);
      expect(n, m).toBeLessThan(75);
    }
  });
  it('一番よく合う位置に置いた時点で答えを出す', () => {
    const a = new Match(surfaces.cloth);
    a.next();
    expect(a.found).toBe(false);
    expect(a.put(...a.best)).toBe(true);
    expect(a.found).toBe(true);
    expect(a.put(...a.best)).toBe(false);
  });
  it('ガラス板では、すべての位置を比べ終わるまで答えを出さない', () => {
    const a = new Match(surfaces.glass);
    a.next();
    expect(a.put(...a.best)).toBe(false);
    a.scan();
    let t = 0;
    while (!a.step(0.05)) t += 0.05;
    expect(t).toBeCloseTo((K * K) / 34, 0);
    expect(a.seen.every(Boolean)).toBe(true);
    expect(a.at).toEqual(a.best);
    expect(a.scanning).toBe(false);
  });
  it('ガラス板でも、手ですべての位置に置けば答えを出す', () => {
    const a = new Match(surfaces.glass);
    a.next();
    const got: boolean[] = [];
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) got.push(a.put(x, y));
    expect(got.filter(Boolean)).toHaveLength(1);
    expect(a.found).toBe(true);
  });
  it('直前の向きを、比べる範囲に収まる動きに直して引き継ぐ', () => {
    const a = new Match(surfaces.wood);
    a.hand(surfaces.wood, 5000, 6000, [30, -10]);
    expect(a.handed).toBe(true);
    expect(a.real).toEqual([3, -1]);
    a.hand(surfaces.wood, 5000, 6000, [0, 0]);
    expect(a.handed).toBe(false);
    expect(Math.max(...a.real.map(Math.abs))).toBeLessThanOrEqual(R);
  });
  it('1 画素未満の位置を放物線の底から求める', () => {
    const f = (x: number): number => 3 * (x - 0.3) ** 2 + 1;
    expect(subPixel(f(-1), f(0), f(1))).toBeCloseTo(0.3, 9);
  });
});

/** 8 つの向きへ 10 mm 動かし、検出した長さの割合を小さい順に返す */
function follow(key: SpecKey, m: Mat, v: number): number[] {
  const spec = SPECS[key],
    fps = fpsAt(spec, v),
    n = Math.floor((10000 * fps) / (v * 1e6));
  return Array.from({ length: 8 }, (_, a) => {
    const t = new Tracker(spec),
      ux = Math.cos((a * Math.PI) / 4),
      uy = Math.sin((a * Math.PI) / 4);
    for (let i = 0; i < n; i++) {
      const d = (i * v * 1e6) / fps;
      t.step(surfaces[m], 777 + a * 9300 + ux * d, 333 + a * 5100 + uy * d, 0);
    }
    return (t.x * ux + t.y * uy) / 10000;
  }).sort((a, b) => a - b);
}
describe('動きの追跡', () => {
  it('ゲーミング用は、なし・布・紙の上で 1 m/s の動きを追う', () => {
    for (const m of CLEAR) {
      const l = follow('fast', m, 1);
      expect(l[0], m).toBeGreaterThan(0.95);
      expect(l[7], m).toBeLessThan(1.05);
    }
  });
  it('一般用は 0.1 m/s を追えて、1 m/s では追えない', () => {
    expect(follow('slow', 'cloth', 0.1)[0]).toBeGreaterThan(0.9);
    expect(follow('slow', 'cloth', 1)[4]).toBeLessThan(0.3);
  });
  it('ガラス板の上では、動いた距離を短く検出する', () => {
    expect(follow('fast', 'glass', 0.3)[4]).toBeLessThan(0.7);
  });
  it('速すぎたときの 2 枚の画像を残す', () => {
    const t = new Tracker(SPECS.slow);
    for (let i = 0; i < 40; i++) t.step(surfaces.cloth, i * 12 * PITCH, 0, 0);
    expect(t.misses).toBeGreaterThan(0);
    expect(t.missed[0].px).not.toEqual(t.missed[1].px);
  });
});

describe('配置とカーソル', () => {
  it('マウスを動かせる範囲は 16:9 で、感度に比例してカーソルが動く', () => {
    const w = LIM[1] - LIM[0],
      h = LIM[3] - LIM[2];
    expect(w / h).toBeCloseTo(16 / 9, 9);
    /* 画面の絵の幅は 1280 px */
    expect((w * pxPerMm(400)) / 1280).toBeCloseTo(0.738, 3);
    expect(pxPerMm(1600)).toBeCloseTo(4 * pxPerMm(400), 9);
  });
  it('範囲のどこに置いても、マウスが面からはみ出さず、台に当たらない', () => {
    expect(LIM[1] + HALF[0]).toBeLessThan(PAD[0] + PAD[2]);
    expect(LIM[3] + HALF[1]).toBeLessThan(PAD[1] + PAD[3]);
    expect(LIM[2] - HALF[1]).toBeGreaterThan(MONITOR.z - STAND.back + STAND.r);
  });
  it('狭い図ほど離れた所から見る', () => {
    expect(deskPose(0.6)[1]).toBeGreaterThan(deskPose(2)[1]);
  });
  it('指に付いていき、範囲の外へは出ない', () => {
    const d = new Drive();
    d.aim(9999, 0);
    for (let i = 0; i < 60; i++) d.step(1 / 60);
    expect(d.x).toBeCloseTo(LIM[1], 2);
    expect(d.atEdge).toBe(true);
    expect(d.still).toBe(true);
  });
  it('動きを減らす設定では、運ぶ途中を 1 コマで済ませる', () => {
    const d = new Drive();
    d.aim(LIM[0], LIM[2]);
    for (let i = 0; i < 60; i++) d.step(1 / 60);
    d.carryHome();
    const goals = new Set<number>();
    for (let i = 0; i < 300 && d.lifting; i++) {
      d.step(1 / 60, true);
      goals.add(d.tx);
    }
    expect(goals.size).toBe(2);
    expect(d.lifting).toBe(false);
  });
  it('持ち上げて中央へ戻す間は面に触れない', () => {
    const d = new Drive();
    d.aim(LIM[0], LIM[2]);
    for (let i = 0; i < 60; i++) d.step(1 / 60);
    d.carryHome();
    let top = 0;
    for (let i = 0; i < 300 && d.lifting; i++) {
      const x = d.x;
      d.step(1 / 60);
      top = Math.max(top, d.lift);
      if (Math.abs(d.x - x) > 0.5) expect(d.touching).toBe(false);
    }
    expect(top).toBeGreaterThan(12);
    expect(d.lifting).toBe(false);
    expect([d.x, d.z, d.lift]).toEqual([expect.closeTo(PAD[0], 1), expect.closeTo(PAD[1], 1), 0]);
  });
});

describe('ボール式', () => {
  it('ローラー 1 回転で、すき間の数の 4 倍を数える', () => {
    const turn = 2 * Math.PI * BALL.roll,
      b = new Ball();
    b.roll(turn, 0);
    expect(b.counts).toEqual([4 * BALL.slots, 0]);
    b.roll(0, (-10 * turn) / BALL.slots / 4);
    expect(b.counts).toEqual([4 * BALL.slots, 10]);
  });
  it('ローラーは、ボールと接する所が同じ向きに動くように回る', () => {
    /* ローラーのボールに面した点は、縦と横のどちらもローラーの座標で −x にある */
    for (const [dx, dz, side, axis] of [
      [0.3, 0, [BALL.r, 0, 0], ident()],
      [0, 0.3, [0, 0, -BALL.r], spin(1, Math.PI / 2)],
    ] as const) {
      const b = new Ball();
      b.roll(dx, dz);
      const ball = apply(b.rot, side)[1],
        roller = apply(mul(axis, spin(2, dx ? b.ax : b.az)), [-BALL.roll, 0, 0])[1];
      expect(Math.abs(ball)).toBeGreaterThan(0.29);
      expect(roller).toBeCloseTo(ball, 2);
    }
  });
  it('A 相と B 相の変わる順が、回る向きで逆になる', () => {
    /** 角度を進めたときの (A, B) の並び。同じ組が続く間は 1 つにまとめる */
    const order = (dir: number): string => {
      const s: string[] = [];
      for (let i = 0; i < 400; i++) {
        const [a, b] = lit((dir * i * 2 * Math.PI) / BALL.slots / 200),
          t = `${Number(a)}${Number(b)}`;
        if (s.at(-1) !== t) s.push(t);
      }
      return s.join(' ');
    };
    /* A 相が先に変わる向きと、B 相が先に変わる向き */
    expect(order(1)).toContain('00 10 11 01 00');
    expect(order(-1)).toContain('00 01 11 10 00');
  });
});

describe('面の用意', () => {
  it('Worker を使えないときは、その場で作って覚えておく', async () => {
    const s = new Surfaces(() => {
        throw new Error('Worker なし');
      }),
      a = await s.get('glass');
    expect(a.mat).toBe('glass');
    expect(await s.get('glass')).toBe(a);
  });
});

describe('面を作る Worker', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const start = () => {
    const w = stubWorker();
    vi.stubGlobal(
      'Worker',
      class extends Worker {
        override terminate(): void {}
      },
    );
    return { w, s: new Surfaces(() => new Worker('')) };
  };
  it('Worker が返した面を渡す', async () => {
    const { w, s } = start(),
      a = s.get('cloth');
    w.send(surfaces.cloth);
    expect(await a).toBe(surfaces.cloth);
    expect(await s.get('cloth')).toBe(surfaces.cloth);
  });
  it('Worker が失敗したら、待っている面と次の面をその場で作る', async () => {
    const { w, s } = start(),
      a = s.get('cloth');
    w.gone();
    expect((await a).mat).toBe('cloth');
    expect((await s.get('paper')).mat).toBe('paper');
  });
});

describe('図', () => {
  it('立体の形は、位置と法線の 6 つの数の列になっている', () => {
    for (const [name, v] of Object.entries(shapes())) {
      expect(v.length % 6, name).toBe(0);
      expect(v.every(Number.isFinite), name).toBe(true);
    }
  });
  it('しくみは 4 段で、どれも押すと動く', () => {
    expect(STEPS).toHaveLength(4);
    for (const s of STEPS) {
      expect(s.anim, s.h).toBeGreaterThan(0);
      expect(s.fig, s.h).toMatch(/mus-k-/);
      expect(s.fig, s.h).not.toMatch(/NaN|undefined/);
    }
  });
});
