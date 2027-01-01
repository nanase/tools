import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BASE, D, Field, GLASS, hull, MID, NX, NY, skin, type Thing } from '../src/tools/touch-panel/field';
import { Hold } from '../src/tools/touch-panel/hold';
import { STEPS } from '../src/tools/touch-panel/how';
import { Ink } from '../src/tools/touch-panel/ink';
import {
  CM0,
  type Contact,
  film,
  Grid,
  type Kind,
  mutual,
  PITCH,
  peaks,
  SELF_THRESH,
  selfRise,
} from '../src/tools/touch-panel/model';
import { NOTES } from '../src/tools/touch-panel/notes';
import { drawPad } from '../src/tools/touch-panel/pad-view';
import { Section } from '../src/tools/touch-panel/section-view';
import { sense, spoken } from '../src/tools/touch-panel/sense';
import { OUTLINE, PRINT } from '../src/tools/touch-panel/shape';

/** 交点の真上に触れる */
const X = 27.5;
const on = (kind: Kind, z = 0, x = X, y = X): Contact => ({ kind, z, x, y });
/** 図に表示する割合 [%]。減る向きを負にする */
const percent = (c: Contact): number => (-mutual(X, X, [c]) / CM0) * 100;
const cols = (c: readonly Contact[]): number[] =>
  Array.from({ length: 12 }, (_, i) => selfRise((q) => q.x - (i + 0.5) * PITCH, c));
function found(...c: Contact[]): ReturnType<Grid['find']> {
  const g = new Grid(12, 10);
  g.scan(c);
  return g.find();
}

describe('交点の静電容量', () => {
  it.each([
    ['finger', 0, -33.9, true, 1.23, true],
    ['finger', 0.5, -11.2, true, 0.32, true],
    ['finger', 1, -7.1, true, 0.2, true],
    ['finger', 1.5, -5.2, false, 0.16, true],
    ['finger', 3, -2.3, false, 0.1, true],
    ['thin', 0, -19.0, true, 0.579, true],
    ['thick', 0, -3.0, false, 0.114, true],
    ['pen', 0, 0, false, 0, false],
    ['water', 0, 34.8, false, 0.012, false],
  ] as const)('%s・距離 %d mm で、変化は %d%%', (kind, z, rate, byMutual, rise, bySelf) => {
    const c = on(kind, z);
    expect(percent(c)).toBeCloseTo(rate, 1);
    expect(found(c)).toHaveLength(byMutual ? 1 : 0);
    expect(Math.max(...cols([c]))).toBeCloseTo(rise, 3);
    expect(peaks(cols([c]), SELF_THRESH)).toHaveLength(bySelf ? 1 : 0);
  });
});

