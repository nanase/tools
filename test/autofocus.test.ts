/** オートフォーカスのページ: 像のずれの式、ずれの測り方、2 つの方式の手順、結果の文、場面の候補 */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import { ContrastAF, Drive, match, PhaseAF, type Sample } from '../src/tools/autofocus/af';
import { noiseOf, signal } from '../src/tools/autofocus/blur';
import { Director } from '../src/tools/autofocus/director';
import { AREA } from '../src/tools/autofocus/figures';
import { STEPS } from '../src/tools/autofocus/how';
import {
  blurOf,
  COC,
  depth,
  F,
  focusDist,
  HALF,
  imageAt,
  moveOf,
  NEAR,
  pupil,
  S_MAX,
  S_MIN,
  SENSOR,
  shiftOf,
} from '../src/tools/autofocus/optic';
import { type Item, items } from '../src/tools/autofocus/photos';
import { distance, inFocus, LONGEST, reading, result, type State, stage } from '../src/tools/autofocus/say';
import { SCENES } from '../src/tools/autofocus/scenes';

const PITCH = 1 / 30,
  n = Math.round(AREA.w / PITCH),
  m = Math.round(AREA.search / PITCH),
  ROWS = 78;
type Pattern = (x: number, y: number) => number;
/** 不規則な明暗。細かさの違う波を重ねる */
const TEXTURE: Pattern = (x) =>
  1 + 0.25 * Math.sin(3.1 * x + 0.4) + 0.2 * Math.sin(7.3 * x + 1.7) + 0.15 * Math.sin(13.9 * x + 2.2);

/** 距離 u の平らな面を写した信号。半円の中の点ごとに像をずらして足す */
const camera = (pattern: Pattern, u: number, N: number, noise = 0.0012) => {
  const rand = mulberry32(3),
    /* 半円の中の点（半径 1）。左半分だけを取り、右半分は符号を反対にする */
    pts = Array.from({ length: 40 }, (_, i) => {
      const r = Math.sqrt((i + 0.5) / 40),
        a = i * 2.399963;
      return [-Math.abs(r * Math.cos(a)), r * Math.sin(a)] as const;
    });
  return (s: number): Sample => {
    const cols = n + 2 * m,
      r = blurOf(u, s, N) / 2,
      side = (k: 1 | -1): Float32Array =>
        Float32Array.from({ length: cols * ROWS }, (_, i) => {
          const x = ((i % cols) - cols / 2) * PITCH,
            y = Math.floor(i / cols) * PITCH;
          return pts.reduce((sum, [a, b]) => sum + pattern(x + k * a * r, y + b * r), 0) / pts.length;
        });
    return signal(side(1), side(-1), { cols, rows: ROWS, n, m, lo: 0, hi: cols }, noise, rand);
  };
};
const run = (K: typeof PhaseAF | typeof ContrastAF, s: number, read: (s: number) => Sample, N: number) => {
  const af = new K(s, read, () => N);
  af.start();
  for (let i = 0; i < 5000 && (af.busy || !af.drive.idle); i++) af.step(1 / 480);
  return af;
};

