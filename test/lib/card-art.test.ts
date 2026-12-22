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
    /* 棒の左端の x から高さを引く */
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

  it('ADPCM は動かし始めるとすぐ描き直し、描き終えると止まってから次の周へ進む', () => {
    const FRAME = 1 / 8,
      still = ART.adp(0),
      /* コマの途中の時刻で描く */
      at = (k: number): string => ART.adp(FRAME * (k + 0.5));
    /* 最初の 1 コマのあと、右端を描き終えるまで毎コマ変わる */
    expect(at(0)).toBe(still);
    for (let k = 0; k < 19; k++) expect(at(k + 1), `k=${k}`).not.toBe(at(k));
    expect(at(19)).toBe(still);
    /* 描き終えた絵は、次の周の最初のコマまで続けて 1 秒 */
    const n = Math.round(LOOP.adp / FRAME);
    expect(Array.from({ length: n }, (_, k) => at(k)).filter((s) => s === still).length).toBe(8);
    expect(at(n - 1)).toBe(still);
    expect(at(n + 1)).toBe(at(1));
  });

  it('天体衝突の止まっている絵は衝突の前で、動かすと地表がへこむ', () => {
    const ground = (s: string): string => s.match(/<path class="a" d="([^"]*)"/)?.[1] ?? '';
    const still = ART.imp(0),
      after = ART.imp(2);
    expect(still).toContain('r="3.6"');
    expect(ground(still)).toContain('L60 28L');
    expect(after).not.toContain('r="3.6"');
    expect(ground(after)).toContain('L60 37L');
  });
});
