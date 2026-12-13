import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sgLut } from '../../src/lib/plot/colormap';

/** CSS 変数の値。本番のビルドは CSS を縮めるので、#ffffff が #fff に、#000000 が #000 になる */
const vars: Record<string, string> = {};
vi.mock('../../src/lib/ui/dom', () => ({ $: (s: string) => s }));
vi.mock('../../src/lib/ui/theme', () => ({ cssVars: () => (name: string) => vars[name] ?? '' }));

const set = (...c: string[]) => {
  for (const [i, v] of c.entries()) vars[`--sg${i}`] = v;
};
const at = (lut: Uint8Array, i: number) => Array.from(lut.slice(i * 3, i * 3 + 3));

describe('スペクトログラムの色表 sgLut', () => {
  beforeEach(() => {
    for (const k of Object.keys(vars)) delete vars[k];
  });

  it('6 桁の色を読む（開発サーバ）', () => {
    set('#000000', '#5b1a8f', '#2050e0', '#1fb04a', '#e3261f', '#ffffff');
    const lut = sgLut('#x');
    expect(at(lut, 0)).toEqual([0, 0, 0]);
    expect(at(lut, 255)).toEqual([255, 255, 255]);
  });

  it('縮めた 3 桁の色（#000・#fff）も同じ色に読む（本番のビルド）', () => {
    set('#000', '#5b1a8f', '#2050e0', '#1fb04a', '#e3261f', '#fff');
    const lut = sgLut('#x');
    expect(at(lut, 0)).toEqual([0, 0, 0]);
    expect(at(lut, 255)).toEqual([255, 255, 255]);
  });

  it('縮めても縮めなくても、同じ色表になる', () => {
    set('#000000', '#5b1a8f', '#2050e0', '#1fb04a', '#e3261f', '#ffffff');
    const full = sgLut('#x');
    set('#000', '#5b1a8f', '#2050e0', '#1fb04a', '#e3261f', '#fff');
    expect(Array.from(sgLut('#x'))).toEqual(Array.from(full));
  });
});