describe('薄いレンズ', () => {
  it('像の位置とピントの合う距離は互いに逆の計算になる', () => {
    for (const u of [0.9, 2.5, 10, 300]) expect(focusDist(imageAt(u))).toBeCloseTo(u, 6);
    expect(imageAt(Infinity)).toBe(F);
    expect(focusDist(F)).toBe(Infinity);
    expect(S_MAX).toBeCloseTo(imageAt(NEAR), 9);
  });
  it('半円の重心の間隔は直径の約 0.42 倍', () => {
    /* 半径 1 の半円を細く分けて重心を数値で求める */
    let area = 0,
      moment = 0;
    for (let i = 0; i < 2000; i++) {
      const x = (i + 0.5) / 2000,
        h = 2 * Math.sqrt(1 - x * x);
      area += h;
      moment += h * x;
    }
    expect(HALF).toBeCloseTo(moment / area, 4);
  });
  it('ピントが合えば像はずれず、外れた向きで符号が変わる', () => {
    expect(shiftOf(3, imageAt(3), 2)).toBeCloseTo(0, 12);
    expect(shiftOf(1, imageAt(3), 2)).toBeGreaterThan(0);
    expect(shiftOf(30, imageAt(3), 2)).toBeLessThan(0);
  });
  it('像のずれから計算した量だけ動かすと、ちょうどピントが合う', () => {
    for (const N of [1.4, 5.6])
      for (const u of [0.95, 2, 40])
        for (const s of [S_MIN, imageAt(1.5), S_MAX])
          expect(s + moveOf(shiftOf(u, s, N), s, N)).toBeCloseTo(imageAt(u), 9);
  });
  it('絞ると像のずれは小さくなり、ピントの合う幅は広がる', () => {
    expect(shiftOf(2, S_MIN, 2.8)).toBeCloseTo(shiftOf(2, S_MIN, 1.4) / 2, 9);
    expect(depth(90, 2.8)).toBeCloseTo(depth(90, 1.4) * 2, 9);
    expect((pupil(2) * depth(90, 2)) / 90).toBeCloseTo(COC, 9);
  });
});

describe('ずれの測り方', () => {
  it.each([
    [2.5, 1.4],
    [1.2, 2.8],
    [30, 1.4],
  ])('距離 %s m・F%s の像のずれが、式の値と合う', (u, N) => {
    const s = imageAt(u * 1.25),
      r = match(camera(TEXTURE, u, N)(s));
    expect(r.ok).toBe(true);
    expect(Math.abs(r.shift - shiftOf(u, s, N))).toBeLessThan(0.04);
  });
  it('模様のない面と横じまでは決まらない', () => {
    const s = imageAt(3);
    expect(match(camera(() => 1, 2, 1.4)(s)).ok).toBe(false);
    expect(match(camera((_, y) => 1 + 0.4 * Math.sin(9 * y), 2, 1.4)(s)).ok).toBe(false);
  });
  it('同じ模様の繰り返しでは、今の位置に近いほうの 1 つ隣を選ぶ', () => {
    /* 周期 0.8 mm の縦じま。本当のずれは 0.6 mm なので、反対向きの −0.2 mm でも重なる */
    const stripes: Pattern = (x) => 1 + 0.5 * Math.sin((2 * Math.PI * x) / 0.8),
      cols = n + 2 * m,
      row = (d: number) => Float32Array.from({ length: cols * 4 }, (_, i) => stripes((i % cols) * PITCH + d, 0)),
      r = match(signal(row(0), row(0.6), { cols, rows: 4, n, m, lo: 0, hi: cols }, 0, () => 0.5));
    expect(r.ok).toBe(true);
    expect(Math.abs(r.shift)).toBeCloseTo(0.2, 1);
  });
  it('写真の端では、外にはみ出した列を除いて測る', () => {
    const s = imageAt(3),
      full = camera(TEXTURE, 2, 1.4, 0)(s),
      cut = (y: Float32Array) => y.map((v, i) => (i < full.L.length - 60 ? v : Number.NaN)),
      r = match({ ...full, L: cut(full.L), R: cut(full.R) });
    expect(r.ok).toBe(true);
    expect(r.shift).toBeCloseTo(shiftOf(2, s, 1.4), 1);
  });
  it('暗くなるとノイズが増え、暗すぎると決まらない', () => {
    expect(noiseOf(10, 1.4)).toBeCloseTo(noiseOf(12, 1.4) * 2, 9);
    expect(noiseOf(12, 2.8)).toBeCloseTo(noiseOf(12, 1.4) * 2, 9);
    const faint: Pattern = (x, y) => 1 + 0.02 * (TEXTURE(x, y) - 1);
    expect(match(camera(faint, 2, 1.4, 0)(imageAt(3))).shift).toBeCloseTo(shiftOf(2, imageAt(3), 1.4), 1);
    expect(match(camera(faint, 2, 1.4, 0.5)(imageAt(3))).ok).toBe(false);
  });
});

