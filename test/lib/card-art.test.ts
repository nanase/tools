import { describe, expect, it } from 'vitest';
import { ART, type ArtKey, artAt, LOOP } from '../../src/data/card-art';
import { TOOLS } from '../../src/data/tools';
import { LOAD } from '../../src/scripts/card-arts';

describe('カードの図柄', () => {
  it('どのツールにも図柄がある', () => {
    for (const t of TOOLS) expect(artAt(t.ic), t.id).not.toBe('');
  });

  it('ブラウザが読む図柄のファイルは、索引の図柄と同じ', async () => {
    expect(Object.keys(LOAD).sort()).toEqual(Object.keys(ART).sort());
    for (const [k, load] of Object.entries(LOAD)) {
      const m = await load();
      expect(m.art, k).toBe(ART[k]);
      expect(m.loop, k).toBe(LOOP[k]);
    }
  });

  it('動かしても数値が壊れない', () => {
    for (const [k, f] of Object.entries(ART))
      for (let t = 0; t < 120; t += 0.137) expect(f(t), `${k} t=${t}`).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('1 周進めると同じ絵に戻る', () => {
    /* JJY とノイズは 1 周を短く区切っている（lib/cards/arts/jjy.ts・nz.ts の loop） */
    const STEP = new Set(['jjy', 'nz']);
    /* 破線のずらしは、模様 1 つ分ずれても同じ絵 */
    const dash = (s: string): string =>
      s.replace(
        /stroke-dasharray="([\d.]+) ([\d.]+)" stroke-dashoffset="(-?[\d.]+)"/g,
        (_, a, b, o) => `${a} ${b} ${(((+o % (+a + +b)) + +a + +b) % (+a + +b)).toFixed(1)}`,
      );
    const nums = (s: string): number[] => (dash(s).match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    for (const k of Object.keys(ART)) {
      const p = LOOP[k];
      expect(p, k).toBeGreaterThan(0);
      if (STEP.has(k)) continue;
      for (let t = 0.0123; t < 10; t += 0.731) {
        const a = nums(ART[k](t)),
          b = nums(ART[k](t + p * 3));
        expect(b.length, `${k} t=${t}`).toBe(a.length);
        /* 小数 1 桁に丸めるので、丸めの境目で 0.1 ずれることはある */
        for (const [i, v] of a.entries()) expect(Math.abs(b[i] - v), `${k} t=${t}`).toBeLessThan(0.15);
      }
    }
  });

  it('止まっているときの図柄は毎回同じ', () => {
    for (const k of Object.keys(ART)) expect(artAt(k as ArtKey)).toBe(ART[k](0));
  });

  it('PNG は予測との差にすると棒が短くなる', () => {
    /* バーの左端の x から高さを引く */
    const bars = (s: string, cls: string): Map<string, number> =>
      new Map(
        [...s.matchAll(new RegExp(`<path class="${cls}" d="([^"]*)"`, 'g'))].flatMap(([, d]) =>
          [...d.matchAll(/M([\d.]+) 43\.5v(-?[\d.]+)h/g)].map((m): [string, number] => [m[1], Math.abs(Number(m[2]))]),
        ),
      );
    /* 1 周の終わりは初めの 2 列だけが差、2.7 s は最後の列まで差 */
    const raw = bars(ART.png(3.7), 'fc'),
      dif = bars(ART.png(2.7), 'fa');
    expect(raw.size).toBe(6);
    expect(dif.size).toBe(8);
    expect(bars(ART.png(2.7), 'fc').size).toBe(0);
    const sum = (m: Map<string, number>): number => [...raw.keys()].reduce((a, x) => a + (m.get(x) ?? 0), 0);
    expect(sum(dif)).toBeLessThan(sum(raw) / 2);
  });

  it('ADPCM の段階の間隔は、大きい音の所で広く、静かな所で狭い', () => {
    const at = Array.from({ length: 60 }, (_, i) => ART.adp((LOOP.adp * i) / 60)).map((s) => {
      const [, a, b] = s.match(/M8 (-?[\d.]+)H36V(-?[\d.]+)H8Z/) ?? [],
        d = s.match(/<path class="b" d="([^"]*)"/)?.[1] ?? '',
        /* 今のサンプル（x = 80）までの、波の 1 周期分の高さ */
        ys = [...d.matchAll(/([\d.]+) ([\d.]+)/g)].filter(([, x]) => +x > 68 && +x <= 80).map(([, , y]) => +y);
      return { gap: +b - +a, amp: Math.max(...ys) - Math.min(...ys) };
    });
    at.sort((p, q) => p.gap - q.gap);
    expect(at[59].gap).toBeGreaterThan(at[0].gap * 2);
    expect(at[59].amp).toBeGreaterThan(at[0].amp * 3);
  });

  it('天体衝突の止まっている絵は掘れたクレーターで、動かすと平らな地面へ天体が落ちて穴が開く', () => {
    /* 地面の線の、中央の深さ */
    const depth = (s: string): number => {
      const d = [...s.matchAll(/<path class="c" d="([^"]*)"/g)].at(-1)?.[1] ?? '';
      return +(d.match(/L60 ([\d.]+)/)?.[1] ?? Number.NaN) - 29;
    };
    const falling = (s: string): boolean => s.includes('r="4"'),
      /* 止まっている絵は衝突の 1.17 秒後で、次の衝突は 3.03 秒後 */
      before = ART.imp(2.6),
      after = ART.imp(3.6);
    expect(depth(ART.imp(0))).toBeGreaterThan(10);
    expect(falling(ART.imp(0))).toBe(false);
    expect(depth(before)).toBe(0);
    expect(falling(before)).toBe(true);
    expect(depth(after)).toBeGreaterThan(5);
    expect(falling(after)).toBe(false);
  });
});
