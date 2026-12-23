import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FACE, WHEEL_R } from '../src/tools/kalman/scenery';
import { Track, type TrackState } from '../src/tools/kalman/track';
import { type FakeEl, installDom } from './snapshot/support';

let small = false;
beforeEach(() => {
  installDom();
  vi.stubGlobal('matchMedia', () => ({ matches: small, addEventListener: () => undefined }));
  small = false;
});

const state = (o: Partial<TrackState>): TrackState => ({ cam: 0, tru: 0, est: 0, sd: 0.1, zs: [], pred: false, ...o });
const nums = (s: string | null) => [...(s ?? '').matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
const all = (e: FakeEl): FakeEl[] => [e, ...e.children.flatMap(all)];
function make() {
  const svg = document.createElementNS('', 'svg') as unknown as FakeEl,
    track = new Track(svg as unknown as SVGSVGElement);
  const by = (cls: string) => all(svg).filter((e) => e.getAttribute('class')?.split(' ')[0] === cls),
    at = (cls: string) => nums(by(cls)[0].getAttribute('d'));
  /** 数字と目盛りから、位置 p [m] の図の x を読む */
  const read = (p: number) => {
    const L = by('kl-num').map((e) => [
        Number.parseFloat(e.textContent.replace('−', '-')),
        Number(e.getAttribute('x')),
      ]),
      [a, b] = [L[0], L[L.length - 1]];
    return a[1] + ((p - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
  };
  const cart = () => {
    const wheel = all(svg).find((e) => e.getAttribute('transform')?.includes('rotate'));
    return svg.children.find((e) => wheel && e.children.includes(wheel)) as FakeEl;
  };
  return { svg, track, by, at, read, cart };
}

const PLACES = [0, 3.37, -4.81, 128.4, -1870.25];

describe('線路と台車の図', () => {
  for (const w of ['広い画面', '狭い画面'])
    it(`${w}で、光の当たる所・本当の位置の線・台車・目盛りが同じ位置を指す`, () => {
      small = w === '狭い画面';
      const t = make();
      for (const tru of PLACES)
        for (const off of [-3, 0, 2.6]) {
          t.track.draw(state({ cam: tru + off, tru }));
          const line = t.at('kl-tru')[0];
          expect(line).toBeCloseTo(t.read(tru), 0);
          expect(nums(t.cart().getAttribute('transform'))[0]).toBeCloseTo(line, 0);
          const beam = t.at('kl-beam');
          expect(beam[beam.length - 1] - FACE).toBeCloseTo(line, 0);
        }
    });
  it('推定・±2σ・観測の印も、目盛りの上の値の位置に出る', () => {
    const t = make();
    for (const p of PLACES) {
      t.track.draw(state({ cam: p + 1, tru: p, est: p + 0.4, sd: 0.25, zs: [p - 0.5, p + 0.9] }));
      expect(t.at('kl-est')[0]).toBeCloseTo(t.read(p + 0.4), 0);
      const [a, , b] = t.at('kl-w');
      expect(a).toBeCloseTo(t.read(p - 0.1), 0);
      expect(b).toBeCloseTo(t.read(p + 0.9), 0);
      expect(t.by('kl-obs').map((e) => nums(e.getAttribute('transform'))[0])).toEqual([
        expect.closeTo(t.read(p - 0.5), 0),
        expect.closeTo(t.read(p + 0.9), 0),
      ]);
    }
  });
  it('目盛りの長い線は 5 m の倍数にある', () => {
    const t = make();
    for (const cam of [0.3, 7.9, -12.2]) {
      t.track.draw(state({ cam }));
      const e = t.by('kl-ruler').find((x) => x.getAttribute('transform')) as FakeEl,
        dx = nums(e.getAttribute('transform'))[0];
      for (const m of (e.getAttribute('d') ?? '').matchAll(/M([\d.]+) [\d.]+v8/g)) {
        const x = dx + Number(m[1]),
          p = (x - t.read(0)) / (t.read(1) - t.read(0));
        expect(Math.abs(p / 5 - Math.round(p / 5))).toBeLessThan(0.01);
      }
    }
  });
  it('図の端と省略の印に掛かる数字は出さない', () => {
    for (const [w, sx, W, cw] of [
      [false, 96, 800, 6.9],
      [true, 78, 480, 9],
    ] as const) {
      small = w;
      const t = make();
      for (let cam = -1006; cam < -996; cam += 0.13) {
        t.track.draw(state({ cam }));
        const seen = t.by('kl-num').filter((e) => e.getAttribute('visibility') === 'visible');
        expect(seen.length).toBeGreaterThan(2);
        for (const e of seen) {
          const x = Number(e.getAttribute('x')),
            half = (e.textContent.length * cw) / 2;
          expect(x - half).toBeGreaterThan(sx + 6.7);
          expect(x + half).toBeLessThan(W);
        }
      }
    }
  });
  it('更新の前の段では、推定の代わりに予測の線を出す', () => {
    const t = make();
    t.track.draw(state({ pred: true }));
    expect(t.by('kl-est')).toHaveLength(0);
    expect(t.by('kl-pri')).toHaveLength(1);
    t.track.draw(state({}));
    expect(t.by('kl-est')).toHaveLength(1);
    expect(t.by('kl-pri')).toHaveLength(0);
  });
  it('観測が減ったら、余った印を隠す', () => {
    const t = make(),
      seen = () => t.by('kl-obs').filter((e) => e.getAttribute('visibility') === 'visible').length;
    t.track.draw(state({ zs: [0, 1, 2] }));
    expect(seen()).toBe(3);
    t.track.draw(state({ zs: [1] }));
    expect(seen()).toBe(1);
  });
  it('景色の繰り返しは、どこまで走っても図の左の端より右から始まらない', () => {
    const t = make();
    for (const p of PLACES) {
      t.track.draw(state({ cam: p, tru: p }));
      for (const e of t.svg.children.slice(1, 3)) {
        const x = nums(e.getAttribute('transform'))[0];
        expect(x).toBeLessThanOrEqual(0);
        expect(x).toBeGreaterThan(-901);
      }
    }
  });
  it('車輪は、進んだ長さの分だけ回る', () => {
    const t = make(),
      turn = (tru: number) => {
        t.track.draw(state({ tru }));
        return nums(t.cart().children[0].getAttribute('transform')).at(-1) as number;
      };
    const start = turn(0),
      ppm = t.read(1) - t.read(0);
    expect(turn(0.3) - start).toBeCloseTo((0.3 * ppm * 180) / (Math.PI * WHEEL_R), 0);
  });
});