describe('検出した位置', () => {
  it('ガラスのどこに触れても 1 点だけを検出し、誤差は 0.15 mm より小さい', () => {
    let worst = 0;
    for (let x = 0.5; x < 60; x += 0.5)
      for (let y = 0.5; y < 50; y += 0.5) {
        const f = found(on('finger', 0, x, y));
        if (f.length !== 1) expect.fail(`(${x}, ${y}) で ${f.length} 点`);
        worst = Math.max(worst, Math.hypot(f[0].x - x, f[0].y - y));
      }
    expect(worst).toBeGreaterThan(0.14);
    expect(worst).toBeLessThan(0.15);
  });
  it('格子に沿って並んだ 2 本の指は、間隔 6 mm では 1 点、7 mm 以上では 2 点になる', () => {
    const at = (d: number): number => found(on('finger', 0, X - d / 2), on('finger', 0, X + d / 2)).length;
    expect([6, 7, 8, 10, 15].map(at)).toEqual([1, 2, 2, 2, 2]);
  });
  it('2 本の指は、どの位置と向きでも間隔 5 mm では 1 点、12 mm ではほぼ 2 点になる', () => {
    /** 1 点になる割合 */
    const single = (d: number): number => {
      let one = 0,
        n = 0;
      for (let a = 0; a < 180; a += 15)
        for (let x = 0; x < PITCH; x += 0.5)
          for (let y = 0; y < PITCH; y += 0.5) {
            const c = (Math.cos((a * Math.PI) / 180) * d) / 2,
              s = (Math.sin((a * Math.PI) / 180) * d) / 2,
              [u, v] = [25 + x, 20 + y];
            n++;
            if (found(on('finger', 0, u - c, v - s), on('finger', 0, u + c, v + s)).length < 2) one++;
          }
      return one / n;
    };
    expect(single(5)).toBe(1);
    expect(single(12)).toBeLessThan(0.05);
  });
  it('抵抗膜では、2 か所を押すと間の 1 点になる', () => {
    expect(film([])).toBeNull();
    expect(film([0.4])).toBeCloseTo(0.4, 9);
    expect(film([0.3, 0.7])).toBeCloseTo(0.5, 9);
    expect(film([0.2, 0.5])).toBeCloseTo(0.333, 3);
  });
  it('斜めに並んだ 2 本の指で、自己容量だけが指のない 2 点も検出する', () => {
    const h = new Hold(() => {});
    h.resize(60, 50);
    h.put(42, 21);
    h.put(18, 36);
    h.step(1, true);
    const g = new Grid(12, 10);
    g.scan(h.list);
    const { all } = sense(h, g, g.find()),
      ghosts = all.map((ps) => ps.filter((p) => p.ghost).length);
    expect(all.map((ps) => ps.length)).toEqual([1, 4, 2]);
    expect(ghosts).toEqual([1, 2, 0]);
    expect(spoken(all, true)).toBe(
      '抵抗膜方式は1 点を検出、うち 1 点は誤検出。自己容量方式は4 点を検出、うち 2 点は誤検出。相互容量方式は2 点を検出。',
    );
  });
  it('自己容量方式の位置の誤差は、格子の端でも 0.3 mm より小さい', () => {
    for (let x = 0.5; x < 60; x += 0.25) {
      const p = peaks(cols([on('finger', 0, x)]), SELF_THRESH);
      expect(p, `${x} mm`).toHaveLength(1);
      expect(Math.abs(p[0] - x), `${x} mm`).toBeLessThan(0.3);
    }
  });
});

describe('指の操作', () => {
  const hold = (): Hold => {
    const h = new Hold(() => {});
    h.resize(60, 50);
    h.put(30, 25);
    h.step(1, true);
    return h;
  };
  it('近くを押すと指をつかみ、遠くを押すと指が移る', () => {
    const h = hold();
    h.down(1, 33, 25);
    expect(h.main.x).toBe(30);
    h.move(1, 43, 25);
    expect(h.main.x).toBe(40);
    h.up(1);
    h.down(1, 10, 10);
    expect([h.main.x, h.main.y]).toEqual([10, 10]);
    expect(h.list).toHaveLength(1);
  });
  it('同時に触れた数だけ増え、5 本で止まる', () => {
    const h = hold();
    for (let i = 0; i < 7; i++) h.down(i, 5 + i * 8, 10);
    expect(h.list).toHaveLength(5);
  });
  it('2 点タッチをオフにすると、最後に動かした指が残る', () => {
    const h = hold();
    h.pair(true);
    expect(h.list).toHaveLength(2);
    const b = h.list[1];
    h.down(1, b.x, b.y);
    h.up(1);
    h.pair(false);
    expect(h.list).toEqual([b]);
  });
  it('水滴はいつもガラスの上にあり、指に戻すと前の距離になる', () => {
    const h = hold();
    h.setGap(2);
    h.setKind('water');
    h.step(1, true);
    expect(h.main.z).toBe(0);
    h.setKind('finger');
    h.step(1, true);
    expect(h.main.z).toBe(2);
  });
  it('ガラスの大きさが変わっても、同じ割合の位置に残る', () => {
    const h = hold();
    h.resize(75, 55);
    expect([h.main.x, h.main.y]).toEqual([37.5, 27.5]);
  });
});

