import { describe, expect, it } from 'vitest';
import {
  type FilePart,
  fold,
  meterOf,
  octaveShift,
  partsOf,
  pickSingle,
  shiftLabel,
  unreadableMsg,
} from '../../src/lib/music/midi-file';
import { parseSmf, SmfError } from '../../src/lib/music/smf';
import { smfBytes } from '../smf-bytes';

/** 拍 0 から 1 拍ずつ並べた音（lo から hi まで、全音階でなく半音で間引く） */
const run = (lo: number, hi: number) => {
  const ns = [];
  for (let n = lo, t = 0; n <= hi; n += 4, t++) ns.push({ t, d: 1, n, v: 80 });
  return ns;
};
const part = (id: string, lo: number, hi: number): FilePart => {
  const notes = run(lo, hi);
  return {
    id,
    tr: 0,
    ch: 0,
    name: id,
    drum: false,
    notes,
    lo,
    hi,
    mean: notes.reduce((s, x) => s + x.n, 0) / notes.length,
  };
};

describe('パート', () => {
  it('トラックとチャンネルの組でパートに分け、チャンネル 10 は打楽器にする', () => {
    const name = [...'Right'].map((c) => c.charCodeAt(0));
    const ps = partsOf(
      parseSmf(
        smfBytes(1, 480, [
          [
            [0, 0xff, 0x03, name.length, ...name],
            [0, 0x90, 72, 100],
            [480, 0x80, 72, 0],
          ],
          [
            [0, 0xc0, 40],
            [0, 0x90, 48, 90],
            [960, 0x80, 48, 0],
            [0, 0x99, 36, 100],
            [240, 0x89, 36, 0],
          ],
        ]),
      ),
    );
    expect(ps.map((p) => [p.id, p.name, p.drum])).toEqual([
      ['0:0', 'Right', false],
      ['1:0', 'ヴァイオリン', false],
      ['1:9', 'パーカッション', true],
    ]);
    expect(ps[1].notes).toEqual([{ t: 0, d: 2, n: 48, v: 90 }]);
  });
  it('1 つのトラックに音のあるチャンネルが 2 つ以上あれば、トラック名でなく GM の音色名にする（format 0 のトラック名は曲名が多い）', () => {
    const name = [...'My Song'].map((c) => c.charCodeAt(0));
    const ps = partsOf(
      parseSmf(
        smfBytes(0, 480, [
          [
            [0, 0xff, 0x03, name.length, ...name],
            [0, 0xc1, 32],
            [0, 0x90, 60, 100],
            [0, 0x91, 36, 100],
            [480, 0x80, 60, 0],
            [0, 0x81, 36, 0],
          ],
        ]),
      ),
    );
    expect(ps.map((p) => p.name)).toEqual(['グランドピアノ', 'アコースティックベース']);
  });
});

describe('音域', () => {
  it('オクターブ単位で、音域に最も多く収まる幅を選ぶ', () => {
    expect(octaveShift([{ notes: run(36, 48), lo: 52, hi: 86 }])).toBe(24);
    expect(octaveShift([{ notes: run(60, 72), lo: 52, hi: 86 }])).toBe(0);
  });
  it('外れた音を 1 オクターブずつ寄せる', () => {
    expect(fold(40, 52, 86)).toBe(52);
    expect(fold(90, 52, 86)).toBe(78);
    expect(fold(60, 52, 86)).toBe(60);
  });
  it('1 パートの楽器では、収まる割合が同じなら高いパートを選ぶ', () => {
    const q = [part('vn1', 67, 84), part('vn2', 55, 76), part('va', 48, 69), part('vc', 36, 64)];
    expect(pickSingle(q, 55, 100)).toBe('vn1');
    expect(pickSingle([{ ...q[0], drum: true }], 55, 100)).toBeNull();
  });
  it('収まる割合が少し低くても、高いパート（旋律）を選ぶ', () => {
    /* 旋律は 10 音のうち 1 音が音域の上に外れる（0.9）、低音はすべて収まる（1.0） */
    const mel = part('mel', 64, 100),
      bass = part('bass', 40, 60);
    expect(pickSingle([bass, mel], 52, 86)).toBe('mel');
  });
  it('移した幅を文にする', () => {
    expect(shiftLabel(0)).toBe('');
    expect(shiftLabel(-12)).toBe('1 オクターブ下げて演奏');
    expect(shiftLabel(24)).toBe('2 オクターブ上げて演奏');
  });
});

describe('拍子', () => {
  it('小節の頭の拍から、拍子の変化 [拍, 1 小節の拍の数] を作る', () => {
    expect(meterOf([0, 4, 8, 11, 14])).toEqual([
      [0, 4],
      [8, 3],
    ]);
    expect(meterOf([0])).toEqual([[0, 4]]);
  });
});

describe('MIDI ファイルを読めなかったときのメッセージ', () => {
  it('SmfError は、読めない理由を添える', () => {
    expect(unreadableMsg('a.mid', new SmfError('MIDI ファイルではありません'))).toBe(
      'a.mid を読み込めませんでした。MIDI ファイルではありません。',
    );
  });
  it('SmfError 以外の例外は、英語の文を出さず、ファイル名だけで知らせる', () => {
    expect(unreadableMsg('a.mid', new TypeError('Cannot read properties of undefined'))).toBe(
      'a.mid を読み込めませんでした。',
    );
    expect(unreadableMsg('a.mid', 'x')).toBe('a.mid を読み込めませんでした。');
  });
});
