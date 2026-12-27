import { beforeAll, describe, expect, it, vi } from 'vitest';
import { hex } from '../src/lib/bus/format';
import { drawBoard } from '../src/tools/spi/board';
import { type Bit, type Config, type Sim, simulate, stateAt, valAt } from '../src/tools/spi/bus';
import { COL_W, colHeight } from '../src/tools/spi/plan';
import { busView, taken } from '../src/tools/spi/view';

const run = (c: Partial<Config>) =>
  simulate({
    mode: 0,
    order: 'msb',
    f: 1e6,
    len: 0.1,
    conn: 'cs',
    dest: 0,
    both: false,
    data: [0x2a, 0x07, 0x5a],
    ...c,
  });
const WAYS = [
  ['個別の CS', {}],
  ['デイジーチェーン', { conn: 'chain' }],
  ['2 台を同時に選択', { both: true }],
] as const;
const MODES = [0, 1, 2, 3] as const;
const text = (b: Bit) => (b.why ? '?' : String(b.v));
/** 前後のボタンで止まる時刻と、読み取りのずれが終わった後の時刻 */
const stops = (s: Sim) =>
  [s.tCs, ...s.edges.map((e) => e.t), s.tUp].flatMap((t) => [t, t + s.d, t + 0.1 * s.h, t + 0.9 * s.h]);

describe('SPI の配線図のビット', () => {
  /** 食い違った設定と位置を集め、最後にまとめて確かめる */
  const each = (c: Partial<Config>, f: (s: Sim, pt: number, at: string, wrong: string[]) => void) => {
    const wrong: string[] = [];
    for (const mode of MODES)
      for (const dest of [0, 1, 2])
        for (const order of ['msb', 'lsb'] as const) {
          const s = run({ ...c, mode, dest, order });
          stops(s).forEach((pt, k) => {
            f(s, pt, JSON.stringify([mode, dest, order, k]), wrong);
          });
        }
    expect(wrong).toEqual([]);
  };
  it.each(WAYS)('%s: 出口が空いているビットは、線の上か、相手のレジスタの中にある', (_, c) => {
    each(c, (s, pt, at, wrong) => {
      const v = busView(s, pt);
      for (const d of v.devs) {
        if (!d.sent) continue;
        for (const { dst } of v.links.filter((l) => l.src === d.i)) {
          if (v.flows.some((f) => f.src === d.i && f.dst === dst) === taken(s, d.i, dst, pt))
            wrong.push(`${at} ${d.name}`);
        }
      }
    });
  });
  it.each(WAYS)('%s: 線の上のビットは、出口のマスと同時には描かない', (_, c) => {
    each(c, (s, pt, at, wrong) => {
      const v = busView(s, pt);
      for (const f of v.flows) {
        const d = v.devs[f.src],
          st = stateAt(s.devs[f.src], pt);
        /* 送り手が次を読んでずれた後は、出口のマスは次のビットになっている */
        if (!d.sent && valAt(s.out[f.src], pt).b === st.reg[0]) wrong.push(`${at} ${d.name}`);
      }
    });
  });
  it.each(WAYS)('%s: 読み取ったビットは、入口のマスの位置から 7 番へ入る', (_, c) => {
    each(c, (s, pt, at, wrong) => {
      if (pt !== s.tCs) return;
      for (const x of s.samples) {
        const d = busView(s, x.t).devs[x.i];
        if (d.off !== 1 || d.cells[7].t !== text(x.b)) wrong.push(`${at} ${d.name}`);
      }
    });
  });
  it.each(WAYS)('%s: 8 ビット目を読むと、レジスタの 8 ビットと受信の値がそろう', (_, c) => {
    each(c, (s, pt, at, wrong) => {
      if (pt !== s.tCs) return;
      const m = s.samples.filter((x) => x.i === 0);
      m.forEach((x, k) => {
        const { cells, got } = busView(s, x.t).devs[0];
        if (got.length !== Math.floor((k + 1) / 8)) wrong.push(`${at} 数`);
        if (k % 8 !== 7) return;
        const bits = m.slice(k - 7, k + 1).map((y) => y.b),
          v = bits.reduce((a, b, j) => a | (b.v << (s.c.order === 'msb' ? 7 - j : j)), 0);
        if (cells.map((q) => q.t).join('') !== bits.map(text).join('')) wrong.push(`${at} 升`);
        if (got[(k - 7) / 8].t !== hex(v)) wrong.push(`${at} 値`);
      });
    });
  });
  it.each([
    ['個別の CS', {}],
    ['デイジーチェーン', { conn: 'chain' }],
    ['2 台を同時に選択', { both: true }],
  ] as const)('%s: 読むエッジがそろえば、入口で待つビットと読み取った値は同じ', (_, c) => {
    for (const mode of [0, 3] as const) {
      const s = run({ ...c, mode });
      let n = 0;
      for (const x of s.samples) {
        if (x.b.why && x.b.why !== 'x') continue;
        const f = busView(s, x.t - 1e-12).flows.filter((y) => y.dst === x.i);
        expect(f.length).toBeGreaterThan(0);
        for (const y of f) {
          expect([mode, x.i, y.u, y.cell.t]).toEqual([mode, x.i, 1, text(x.b)]);
          n++;
        }
      }
      expect(n).toBeGreaterThan(20);
    }
  });
  it('届く前の読み取りでは、線の上のビットは消えない', () => {
    /* 往復の遅れが半周期に近い設定。マスタは、次のビットが届く前に 1 つ前のビットを読む */
    let n = 0;
    for (const c of [
      { mode: 3, f: 10e6, len: 1, dest: 1 },
      { mode: 0, f: 20e6, len: 0.5, both: true },
    ] as const) {
      const s = run(c);
      for (const x of s.samples)
        for (const f of busView(s, x.t - 1e-12).flows) {
          const e = valAt(s.out[f.src], x.t - 1e-12);
          if (f.dst !== x.i || x.t - s.d >= e.t) continue;
          const next = busView(s, x.t).flows.some((y) => y.src === f.src && y.dst === f.dst);
          expect([c.f, x.i, next]).toEqual([c.f, x.i, true]);
          n++;
        }
    }
    expect(n).toBeGreaterThan(5);
  });
});