describe('ピント合わせの手順', () => {
  it('レンズは速さと加速度の上限を守り、目標で止まる', () => {
    const d = new Drive(S_MIN);
    d.go(90);
    let v = 0;
    for (let i = 0; i < 1000 && !d.idle; i++) {
      d.step(1 / 1000);
      expect(Math.abs(d.v)).toBeLessThanOrEqual(d.vmax + 1e-9);
      if (!d.idle) expect(Math.abs(d.v - v)).toBeLessThanOrEqual(d.acc / 1000 + 1e-9);
      v = d.v;
    }
    expect(d.s).toBe(90);
    expect(d.idle).toBe(true);
    d.go(1000);
    expect(d.target).toBe(S_MAX);
  });
  it('位相差方式は 1 回の移動でほぼ合い、コントラスト方式より早く終わる', () => {
    const N = 2,
      read = camera(TEXTURE, 2.5, N),
      from = imageAt(1.6),
      p = run(PhaseAF, from, read, N),
      c = run(ContrastAF, from, read, N);
    expect(p.phase).toBe('done');
    expect(p.reads).toBeLessThanOrEqual(3);
    expect(Math.abs(p.drive.s - imageAt(2.5))).toBeLessThan(depth(from, N));
    expect(c.phase).toBe('done');
    expect(Math.abs(c.drive.s - imageAt(2.5))).toBeLessThan(0.12);
    expect(p.time).toBeLessThan(c.time / 2);
  });
  it('模様のない面では端から端まで探し、元の位置へ戻る', () => {
    const from = imageAt(2),
      af = run(
        PhaseAF,
        from,
        camera(() => 1, 5, 1.4),
        1.4,
      );
    expect(af.phase).toBe('fail');
    expect(af.drive.s).toBeCloseTo(from, 9);
  });
  it('動く範囲から外れる答えは捨て、結果に残さない', () => {
    /* いちばん近い撮影距離より手前の面 */
    const af = new PhaseAF(imageAt(1), camera(TEXTURE, 0.7, 4), () => 4);
    af.start();
    while (af.reads < 1) af.step(1 / 480);
    expect(af.last?.ok).toBe(true);
    expect(af.phase).toBe('scan');
    expect(af.first).toBeNull();
  });
  it('動きを減らす設定では、最後まで一度に進める', () => {
    const af = new PhaseAF(imageAt(1.6), camera(TEXTURE, 2.5, 2), () => 2),
      dir = new Director(af);
    dir.start();
    let steps = 0;
    dir.finish(() => steps++);
    expect(af.phase).toBe('done');
    expect(dir.active).toBe(false);
    expect(dir.hold).toBeNull();
    expect(steps).toBeGreaterThan(5);
  });
});

