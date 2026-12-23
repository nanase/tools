/** フォーカシングマスクの 2 つの図（マスクの板、光の通り道）が、像の計算と同じ形・同じ向きになること */
import { describe, expect, it } from 'vitest';
import { sectionAt, sections, spot, uppers } from '../src/tools/focusing-mask/geometry';
import {
  type Beam,
  beam,
  beamsOf,
  hitSpan,
  near,
  pass,
  ray,
  SEC_OFF,
  shared,
  tubeOf,
  widen,
} from '../src/tools/focusing-mask/light-path';
import { type Mask, type MaskKind, type Scope, transmit } from '../src/tools/focusing-mask/mask';
import { isWhole, mouthOf, plateOf } from '../src/tools/focusing-mask/mask-plate';
import { beamNames } from '../src/tools/focusing-mask/text';

const KINDS: MaskKind[] = ['none', 'bahtinov', 'tri', 'carey', 'hartmann', 'scheiner', 'jwst', 'image'];
const FORMS = ['refr', 'newt', 'sct'] as const;
/* 左上の四分円だけが開いた、左右にも上下にも対称でない画像 */
const CORNER = {
  n: 8,
  a: Float32Array.from({ length: 64 }, (_, i) => (i % 8 < 4 && i < 32 ? 1 : 0)),
  key: 'corner',
};
const mask = (kind: MaskKind, rot = 0, p: Partial<Mask> = {}): Mask => ({
  kind,
  p: 0.12,
  th: (20 * Math.PI) / 180,
  duty: 0.5,
  bar: 0.04,
  rot: (rot * Math.PI) / 180,
  holes: 3,
  hd: 0.3,
  hr: 0.6,
  img: kind === 'image' ? CORNER : undefined,
  ...p,
});
const NEWT: Scope = { obs: 0.3, vanes: 4, vw: 0.02 };
const ROTS = [0, 25, -70, 90];
const topsOf = (sc: Scope, m: Mask) => {
  const S = sections(sc, m, undefined, 200);
  return { S, tops: uppers(sc, m) };
};

describe('マスクの板の表', () => {
  it.each(KINDS)('%s: 開いた所と副鏡の影が、像の計算に使う透過率と同じ向きになる', (kind) => {
    const n = 60,
      px = 2 / n;
    for (const rot of ROTS)
      for (const m of [mask(kind, rot), mask(kind, rot, { flip: true, whole: true })]) {
        const p = plateOf(NEWT, m, n),
          mouth = mouthOf(NEWT, m, n),
          o = (p.N - n) / 2;
        let diff = 0;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const want = transmit(-1 + (i + 0.5) * px, 1 - (j + 0.5) * px, NEWT, m, px),
              t = p.t[j * n + i];
            diff = Math.max(diff, Math.abs(t * mouth[j * n + i] - want));
            /* 板は、開いていない所にある。画像のまま使う正方形の板は、円の外まで続く */
            if (isWhole(m) || Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) < (1.05 * n) / 2)
              expect(p.solid[(j + o) * p.N + i + o]).toBeCloseTo(1 - t, 6);
          }
        /* 開口の外の縁も板。その外は空ける */
        const mid = (p.N >> 1) * p.N;
        expect(p.solid[mid + o - 2]).toBe(1);
        expect(p.solid[mid]).toBeLessThan(1);
        /* 鏡筒の口の縁だけは、板と口の両方でぼかすので差が出る */
        expect(diff).toBeLessThan(0.26);
      }
  });

  it('条件が変わると作り直し、同じなら使い回す', () => {
    const a = plateOf(NEWT, mask('bahtinov'), 40);
    expect(plateOf({ ...NEWT }, mask('bahtinov'), 40)).toBe(a);
    for (const m of [mask('bahtinov', 1), mask('bahtinov', 0, { p: 0.13 }), mask('bahtinov', 0, { flip: true })])
      expect(plateOf(NEWT, m, 40)).not.toBe(a);
    const img = plateOf(NEWT, mask('image'), 40);
    expect(plateOf(NEWT, mask('image', 0, { img: { ...CORNER, key: 'other' } }), 40)).not.toBe(img);
  });
});