describe('断面の操作', () => {
  beforeAll(() => {
    vi.stubGlobal('document', { createElement: () => ({}) });
    vi.stubGlobal('ImageData', class {});
    return () => vi.unstubAllGlobals();
  });
  /** 断面に沿って 20 mm 離れ、横に dx mm 離れた 2 つを置く。図の中央は 1 つ目で、1 mm は 40 px */
  function pair(kind: Kind, dx: number): { h: Hold; cut: Section } {
    const h = new Hold(() => {});
    h.resize(60, 50);
    h.setKind(kind);
    h.put(30, 15);
    h.put(30 + dx, 35);
    h.step(1, true);
    const cut = new Section(h, (v) => h.setGap(v));
    cut.enter();
    return { h, cut };
  }
  it('つかんだ指が、最後に動かした指になる', () => {
    const { h, cut } = pair('finger', 5);
    cut.down(1, -800, 0);
    expect(h.main).toBe(h.list[1]);
    expect(cut.move(1, -760, 0)).toBe(true);
    expect(h.list.map((f) => f.y)).toEqual([15, 34]);
  });
  it.each(['pen', 'water'] as const)('断面に描かない %s はつかまない', (kind) => {
    const { h, cut } = pair(kind, 5);
    cut.down(1, -800, 0);
    cut.move(1, -760, 0);
    expect(h.list.map((f) => f.y)).toEqual([14, 35]);
  });
  it('つかんでいる間にほかの指が触れても、初めの指で動かし続ける', () => {
    const { h, cut } = pair('finger', 5);
    cut.down(1, 0, 0);
    cut.down(2, -800, 0);
    expect(cut.move(2, -700, 0)).toBe(false);
    cut.up(2);
    cut.move(1, 40, 0);
    expect(h.list.map((f) => f.y)).toEqual([14, 35]);
    cut.up(1);
    expect(cut.move(1, 80, 0)).toBe(false);
  });
});

describe('軌跡', () => {
  const at = (x: number): { x: number; y: number }[] => [{ x, y: 0 }];
  it('記録しないときは消えて止まり、記録するときは残る', () => {
    for (const keep of [false, true]) {
      const ink = new Ink();
      ink.keep = keep;
      for (let i = 0; i < 20; i++) ink.add(at(i), 0.02);
      let on = true;
      for (let i = 0; i < 100; i++) on = ink.add(at(19), 0.02);
      expect(on).toBe(false);
      const path = { moveTo: vi.fn(), lineTo: vi.fn(), beginPath: vi.fn(), stroke: vi.fn() };
      ink.draw(path as unknown as CanvasRenderingContext2D, 0, 0, 1);
      expect(path.lineTo).toHaveBeenCalledTimes(keep ? 20 : 0);
    }
  });
});

