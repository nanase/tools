import { describe, expect, it } from 'vitest';
import { BEND, barStarts, CC, OFF, ON, PC, parseSmf, readSmf, SmfError } from '../../src/lib/music/smf';
import { smfBytes } from '../smf-bytes';

describe('MIDI ファイル', () => {
  it('ノート・プログラムチェンジ・テンポ・拍子を拍で読む（ランニングステータスも）', () => {
    const s = parseSmf(
      smfBytes(1, 480, [
        [
          [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20],
          [0, 0xff, 0x58, 4, 3, 2, 24, 8],
          [960, 0xff, 0x51, 3, 0x03, 0xd0, 0x90],
        ],
        [
          [0, 0xc1, 40],
          [0, 0x91, 60, 100],
          [480, 60, 0],
          [0, 0xb1, 64, 127],
          [0, 0xe1, 0, 0x40],
        ],
      ]),
    );
    expect(s.bpm).toBeCloseTo(120, 6);
    expect(s.tempo).toEqual([
      [0, 1],
      [2, 2],
    ]);
    expect(s.chans).toEqual([1]);
    expect(s.end).toBe(1);
    expect(s.starts).toEqual([0]);
    expect(s.ev.map((e) => [e.b, e.k, e.a])).toEqual([
      [0, PC, 40],
      [0, ON, 60],
      [1, CC, 64],
      [1, BEND, 0],
      [1, OFF, 60],
    ]);
  });
  it('頭の無音は、最初の音を含む小節まで詰める', () => {
    /* 4/4 で最初の音は 9 拍目（3 小節目の頭から 1 拍あと） */
    const s = parseSmf(
      smfBytes(0, 480, [
        [
          [0, 0xc0, 5],
          [480 * 9, 0x90, 60, 100],
          [480, 0x80, 60, 0],
        ],
      ]),
    );
    expect(s.ev.map((e) => [e.b, e.k])).toEqual([
      [0, PC],
      [1, ON],
      [2, OFF],
    ]);
    expect(s.end).toBe(2);
  });
  it('対のない終わりの音は、曲の終わりに数えない', () => {
    const s = parseSmf(
      smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 0x80, 60, 0],
          [480 * 4000, 0x80, 61, 0],
        ],
      ]),
    );
    expect(s.end).toBe(1);
    expect(s.starts).toEqual([0]);
  });
  it('RMI（RIFF に入れた SMF）も読む', () => {
    const smf = smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 0x80, 60, 0],
        ],
      ]),
      le = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255],
      body = [...'RMID']
        .map((c) => c.charCodeAt(0))
        .concat(
          [...'data'].map((c) => c.charCodeAt(0)),
          le(smf.length),
          [...smf],
        ),
      rmi = new Uint8Array([...[...'RIFF'].map((c) => c.charCodeAt(0)), ...le(body.length), ...body]);
    expect(parseSmf(rmi).ev.map((e) => e.k)).toEqual([ON, OFF]);
  });
  it('拍子が変わると小節の頭もずれる', () => {
    expect(
      barStarts(
        [
          { b: 0, len: 3 },
          { b: 6, len: 4 },
        ],
        14,
      ),
    ).toEqual([0, 3, 6, 10]);
  });
  it('MIDI ファイルでないものと、音のないものは読めない', () => {
    expect(() => parseSmf(new Uint8Array([1, 2, 3]))).toThrow(SmfError);
    expect(() => parseSmf(smfBytes(0, 480, [[[0, 0xff, 0x51, 3, 7, 0xa1, 0x20]]]))).toThrow('音がありません');
    expect(() => parseSmf(smfBytes(0, 480, [[[0, 0x90, 60]]]))).toThrow(SmfError);
  });
});

describe('トラック', () => {
  it('出来事にトラックの番号を付け、トラック名を読む', () => {
    const name = [...'Violin'].map((c) => c.charCodeAt(0));
    const s = parseSmf(
      smfBytes(1, 480, [
        [
          [0, 0xff, 0x03, name.length, ...name],
          [0, 0x90, 60, 100],
          [480, 0x80, 60, 0],
        ],
        [
          [0, 0x90, 48, 90],
          [480, 0x80, 48, 0],
        ],
      ]),
    );
    expect(s.ev.filter((e) => e.k === ON).map((e) => [e.tr, e.a])).toEqual([
      [0, 60],
      [1, 48],
    ]);
    expect(s.names).toEqual(['Violin', '']);
  });
});

