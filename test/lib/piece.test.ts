/** 曲の選びの補助（曲を引く・MIDI ファイルの小節の拍・曲のデータの読み込みの覚え）。DOM を使わない */
import { describe, expect, it, vi } from 'vitest';
import { fileBar, PieceCache, pieceFinder } from '../../src/lib/music/piece';
import { parseSmf } from '../../src/lib/music/smf';
import { smfBytes } from '../smf-bytes';

describe('pieceFinder', () => {
  const list = ['a', 'b', 'c'].map((v) => ({ v, name: v, by: '' }));
  const find = pieceFinder(list);
  it('id の曲を返す', () => {
    expect(find('b')).toBe(list[1]);
  });
  it('一覧にない id（保存した値が古いときなど）は先頭の曲', () => {
    expect(find('x')).toBe(list[0]);
    expect(find('file')).toBe(list[0]);
  });
});

describe('fileBar', () => {
  /** 4/4 の 2 小節（拍子の記録つき）と、小節線が 1 つだけのファイル */
  const bytes = (n: number) =>
    smfBytes(0, 480, [
      [
        [0, 0xff, 0x58, 4, 3, 2, 24, 8],
        [0, 0x90, 60, 80],
        [480 * n, 0x80, 60, 0],
      ],
    ]);
  it('1 小節目の長さ（拍）。3/4 は 3', () => {
    expect(fileBar(parseSmf(bytes(6)))).toBe(3);
  });
  it('小節線が 1 つしかなければ 4', () => {
    expect(fileBar(parseSmf(bytes(1)))).toBe(4);
  });
});

describe('PieceCache', () => {
  const pc = (v: string) => ({ v, name: v, by: '' });
  /** 終わらせる時を選べる読み込み。done の i 番目（0 から）を呼ぶと、その番の読み込みが渡した値で終わる */
  const slow = () => {
    const done: ((x: string) => void)[] = [];
    const c = new PieceCache(() => new Promise<string>((r) => done.push(r)));
    return { c, done };
  };
  it('読み込んだデータは曲の id ごとに覚え、2 度は読み込まない', async () => {
    const load = vi.fn(async (p: { v: string }) => ({ of: p.v }));
    const c = new PieceCache(load);
    const a = await c.get(pc('a'));
    expect(await c.get(pc('a'))).toBe(a);
    await c.get(pc('b'));
    expect(load).toHaveBeenCalledTimes(2);
    expect(c.peek(pc('a'))).toBe(a);
    expect(c.peek(pc('z'))).toBeUndefined();
  });
  it('読めなければ null で、覚えない（次は読み直す）', async () => {
    let n = 0;
    const c = new PieceCache(async () => {
      if (n++ === 0) throw new Error('x');
      return 1;
    });
    expect(await c.get(pc('a'))).toBeNull();
    expect(c.peek(pc('a'))).toBeUndefined();
    expect(await c.get(pc('a'))).toBe(1);
  });
  it('dropFile はファイルの曲だけを捨てる', async () => {
    let n = 0;
    const c = new PieceCache(async () => ++n);
    await c.get(pc('a'));
    await c.get(pc('file'));
    c.dropFile();
    expect(c.peek(pc('file'))).toBeUndefined();
    expect(c.peek(pc('a'))).toBe(1);
    expect(await c.get(pc('file'))).toBe(3);
  });
  it('読み込みの途中で dropFile したら、古い結果は覚えない（呼んだ側には返す）', async () => {
    const { c, done } = slow();
    const old = c.get(pc('file'));
    c.dropFile();
    done[0]('old');
    expect(await old).toBe('old');
    expect(c.peek(pc('file'))).toBeUndefined();
    const next = c.get(pc('file'));
    done[1]('new');
    expect(await next).toBe('new');
    expect(c.peek(pc('file'))).toBe('new');
  });
  it('古い読み込みが新しい読み込みより後に終わっても、新しいデータを残す', async () => {
    const { c, done } = slow();
    const old = c.get(pc('file'));
    c.dropFile();
    const next = c.get(pc('file'));
    done[1]('new');
    await next;
    done[0]('old');
    await old;
    expect(c.peek(pc('file'))).toBe('new');
  });
  it('ほかの曲の読み込みは、途中で dropFile しても覚える', async () => {
    const { c, done } = slow();
    const a = c.get(pc('a'));
    c.dropFile();
    done[0]('a');
    await a;
    expect(c.peek(pc('a'))).toBe('a');
  });
});