describe('光束と区画の色', () => {
  it.each(KINDS)('%s: 開いた所の高さを、その区画と同じ色の光束が通る', (kind) => {
    for (const rot of ROTS) {
      const m = mask(kind, rot),
        { S, tops } = topsOf(NEWT, m),
        beams = beamsOf(S, tops),
        part = sectionAt(NEWT, m);
      let open = 0;
      for (let y = -0.99; y < 1; y += 0.02)
        for (let x = -0.99; x < 1; x += 0.02) {
          if (transmit(x, y, NEWT, m, 0.01) < 1) continue;
          open++;
          const top = tops[part(x, y)];
          expect(beams.some((b) => b.top === top && y > b.y0 - 0.02 && y < b.y1 + 0.02)).toBe(true);
        }
      expect(open).toBeGreaterThan(50);
    }
  });

  it('離れた穴の間のふさがった高さには、光束を作らない', () => {
    /* 90° 回すと、2 つの穴の間に板だけの高さができる */
    const { S, tops } = topsOf({ obs: 0, vanes: 0, vw: 0 }, mask('hartmann', 90)),
      beams = beamsOf(S, tops);
    expect(beams).toHaveLength(3);
    expect(beams.some((b) => b.y0 < 0.26 && b.y1 > 0.26)).toBe(false);
  });

  it('格子の係数を変えても、区画の色が入れ替わらない', () => {
    for (const [kind, rot] of [
      ['tri', 0],
      ['bahtinov', 90],
      ['bahtinov', -90],
    ] as const) {
      const want = uppers(NEWT, mask(kind, rot));
      for (let p = 0.04; p < 0.3; p += 0.01) expect(uppers(NEWT, mask(kind, rot, { p }))).toEqual(want);
    }
  });

  it('凡例の名前は、マスクを回して区画の上下が変わると合わせて変わる', () => {
    const at = (kind: MaskKind, rot: number) => beamNames(kind, uppers(NEWT, mask(kind, rot)));
    expect(at('none', 0)).toEqual(['開口の全体', '']);
    expect(at('bahtinov', 0)).toEqual(['上半分（X 字の光条）', '下半分（中央の光条）']);
    expect(at('bahtinov', 90)).toEqual(['上の区画', '下の区画']);
    expect(at('carey', 0)).toEqual(['上の 2 区画', '下の 2 区画']);
    expect(at('hartmann', 0)).toEqual(['上の穴', '下の 2 つの穴']);
    expect(at('hartmann', 60)).toEqual(['上の 2 つの穴', '下の穴']);
    expect(at('scheiner', 0)).toEqual(['上の穴', '下の穴']);
    expect(at('scheiner', 90)).toEqual(['2 つの穴', '']);
  });
});

describe('望遠鏡の中の光', () => {
  it.each(FORMS)('%s: センサに当たる所の上下が、ピントの前後で像の計算と同じ向きに入れ替わる', (form) => {
    const t = tubeOf(form, 0.3),
      m = mask('hartmann'),
      { S, tops } = topsOf({ obs: 0, vanes: 0, vw: 0 }, m);
    for (const d of [-1, -0.2, 0.2, 1])
      S.forEach((s, i) => {
        const [a, b] = hitSpan(t, s, d * t.trav),
          /* 図は下（上へ折った光では右）が正、計算は上が正 */
          fig = -Math.sign(a + b),
          calc = Math.sign(spot(s, 100, 500, d * 100)[1]);
        expect(fig).toBe(calc);
        expect(fig).toBe(tops[i] === d < 0 ? 1 : -1);
      });
  });

  it.each(FORMS)('%s: どの高さの光も焦点を通り、最後の面までの道とつながる', (form) => {
    const t = tubeOf(form, 0);
    for (const y of [-1, -0.5, 0.4, 1]) {
      const [x0, y0] = ray(t, y).at(-1) as readonly [number, number],
        d = t.up ? t.F[1] - y0 : x0 - t.F[0],
        [x1, y1] = near(t, y, d);
      expect(x1).toBeCloseTo(x0, 6);
      expect(y1).toBeCloseTo(y0, 6);
      expect(near(t, y, 0)).toEqual([t.F[0], t.F[1]]);
    }
  });

  it.each(['newt', 'sct'] as const)('%s: 遮蔽が小さくても、集めた光が副鏡に収まる', (form) => {
    const t = tubeOf(form, 0),
      off = form === 'newt' ? SEC_OFF : 0;
    for (const y of [-1, 1]) {
      const [, v] = ray(t, y).at(-1) as readonly [number, number];
      expect(Math.abs(v - off)).toBeLessThanOrEqual(t.rs);
    }
    /* 副鏡の裏に当たる高さの光は描かない */
    const all: Beam[] = [{ top: true, y0: -1, y1: 1 }],
      cut = pass(t, all);
    expect(cut).toHaveLength(2);
    for (const b of cut) expect(Math.min(Math.abs(b.y0), Math.abs(b.y1))).toBeCloseTo(t.rs / t.R, 9);
    expect(beam(t, cut[0].y0, cut[0].y1).legs).toHaveLength(2);
  });

  it.each(['newt', 'sct'] as const)('%s: 副鏡の脇にある穴の光は残す', (form) => {
    for (const [kind, rot] of [
      ['scheiner', 90],
      ['hartmann', 30],
      ['hartmann', 90],
    ] as const) {
      const m = mask(kind, rot, { hd: 0.18 }),
        { S, tops } = topsOf(NEWT, m),
        beams = beamsOf(S, tops);
      expect(pass(tubeOf(form, NEWT.obs), beams)).toHaveLength(beams.length);
    }
  });

  it('2 色が当たる範囲の重なりを求める', () => {
    expect(
      shared(
        [[0, 3]],
        [
          [-2, 1],
          [2, 5],
          [3, 4],
        ],
      ),
    ).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it('細い当たり所は光軸から遠い側へ広げ、上下の並びを残す', () => {
    expect(widen([0.1, 0.2], 1)).toEqual([0.1, 1.1]);
    expect(widen([-0.1, -0.2], 1)).toEqual([-1.1, -0.1]);
    expect(widen([-0.1, 0.1], 1)).toEqual([-0.5, 0.5]);
    expect(widen([2, -3], 1)).toEqual([-3, 2]);
  });
});