describe('断面の電界', () => {
  const f = new Field(),
    put = (kind: Kind, z = 0): Thing => ({ kind, x: MID, z, dy: 0 });
  const known = new Map<string, number>();
  /** 収束するまで解き、中央の交点の変化 [%] を返す */
  function change(t: Thing): number {
    const key = `${t.kind} ${t.z}`,
      old = known.get(key);
    if (old !== undefined) return old;
    f.set([t]);
    f.solve(1500);
    const v = (f.charge() / f.base - 1) * 100;
    known.set(key, v);
    return v;
  }
  it('初めの電位は解き終わっていて、そのまま繰り返しても変わらない', () => {
    const g = new Field();
    expect(g.base).toBeCloseTo(16.948, 2);
    expect(g.solve(200)).toBeLessThan(1e-4);
    expect(g.charge() / g.base).toBeCloseTo(1, 4);
  });
  it.each([
    ['finger', 0, -38.4],
    ['finger', 0.5, -9.4],
    ['finger', 1, -5.9],
    ['thin', 0, -25.3],
    ['thick', 0, -2.7],
    ['pen', 0, 1.1],
    ['water', 0, 34.9],
  ] as const)('%s・距離 %d mm で、変化は軽くする前の計算と同じ %d%%', (kind, z, rate) => {
    expect(Math.abs(change(put(kind, z)) - rate)).toBeLessThan(0.1);
  });
  it('画面の数字と、変化の向きと大きさの順がそろう', () => {
    const kinds = ['finger', 'thin', 'thick', 'water'] as const,
      order = (v: (k: Kind) => number): Kind[] => [...kinds].sort((a, b) => v(a) - v(b));
    expect(order((k) => change(put(k)))).toEqual(order((k) => percent(on(k))));
  });
  it.each(['finger', 'thin', 'thick'] as const)('描いた %s の輪郭と、電位を固定した点が一致する', (kind) => {
    const t = put(kind);
    f.set([t]);
    let bad = 0;
    for (let j = BASE + GLASS / D + 2; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const s = skin(t, (i + 0.5) * D - MID),
          y = (j - BASE) * D - GLASS;
        if (!!(s && y - D >= s[0] - 1e-9 && y <= s[1] + 1e-9) !== f.inside(i, j)) bad++;
      }
    expect(bad).toBe(0);
  });
  it('触れると、電気力線の一部が受信電極から皮膚へ移る', () => {
    const ends = (end: string): number => f.lines(f.base / 14).filter((l) => l.end === end).length;
    f.set([]);
    f.solve(1500);
    const before = ends('rx');
    expect(ends('skin')).toBe(0);
    f.set([put('finger')]);
    f.solve(1500);
    expect(ends('skin')).toBeGreaterThan(10);
    expect(ends('rx')).toBeLessThan(before);
  });
  it('指と一緒に電極 1 組分ずらすと、範囲の端のほかは解き直さなくてよい', () => {
    f.set([put('finger')]);
    f.solve(1500);
    f.pan(1);
    f.set([{ ...put('finger'), x: MID - PITCH }]);
    const before = f.p.slice();
    f.solve(1);
    let most = 0;
    for (let j = 0; j < NY; j++)
      for (let i = 80; i < NX - 80; i++) most = Math.max(most, Math.abs(f.p[j * NX + i] - before[j * NX + i]));
    expect(most).toBeLessThan(1e-4);
  });
  it('触れるものがなければ、電極 1 組分ずらしても同じ電位になる', () => {
    const g = new Field(),
      before = g.p.slice(0, NX * NY);
    g.pan(1);
    let most = 0;
    for (let k = 0; k < before.length; k++) most = Math.max(most, Math.abs(g.p[k] - before[k]));
    expect(most).toBeLessThan(1e-6);
  });
});

describe('指の形', () => {
  it('幅は約 16 mm で、手袋は指の外側にある', () => {
    const width = (k: 'finger' | 'thin' | 'thick'): number => {
      const x = OUTLINE[k].map((p) => p[0]);
      return Math.max(...x) - Math.min(...x);
    };
    expect(width('finger')).toBeCloseTo(16, 0);
    expect(width('thin')).toBeGreaterThan(width('finger'));
    expect(width('thick') - width('finger')).toBeCloseTo(5, 0);
    for (let u = -10; u < 8; u += 0.5) {
      const t: Thing = { kind: 'thick', x: 0, z: 0, dy: 0 },
        s = skin(t, u),
        o = hull(t, u);
      if (s && o) expect(o[0]).toBeLessThanOrEqual(s[0]);
    }
  });
  it('触れている面は、直径 5 mm の円と同じくらいの広さになる', () => {
    let area = 0;
    PRINT.forEach(([x, y], i) => {
      const [a, b] = PRINT[(i + 1) % PRINT.length];
      area += (x * b - a * y) / 2;
    });
    expect(Math.abs(area)).toBeGreaterThan(18);
    expect(Math.abs(area)).toBeLessThan(21.5);
  });
});

describe('文言', () => {
  it('しくみの図は 4 つの工程で、動きの長さは 3.5〜5 秒', () => {
    expect(STEPS).toHaveLength(4);
    for (const s of STEPS) {
      expect(s.anim, s.h).toBeGreaterThanOrEqual(3.5);
      expect(s.anim, s.h).toBeLessThanOrEqual(5);
      expect(s.p, s.h).toMatch(/。$/);
    }
  });
  it('解説の id は、場面の中で重ならない', () => {
    for (const list of Object.values(NOTES)) expect(new Set(list.map((n) => n.id)).size).toBe(list.length);
  });
});