type Box = [number, number, number, number];
type Seg = [number, number, number, number];
/** 文字の範囲と線分を、図の座標で記録する文脈。文字の幅は全角 1・半角 0.6 で見積もる */
function recorder() {
  const texts: { t: string; b: Box; w: number }[] = [],
    segs: Seg[] = [],
    stack: number[][] = [];
  let m = [1, 0, 0, 1, 0, 0],
    pts: [number, number][] = [];
  const o: Record<string | symbol, unknown> = { font: '', textAlign: 'left', globalAlpha: 1 },
    saved: Record<string | symbol, unknown>[] = [];
  const at = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
    px = () => Number(/([\d.]+)px/.exec(String(o.font))?.[1] ?? 10),
    width = (t: string) => [...t].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0) * px();
  const f: Record<string, (...a: never[]) => unknown> = {
    save: () => {
      stack.push([...m]);
      saved.push({ ...o });
    },
    restore: () => {
      m = stack.pop() ?? m;
      Object.assign(o, saved.pop());
    },
    translate: (x: number, y: number) => {
      const [e, g] = at(x, y);
      m = [m[0], m[1], m[2], m[3], e, g];
    },
    scale: (x: number, y: number) => {
      m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]];
    },
    rotate: (r: number) => {
      const [c, s] = [Math.cos(r), Math.sin(r)];
      m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]];
    },
    beginPath: () => {
      pts = [];
    },
    moveTo: (x: number, y: number) => pts.push(at(x, y)),
    lineTo: (x: number, y: number) => pts.push(at(x, y)),
    /* 2 点の線だけが配線。IC の輪郭は点が多い */
    stroke: () => pts.length === 2 && segs.push([...pts[0], ...pts[1]]),
    measureText: (t: string) => ({ width: width(t) }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillText: (t: string, x: number, y: number) => {
      const w = width(t),
        h = px() * 0.8,
        l = o.textAlign === 'center' ? x - w / 2 : o.textAlign === 'right' ? x - w : x,
        c = [at(l, y - h / 2), at(l + w, y + h / 2)];
      texts.push({
        t,
        b: [
          Math.min(c[0][0], c[1][0]),
          Math.min(c[0][1], c[1][1]),
          Math.max(c[0][0], c[1][0]),
          Math.max(c[0][1], c[1][1]),
        ],
        w,
      });
    },
  };
  const g = new Proxy(o, {
    get: (_, k) => f[String(k)] ?? (k in o ? o[k] : () => {}),
  }) as unknown as CanvasRenderingContext2D;
  return { g, texts, segs };
}
const T = { dark: true, sans: 'sans', mono: 'mono' };
const figure = (s: Sim, pt: number, w: number) => {
  const r = recorder(),
    h = w < COL_W ? colHeight(s.chain) : w < 600 ? 206 : 236;
  drawBoard(r.g, w, h, busView(s, pt), T);
  return { ...r, h };
};
/** 線分が範囲に入るか（どの配線も水平か垂直か、短い斜めなので、囲む長方形で見る） */
const hits = ([ax, ay, bx, by]: Seg, [l, t, r, b]: Box) =>
  Math.max(ax, bx) > l && Math.min(ax, bx) < r && Math.max(ay, by) > t && Math.min(ay, by) < b;