describe('トラックごとの出来事', () => {
  it('時刻は tick のまま、チャンネルの出来事とメタイベントに分ける（トラックの終わりは含めない）', () => {
    const r = readSmf(
      smfBytes(1, 96, [
        [
          [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20],
          [96, 0xff, 0x03, 2, 0x41, 0x42],
        ],
        [
          [0, 0x92, 60, 100],
          [48, 60, 0],
          [0, 0xc2, 5],
        ],
      ]),
    );
    expect(r.ppq).toBe(96);
    expect(r.tracks.map((t) => t.length)).toEqual([2, 3]);
    expect(r.tracks[0][0]).toMatchObject({ t: 0, ty: 0xff, a: 0x51 });
    expect([...(r.tracks[0][1].d ?? [])]).toEqual([0x41, 0x42]);
    expect(r.tracks[0][1].t).toBe(96);
    expect(r.tracks[1]).toEqual([
      { t: 0, ty: 0x90, ch: 2, a: 60, v: 100 },
      { t: 48, ty: 0x90, ch: 2, a: 60, v: 0 },
      { t: 48, ty: 0xc0, ch: 2, a: 5, v: 0 },
    ]);
  });
  it('MIDI ファイルでないものは読めない', () => {
    expect(() => readSmf(new Uint8Array([1, 2, 3]))).toThrow(SmfError);
  });
  it('ランニングステータスは前の状態バイトを引き継ぎ、同じ時刻の出来事は書かれた順に並ぶ', () => {
    const [msgs] = readSmf(
      smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 60, 0],
          [0, 62, 90],
        ],
      ]),
    ).tracks;
    expect(msgs.map((m) => [m.t, m.ty, m.a, m.v])).toEqual([
      [0, 0x90, 60, 100],
      [480, 0x90, 60, 0],
      [480, 0x90, 62, 90],
    ]);
  });
  it.each([
    ['F0', 0xf0],
    ['F7', 0xf7],
  ])('システムエクスクルーシブ（%s）はランニングステータスを解除する', (_, sx) => {
    const smf = smfBytes(0, 480, [
      [
        [0, 0x90, 60, 100],
        [0, sx, 1, 0xf7],
        [480, 60, 0],
      ],
    ]);
    expect(() => readSmf(smf)).toThrow('MIDI ファイルが壊れています');
  });
  it('システムエクスクルーシブは長さの分だけ読み飛ばし、後ろの出来事の時刻はずれない', () => {
    const [msgs] = readSmf(
      smfBytes(0, 480, [
        [
          [0, 0xf0, 2, 0x7e, 0xf7],
          [0, 0x90, 60, 100],
          [480, 0xf7, 0],
          [0, 0x80, 60, 0],
        ],
      ]),
    ).tracks;
    expect(msgs.map((m) => [m.t, m.ty, m.a])).toEqual([
      [0, 0x90, 60],
      [480, 0x80, 60],
    ]);
  });
  it('システムエクスクルーシブの長さが残りのバイトを超えるファイルは読めない', () => {
    const smf = smfBytes(0, 480, [
      [
        [0, 0x90, 60, 100],
        [0, 0xf0, 100, 0x7e],
      ],
    ]);
    expect(() => readSmf(smf)).toThrow('ファイルが途中で切れています');
  });
  it('トラックの終わりより後ろは読まず、出来事のないトラックは空の列になる', () => {
    const r = readSmf(
      smfBytes(1, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 0xff, 0x2f, 0],
          [480, 0x80, 60, 0],
        ],
        [],
      ]),
    );
    expect(r.tracks.map((t) => t.length)).toEqual([1, 0]);
  });
  it('途中で切れたファイルと、フォーマット 2 は読めない', () => {
    const smf = smfBytes(1, 480, [[[0, 0x90, 60, 100]]]);
    expect(() => readSmf(smf.subarray(0, smf.length - 6))).toThrow(SmfError);
    expect(() => readSmf(smfBytes(2, 480, [[[0, 0x90, 60, 100]]]))).toThrow(SmfError);
  });
});