describe('画面の図の重なり', () => {
  interface Rect {
    s: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }
  const over = (a: Rect, b: Rect, m = 0): boolean =>
    Math.abs(a.x - b.x) * 2 < a.w + b.w - m && Math.abs(a.y - b.y) * 2 < a.h + b.h - m;
  const width = (s: string, px: number): number =>
    [...s].reduce((n, c) => n + (c.charCodeAt(0) < 128 || c === '−' ? 0.6 : 1) * px, 0);
  /** 図を描き、文字と、検出した位置の丸と、バーの上下の端を集める */
  function shot(width1: number, height: number, notes: boolean, kind: Kind, ...at: [number, number][]) {
    const wide = width1 >= 860,
      grid = wide ? new Grid(15, 11) : new Grid(12, 10),
      hold = new Hold(() => {}),
      texts: Rect[] = [],
      dots: [number, number][] = [],
      bars: [number, number][] = [],
      limit: [number, number][] = [],
      faces: Rect[] = [];
    let path: [number, number][] = [],
      dashed = false;
    hold.resize(grid.w, grid.h);
    hold.kind = kind;
    for (const [x, y] of at) hold.put(x * grid.w, y * grid.h).z = 0;
    hold.touched = true;
    grid.scan(hold.list);
    const found = grid.find(),
      box: Record<string, unknown> = {
        font: '',
        textAlign: '',
        measureText: (s: string) => ({ width: width(s, 13) }),
        createLinearGradient: () => ({ addColorStop() {} }),
        beginPath: () => {
          path = [];
        },
        lineTo: (x: number, y: number) => path.push([x, y]),
        setLineDash: (d: number[]) => {
          dashed = d.length > 0;
        },
        stroke: () => {
          if (dashed && box.strokeStyle === 'rgb(255 224 138/.75)') limit.push(...path);
        },
        fill: () => {
          if (/^rgb\(116 84 172\)$/.test(String(box.fillStyle))) bars.push(...path);
          /* 立体図のバーの面。床と、高さのほとんどない交点は除く */
          if (/^rgb\(\d+ \d+ \d+\)$/.test(String(box.fillStyle)) && path.length === 4) {
            const [xs, ys] = [0, 1].map((k) => path.map((q) => q[k])),
              [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
            faces.push({ s: 'バー', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 });
          }
        },
        arc: (x: number, y: number, r: number) => {
          if (r === 4.5) dots.push([x, y]);
        },
        fillText: (s: string, x: number, y: number) => {
          const px = Number(/([\d.]+)px/.exec(String(box.font))?.[1]),
            w = width(s, px),
            al = box.textAlign;
          texts.push({ s, x: al === 'right' ? x - w / 2 : al === 'center' ? x : x + w / 2, y, w, h: px });
        },
      },
      g = new Proxy(box, {
        get: (o, k) => Reflect.get(o, k) ?? (() => {}),
        set: Reflect.set,
      });
    const left = wide && notes ? 356 : 0,
      r = drawPad(g as unknown as CanvasRenderingContext2D, {
        area: { x: left, y: 0, w: width1 - left, h: height },
        wide,
        hold,
        grid,
        found,
        ink: new Ink(),
        line: -1,
        notes,
        now: '',
      }),
      names = r.spots.flatMap((q): Rect[] => {
        const s = NOTES.pad.find((n) => n.id === q.id)?.name ?? '',
          w = 20 + s.length * 12.6,
          m = w / 2 + 5;
        return q.at ? [{ s, x: Math.min(Math.max(q.at[0], m), width1 - m), y: q.at[1], w, h: 27 }] : [];
      });
    return {
      texts,
      dots,
      bars,
      limit,
      faces,
      names,
      found,
      marks: r.spots.filter((q) => q.id !== 'hill').flatMap((q) => (q.dot ? [q.dot] : [])),
    };
  }
  /** 幅・図の高さ・解説を表示したときの図の高さ */
  const SIZES = [
    [286, 580, 375],
    [326, 580, 399],
    [378, 580, 422],
    [766, 580, 469],
    [966, 500, 500],
    [1146, 500, 500],
  ] as const;
  const STEP = [0, 0.05, 0.1, 0.2, 0.3, 0.42, 0.56, 0.7, 0.8, 0.9, 0.95, 1];
  const ONE = STEP.flatMap((x) => STEP.map((y): [number, number][] => [[x, y]]));
  const TWO = [0, 0.1, 0.5, 0.9, 1].flatMap((x) =>
    [0, 0.05, 0.14, 0.25, 0.6, 1].map((y): [number, number][] => [
      [x, y],
      [x < 0.5 ? x + 0.5 : x - 0.5, y / 2],
    ]),
  );
  const at = (p: readonly (readonly number[])[]): string => p.map((q) => q.join(',')).join(' ');

  it.each(SIZES)('幅 %i で、バーと目印が右上の表示とボタンに重ならない', (w, h, low) => {
    const bad: string[] = [];
    for (const notes of [false, true])
      for (const p of [
        ...ONE,
        ...TWO,
        [
          [0.1, 0.1],
          [0.5, 0.1],
          [0.93, 0.1],
        ],
        [
          [0.1, 0.1],
          [0.3, 0.1],
          [0.5, 0.1],
          [0.7, 0.1],
          [0.97, 0.14],
        ],
      ] as [number, number][][]) {
        const { texts, dots, found } = shot(w, notes ? low : h, notes, 'finger', ...p),
          rows = texts.filter((t) => /検出|^x /.test(t.s)),
          floor = Math.max(...rows.map((t) => t.y + t.h / 2), 52);
        if (dots.length !== found.length || dots.some((d) => d[1] - 4.5 < floor)) bad.push(`${notes} ${at(p)}`);
      }
    expect(bad).toEqual([]);
  });
  it.each(SIZES)('幅 %i で、解説の名前が数字・バー・説明文・ほかの名前に重ならない', (w, _, low) => {
    const bad: string[] = [];
    for (const p of [...ONE, ...TWO]) {
      const { texts, names, faces, dots } = shot(w, low, true, 'finger', ...p),
        pins = dots.map(([x, y]): Rect => ({ s: '目印', x, y, w: 9, h: 9 }));
      for (const [i, n] of names.entries()) {
        for (const t of texts) if (over(n, t, 6)) bad.push(`${at(p)}: ${n.s} / ${t.s}`);
        for (const q of [...faces.filter((c) => c.h > 9), ...pins])
          if (over(n, q, 4)) bad.push(`${at(p)}: ${n.s} / ${q.s}`);
        for (const q of names.slice(i + 1)) if (over(n, q, 2)) bad.push(`${at(p)}: ${n.s} / ${q.s}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it.each(SIZES)('幅 %i で、閉じた解説の目印の丸が重ならない', (w, h) => {
    const bad: string[] = [];
    for (const p of [...ONE, ...TWO]) {
      const { marks } = shot(w, h, false, 'finger', ...p);
      marks.forEach((m, i) => {
        for (const q of marks.slice(i + 1)) if (Math.hypot(m[0] - q[0], m[1] - q[1]) < 26) bad.push(at(p));
      });
    }
    expect(bad).toEqual([]);
  });
  it.each(SIZES)('幅 %i で、水滴のバーとしきい値の線が文字とボタンに重ならず、図の端で切れない', (w, h, low) => {
    for (const notes of [false, true])
      for (const p of [...ONE, ...TWO]) {
        const { texts, bars, limit } = shot(w, notes ? low : h, notes, 'water', ...p),
          below = texts.find((q) => /^下向き/.test(q.s)),
          above = texts.find((q) => q.s === '検出なし'),
          all = [...bars, ...limit],
          ys = all.map((q) => q[1]),
          xs = all.map((q) => q[0]);
        expect(bars.length).toBeGreaterThan(0);
        expect(limit).toHaveLength(4);
        expect(Math.max(...ys)).toBeLessThan((below?.y ?? 0) - 6);
        expect(Math.min(...ys)).toBeGreaterThan(Math.max(52, (above?.y ?? 99) + 10));
        expect(Math.min(...xs)).toBeGreaterThan(0);
        expect(Math.max(...xs)).toBeLessThan(w);
      }
  });
});
