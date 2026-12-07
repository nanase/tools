import { crc32 as nodeCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { hex2 } from '../../src/lib/imgfmt/bits';
import { crc32, crc32Update } from '../../src/lib/imgfmt/crc32';
import { grow } from '../../src/lib/imgfmt/grow';

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe('CRC-32', () => {
  it('既知の値: "123456789" は 0xCBF43926、空は 0', () => {
    expect(crc32(ascii('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
    /* PNG の IEND チャンクの CRC（種類だけにかける） */
    expect(crc32(ascii('IEND'))).toBe(0xae426082);
  });

  it('範囲を指定でき、続けて計算してもつないだ列と同じ', () => {
    const a = ascii('xx123456789yy');
    expect(crc32(a, 2, 11)).toBe(0xcbf43926);
    expect(crc32Update(crc32(a, 2, 6), a, 6, 11)).toBe(0xcbf43926);
  });

  it('node の zlib の crc32 と一致する', () => {
    const d = new Uint8Array(10000);
    for (let i = 0; i < d.length; i++) d[i] = (i * 7919) ^ (i >> 3);
    expect(crc32(d)).toBe(nodeCrc32(d));
  });
});

describe('16 進の 2 桁', () => {
  it('大文字で、1 桁は 0 を足す', () => {
    expect([0, 10, 255].map(hex2)).toEqual(['00', '0A', 'FF']);
  });
});

describe('伸びるバイト列', () => {
  it('足りれば同じ配列を返す', () => {
    const b = new Uint8Array(4);
    expect(grow(b, 2, 2)).toBe(b);
  });

  it('足りなければ 2 倍ずつ広げ、書いた分だけを写す', () => {
    const b = Uint8Array.of(1, 2, 3, 4);
    expect(grow(b, 3, 2)).toEqual(Uint8Array.of(1, 2, 3, 0, 0, 0, 0, 0));
    expect(grow(b, 4, 13)).toHaveLength(32);
  });
});
