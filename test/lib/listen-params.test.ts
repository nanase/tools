import { describe, expect, it } from 'vitest';
import { freqParam, levelParam, volParam } from '../../src/lib/audio/listen-params';

describe('聴き比べの入力の定義', () => {
  it('周波数・入力レベル・音量の行', () => {
    const f = freqParam([[440, '440']]);
    expect(f).toMatchObject({ k: 'f', min: 50, max: 24000, v: 440, pre: [[440, '440']] });
    const list = typeof f.list === 'function' ? f.list() : (f.list ?? []);
    expect(list[0]).toBe(50);
    expect(list.at(-1)).toBe(24000);
    expect(levelParam()).toMatchObject({ k: 'lv', min: -60, max: 6, v: -3 });
    expect(volParam(-9)).toMatchObject({ k: 'vol', min: -60, max: 0, v: -9 });
    expect(volParam(-8).v).toBe(-8);
  });
  it('行は呼ぶたびに別の物（ページの中で書き換えても、ほかへ移らない）', () => {
    expect(levelParam()).not.toBe(levelParam());
  });
});