describe('SPI の配線図の配置', () => {
  beforeAll(() => {
    vi.stubGlobal('Path2D', class {});
    return () => vi.unstubAllGlobals();
  });
  /* 幅 412・519 px の画面で、図の幅は 340・447 px */
  const NARROW = [288, 340, 400, 447, 519],
    WIDE = [520, 560, 600, 640, 702, 760];
  const label = (t: string) => /^(マスタ|フラッシュメモリ|加速度センサ|AD 変換器|LED \d|モード \d|受信|0x..)$/.test(t);

  it.each(WAYS)('%s・縦の配置: 線が、名前・モード・受信の値と、止まっているマスに重ならない', (_, c) => {
    for (const w of NARROW)
      for (const mode of MODES) {
        const s = run({ ...c, mode }),
          { texts, segs } = figure(s, s.dur, w),
          names = texts.filter((x) => label(x.t));
        expect(names.length).toBeGreaterThanOrEqual(9);
        for (const n of names) expect([w, n.t, segs.filter((q) => hits(q, n.b)).length]).toEqual([w, n.t, 0]);
        const bits = texts.filter((x) => /^[01?]$/.test(x.t));
        expect(bits).toHaveLength(32);
        for (const n of bits) expect([w, n.t, segs.filter((q) => hits(q, n.b)).length]).toEqual([w, n.t, 0]);
      }
  });
  it('横の配置: 名前を元の幅の 7 割より細く縮めない', () => {
    for (const w of WIDE)
      for (const x of figure(run({}), 0, w).texts.filter((y) => /^(フラッシュメモリ|加速度センサ)$/.test(y.t)))
        expect([w, x.t, (x.b[2] - x.b[0]) / x.w > 0.7]).toEqual([w, x.t, true]);
  });
  it.each(WAYS)('%s: 通信が終わった後の受信の値が、互いに重ならず、マスタの下に収まる', (_, c) => {
    for (const w of [...NARROW, ...WIDE]) {
      const s = run(c),
        { texts, h } = figure(s, s.dur, w),
        got = texts.filter((x) => /^0x..$/.test(x.t)),
        next = Math.min(...texts.filter((x) => /^(フラッシュメモリ|LED 3)$/.test(x.t)).map((x) => x.b[0]));
      expect(got).toHaveLength(s.nb);
      got.forEach(({ b }, k) => {
        if (k) expect(b[0]).toBeGreaterThan(got[k - 1].b[2]);
        expect(b[0]).toBeGreaterThan(0);
        expect(b[2]).toBeLessThan(w < COL_W ? w : next);
        expect(b[3]).toBeLessThan(h - 8);
      });
    }
  });
});
