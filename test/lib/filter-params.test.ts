/** lib/dsp/filter-params.ts と filter-math.ts: フィルタ設計のページ（biquad・fir・iir・pole-zero）の入力の定義と式の部品 */
import { describe, expect, it } from 'vitest';
import { num, numR, qty } from '../../src/lib/dsp/filter-math';
import { botRow, DB, dbIn, dbT, FS0, fcList, fsRow, HZ, R10_FREQS, volRow } from '../../src/lib/dsp/filter-params';

describe('R10_FREQS・fcList', () => {
  it('R10 を 1 Hz から 800 kHz まで 6 桁', () => {
    expect(R10_FREQS).toHaveLength(60);
    expect(R10_FREQS.slice(0, 10)).toEqual([1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8]);
    expect(R10_FREQS.slice(10, 13)).toEqual([10, 12.5, 16]);
    expect(R10_FREQS.at(-1)).toBe(800000);
    expect([...R10_FREQS].sort((a, b) => a - b)).toEqual([...R10_FREQS]);
  });

  it('fcList は fs/2 未満（境界の丸め誤差も含めて外す）', () => {
    const l = fcList(48e3);
    expect(l[0]).toBe(1);
    expect(l.at(-1)).toBe(20000);
    expect(l).toHaveLength(R10_FREQS.indexOf(20000) + 1);
    expect(fcList(40000).at(-1)).toBe(16000);
    expect(fcList(2)).toEqual([]);
    expect(fcList(2.5)).toEqual([1]);
  });

  it('呼ぶたびに新しい配列を返す', () => {
    expect(fcList(48e3)).not.toBe(fcList(48e3));
  });
});

describe('表記', () => {
  it('周波数は入力欄が hzInput、刻みは接頭辞つき 4 桁', () => {
    expect(HZ.step?.(44100)).toBe('44.1k');
    expect(HZ.step?.(1500)).toBe('1.5k');
    expect(HZ.text?.(48e3)).toBe('48 kHz');
  });

  it('dB は小数 2 桁まで、負はマイナス記号、刻みは正に + を付ける', () => {
    expect(dbIn(-6)).toBe('−6');
    expect(dbIn(1.234)).toBe('1.23');
    expect(dbT(-0.5)).toBe('−0.5 dB');
    expect(DB.step?.(3)).toBe('+3');
    expect(DB.step?.(-3)).toBe('−3');
    expect(DB.step?.(0)).toBe('0');
  });
});

describe('fsRow', () => {
  it('48 kHz を既定にし、min 以上の候補を並べる', () => {
    const a = fsRow('s', 10, []);
    const b = fsRow('s', 1e3, []);
    expect(a.v).toBe(FS0);
    expect(a.max).toBe(192e3);
    expect(a.list).toEqual([
      10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 8e3, 11025, 16e3, 22050, 24e3, 32e3, 44100, 48e3, 88200, 96e3, 176400,
      192e3,
    ]);
    expect(b.list).toEqual([
      1e3, 2e3, 5e3, 8e3, 11025, 16e3, 22050, 24e3, 32e3, 44100, 48e3, 88200, 96e3, 176400, 192e3,
    ]);
  });

  it('範囲外は min と上限 192 kHz に丸める', () => {
    expect(fsRow('s', 1e3, []).fix?.(500)?.[0]).toBe(1e3);
    expect(fsRow('s', 10, []).fix?.(5)?.[0]).toBe(10);
    expect(fsRow('s', 10, []).fix?.(2e5)?.[0]).toBe(192e3);
    expect(fsRow('s', 10, []).fix?.(48e3)).toEqual([48e3, '']);
  });

  it('説明と刻みはページから受ける', () => {
    const pre: [number, string][] = [[48e3, '48k']];
    const r = fsRow('係数を求める基準', 10, pre);
    expect(r.sub).toBe('係数を求める基準');
    expect(r.pre).toBe(pre);
    expect(r.k).toBe('fs');
  });
});

describe('volRow', () => {
  it('−80 … 30 dB を 1 dB ごと', () => {
    const r = volRow('s', -10);
    expect(r.v).toBe(-10);
    const list = r.list as readonly number[];
    expect(list).toHaveLength(111);
    expect(list[0]).toBe(-80);
    expect(r.fix?.(-100)?.[0]).toBe(-80);
    expect(r.fix?.(40)?.[0]).toBe(30);
    expect(r.format).toBe(DB);
  });

  it('範囲外のメッセージは、渡した表記の text で書く', () => {
    const own = { text: (v: number) => `<${v}>` };
    expect(volRow('s', -10, own).fix?.(-100)).toEqual([-80, '<-100> は範囲外のため下限 <-80> にしました。']);
    expect(volRow('s', -10).fix?.(-100.123)).toEqual([-80, '−100.12 dB は範囲外のため下限 −80 dB にしました。']);
  });
});

describe('botRow', () => {
  it('min … max を 10 dB ごと', () => {
    const r = botRow('s', -150, 0, -60, '例 −90');
    expect(r.list).toEqual([-150, -140, -130, -120, -110, -100, -90, -80, -70, -60, -50, -40, -30, -20, -10, 0]);
    expect(r.v).toBe(-60);
    expect(r.ph).toBe('例 −90');
    expect(r.fix?.(-200)?.[0]).toBe(-150);
    expect(botRow('s', -200, -10, -100, 'x').fix?.(0)?.[0]).toBe(-10);
  });
});

describe('式の部品', () => {
  it('num は有効数字 4 桁で末尾の 0 を落とし、numR は残す', () => {
    expect(num(1.5)).toBe('<mn>1.5</mn>');
    expect(numR(1.5)).toBe('<mn>1.500</mn>');
    expect(numR(1.5, 5)).toBe('<mn>1.5000</mn>');
    expect(num(-0.000123456)).toBe('<mn>−0.0001235</mn>');
  });

  it('qty は数値と単位を 1 つの mrow にする。計算した値は keep で末尾の 0 を残す', () => {
    expect(qty(1500, 'Hz')).toBe('<mrow><mn>1.5</mn><mspace width="0.17em"/><mi mathvariant="normal">kHz</mi></mrow>');
    expect(qty(1500, 'Hz', 4, true)).toBe(
      '<mrow><mn>1.500</mn><mspace width="0.17em"/><mi mathvariant="normal">kHz</mi></mrow>',
    );
    expect(qty(1500, 'rad/s', 5, true)).toContain('<mn>1.5000</mn>');
  });
});