describe('結果の文', () => {
  const base: State = {
    phase: 'done',
    s: imageAt(10),
    N: 1.4,
    delta: 0,
    things: [
      { name: '金網', u: 1.5 },
      { name: 'シマウマ', u: 10 },
    ],
    spot: null,
  };
  it('距離は近いほど細かく書き、計算した距離は 50 m より先を分けない', () => {
    expect([0.98, 2.5, 25, 3000, Infinity].map(distance)).toEqual(['0.98 m', '2.5 m', '25 m', '3 km', '∞']);
    expect(reading(imageAt(80))).toBe('50 m 以上');
    expect(reading(imageAt(2.5))).toBe('2.5 m');
  });
  it('合った物と、ぼけている物を伝える', () => {
    expect(inFocus(base.things, base.s, 1.4)?.name).toBe('シマウマ');
    expect(inFocus(base.things, imageAt(3), 1.4)).toBeUndefined();
    expect(result(base)).toEqual(['ok', 'シマウマ（10 m）にピントが合いました。金網（1.50 m）は大きくぼけています。']);
  });
  it('コントラスト方式が別の物に合ったときだけ、その物も伝える', () => {
    expect(result({ ...base, other: imageAt(1.5) })[1]).toContain('コントラスト方式は金網（1.50 m）に合いました。');
    expect(result({ ...base, other: base.s })[1]).not.toContain('コントラスト方式');
    const wall = { ...base, phase: 'fail' as const, s: imageAt(2), things: [{ name: 'ブラインド', u: 4 }] };
    expect(result({ ...wall, other: imageAt(4) })[1]).toContain('コントラスト方式はブラインド（4.0 m）に合いました。');
  });
  it('同じ模様の 1 つ隣を測ってから合ったときは、そのことも伝える', () => {
    const grid = { k: 'grid', name: '縦格子', x: 0, y: 0, u: 5, why: 'grid' as const },
      o: State = { ...base, s: imageAt(5), things: [{ name: '縦格子', u: 5 }], spot: grid };
    expect(result({ ...o, slip: true })[1]).toContain('1 本隣の模様とのずれ');
    expect(result(o)[1]).not.toContain('1 本隣');
    expect(result({ ...o, s: imageAt(3) })[0]).toBe('ng');
  });
  it('測れない理由は、候補の場所の理由・暗さ・明暗差から選ぶ', () => {
    const fail: State = { ...base, phase: 'fail', s: imageAt(3), sharp: 0 };
    expect(result(fail)).toEqual(['ng', '模様がないので、ずれを測れません。レンズは元の位置へ戻しました。']);
    expect(result({ ...fail, sharp: 1, dark: true })[1]).toContain('暗くて');
    expect(result({ ...fail, spot: { k: 'grid', name: '縦格子', x: 0, y: 0, u: 5, why: 'grid' } })[1]).toContain(
      '同じ模様',
    );
    expect(result({ ...fail, back: true })[1]).toContain('戻しています');
    expect(result({ ...fail, sharp: 1 })[1]).toContain('混ざり');
    expect(result({ ...fail, sharp: 1, things: [{ name: '壁', u: 5 }] })[1]).toContain('横じま');
  });
  it('高さを取っておく文は、候補の場所のどの結果よりも長い', () => {
    for (const { k, spots } of SCENES)
      for (const spot of spots)
        for (const l of items(k))
          for (const phase of ['done', 'fail'] as const) {
            const things = [
              { name: spot.name, u: spot.u },
              { name: l.nm, u: l.u },
            ];
            const [, t] = result({ ...base, phase, s: imageAt(spot.u), things, spot, other: imageAt(l.u) });
            expect(t.length, t).toBeLessThanOrEqual(LONGEST.length);
          }
  });
  it('途中の文は、測る・動かす・探すで替わる', () => {
    expect(stage(base, true, 1)[1]).toContain('重なる位置を探しています');
    expect(stage(base, true, 2)[1]).toContain('もう一度測って');
    expect(stage({ ...base, phase: 'move', delta: -1.234 }, false, 1)[1]).toContain(
      '1.23 mm だけ、レンズを撮像素子側へ',
    );
    expect(stage({ ...base, phase: 'scan' }, false, 1)[0]).toBe('on');
    expect(stage({ ...base, phase: 'read' }, false, 0)[1]).toContain('読み取って');
    expect(stage({ ...base, phase: 'idle' }, false, 0)[0]).toBe('');
  });
});

describe('場面', () => {
  it('合わせる場所の四角は、写真からはみ出さない', () => {
    for (const { spots } of SCENES)
      for (const { x, y } of spots) {
        expect(Math.abs(x) + AREA.w / 2).toBeLessThanOrEqual(SENSOR.w / 2);
        expect(Math.abs(y) + AREA.h / 2).toBeLessThanOrEqual(SENSOR.h / 2);
      }
  });
  it.each(SCENES.map((s) => [s.k, s.spots] as const))('%s: 候補の距離には写真の層がある', (k, spots) => {
    const ls = items(k),
      covers = (l: Item, x: number, y: number) => x > l.x && x < l.x + l.w && y > l.y && y < l.y + l.h;
    expect(ls.length).toBeGreaterThan(3);
    for (const p of spots) expect(ls.some((l) => l.u === p.u && covers(l, p.x, p.y))).toBe(true);
  });
});

describe('しくみ', () => {
  it('図の横幅をそろえ、動く部品はすべて動く時間を持つ', () => {
    for (const { fig } of STEPS) {
      expect(fig).toContain('viewBox="0 0 160 86"');
      for (const [tag] of (fig ?? '').matchAll(/<[^>]*af-k-[^>]*>/g)) expect(tag).toContain('--how-e:');
    }
  });
});
