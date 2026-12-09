import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PATH = '/tools/timer555/';
const KEY = `settings:${PATH}`;

/** 保存（localStorage）に値を入れてページを開いた状態で、stored.ts を読み込む */
async function open(saved: Record<string, unknown> | string) {
  const m = new Map<string, string>([[KEY, typeof saved === 'string' ? saved : JSON.stringify(saved)]]);
  vi.stubGlobal('location', { pathname: PATH, reload: vi.fn() });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
  });
  vi.stubGlobal('addEventListener', vi.fn());
  vi.resetModules();
  return import('../../src/lib/page/stored');
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('保存した値の型付き読み出し', () => {
  it('無い値は、どれも undefined', async () => {
    const s = await open({});
    expect(s.storedString('x')).toBeUndefined();
    expect(s.storedNumber('x')).toBeUndefined();
    expect(s.storedFinite('x')).toBeUndefined();
    expect(s.storedBoolean('x')).toBeUndefined();
    expect(s.storedOneOf('x', ['a'])).toBeUndefined();
    expect(s.storedArray('x')).toBeUndefined();
    expect(s.storedNumbers('x')).toBeUndefined();
    expect(s.storedStrings('x')).toBeUndefined();
    expect(s.storedRecord('x')).toBeUndefined();
  });

  it('文字列', async () => {
    const s = await open({ a: 'abc', e: '', n: 1, b: true, z: null });
    expect(s.storedString('a')).toBe('abc');
    expect(s.storedString('e')).toBe('');
    expect(s.storedString('n')).toBeUndefined();
    expect(s.storedString('b')).toBeUndefined();
    expect(s.storedString('z')).toBeUndefined();
  });

  it('数: 文字列や真偽は読まず、範囲の判定を渡せる', async () => {
    /* JSON.stringify は無限大を null にするので、書いたままの文字列で渡す */
    const s = await open('{"a":3,"z":0,"str":"3","b":true,"inf":1e999}');
    expect(s.storedNumber('a')).toBe(3);
    expect(s.storedNumber('z')).toBe(0);
    expect(s.storedNumber('str')).toBeUndefined();
    expect(s.storedNumber('b')).toBeUndefined();
    expect(s.storedNumber('a', (v) => v >= 1 && v <= 5)).toBe(3);
    expect(s.storedNumber('a', (v) => v > 5)).toBeUndefined();
    /* JSON の 1e999 は無限大に戻る。storedNumber は読み、storedFinite は読まない */
    expect(s.storedNumber('inf')).toBe(Infinity);
    expect(s.storedFinite('inf')).toBeUndefined();
    expect(s.storedFinite('a', (v) => v > 5)).toBeUndefined();
    expect(s.storedFinite('a', (v) => v > 1)).toBe(3);
  });

  it('真偽: 文字列の true や数の 1 は読まない', async () => {
    const s = await open({ t: true, f: false, str: 'true', n: 1 });
    expect(s.storedBoolean('t')).toBe(true);
    expect(s.storedBoolean('f')).toBe(false);
    expect(s.storedBoolean('str')).toBeUndefined();
    expect(s.storedBoolean('n')).toBeUndefined();
  });

  it('選択肢の中の値: 型も含めて同じものだけ', async () => {
    const s = await open({ a: 'b', n: 500, ns: '500', o: 'x' });
    expect(s.storedOneOf('a', ['a', 'b'])).toBe('b');
    expect(s.storedOneOf('o', ['a', 'b'])).toBeUndefined();
    expect(s.storedOneOf('n', [100, 500])).toBe(500);
    expect(s.storedOneOf('ns', [100, 500])).toBeUndefined();
    expect(s.storedOneOf('n', ['500'])).toBeUndefined();
  });

  it('配列: 長さと中身の型を確かめる', async () => {
    const s = await open({
      a: [1, 2],
      m: [1, 'x'],
      nan: [1, null],
      str: ['a', 'b'],
      o: { 0: 1 },
      e: [],
    });
    expect(s.storedArray('a')).toEqual([1, 2]);
    expect(s.storedArray('o')).toBeUndefined();
    expect(s.storedNumbers('a')).toEqual([1, 2]);
    expect(s.storedNumbers('a', 2)).toEqual([1, 2]);
    expect(s.storedNumbers('a', 3)).toBeUndefined();
    expect(s.storedNumbers('m')).toBeUndefined();
    expect(s.storedNumbers('nan')).toBeUndefined();
    expect(s.storedNumbers('e')).toEqual([]);
    expect(s.storedNumbers('str')).toBeUndefined();
    expect(s.storedStrings('str')).toEqual(['a', 'b']);
    expect(s.storedStrings('m')).toBeUndefined();
    expect(s.storedStrings('e')).toEqual([]);
    expect(s.storedStrings('o')).toBeUndefined();
  });

  it('オブジェクト: 配列と null は読まない', async () => {
    const s = await open({ o: { a: 1 }, e: {}, arr: [1], z: null, str: 'x' });
    expect(s.storedRecord('o')).toEqual({ a: 1 });
    expect(s.storedRecord('e')).toEqual({});
    expect(s.storedRecord('arr')).toBeUndefined();
    expect(s.storedRecord('z')).toBeUndefined();
    expect(s.storedRecord('str')).toBeUndefined();
  });
});
