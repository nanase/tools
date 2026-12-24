/** リコーダーの計算: 運指表、管の共鳴、鳴る高さ、音の移り、曲のデータ、手持ちの MIDI ファイル、音の読み方 */
import { describe, expect, it } from 'vitest';
import type { FNote } from '../src/lib/music/midi-file';
import type { Smf } from '../src/lib/music/smf';
import { BODY } from '../src/tools/recorder/body';
import { field, hz, modes } from '../src/tools/recorder/bore';
import { BREATH } from '../src/tools/recorder/breath';
import { open, type Sys, table } from '../src/tools/recorder/fingers';
import { Blower, PMAX } from '../src/tools/recorder/flute';
import { Held } from '../src/tools/recorder/held';
import { nearNote, pitchText } from '../src/tools/recorder/pitch';
import { LEAD, partOf } from '../src/tools/recorder/play';
import { fileSong, SONGS } from '../src/tools/recorder/score';
import { Shadow } from '../src/tools/recorder/shadow';
import { cents, kanaOf, LOW, midiOf, TOP, tone } from '../src/tools/recorder/tone';

const SYS: readonly Sys[] = ['b', 'g'];
const NOTES = Array.from({ length: TOP - LOW + 1 }, (_, i) => LOW + i);
/** 音 m を、ちょうどの息の k 倍で吹いたときの高さ（MIDI の番号。鳴らなければ NaN） */
function pitch(sys: Sys, m: number, k = 1): number {
  const t = tone(sys, table(sys)[m]),
    s = new Shadow();
  s.start(t);
  s.set(t, Math.min(PMAX, t.p * k));
  for (let i = 0; i < 14; i++) s.run(0.012);
  return s.f ? midiOf(s.f) : Number.NaN;
}

describe('運指', () => {
  it('どちらの方式も、低いドから 2 オクターブ上のドまでの全部の音に、別々の押さえ方がある', () => {
    for (const sys of SYS) {
      const all = NOTES.map((m) => table(sys)[m]);
      expect(new Set(all).size).toBe(NOTES.length);
      for (const s of all) expect(s).toMatch(/^[xoh][xo]{5}[xoh]{2}$/);
    }
  });
  it('2 つの方式で違うのは、ファとファ♯だけ', () => {
    expect(NOTES.filter((m) => table('b')[m] !== table('g')[m])).toEqual([77, 78, 89, 90]);
  });
  it('半開きは、ふさぐと開くの間', () => {
    const [thumb, , , , , , six, seven] = open('hxxxxxhh');
    for (const o of [thumb, six, seven]) {
      expect(o).toBeGreaterThan(0);
      expect(o).toBeLessThan(1);
    }
  });
});

describe('管の共鳴', () => {
  it('孔を全部ふさぐと、いちばん低い共鳴は低いドの近くになり、次の共鳴はほぼ 1 オクターブ上になる', () => {
    const [a, b] = modes(BODY.b, open(table('b')[LOW]));
    expect(Math.abs(midiOf(a.f) - LOW)).toBeLessThan(0.5);
    expect(Math.abs(12 * Math.log2(b.f / a.f) - 12)).toBeLessThan(1);
  });
  it('下の孔から順に開けると、いちばん低い共鳴が上がる', () => {
    const f = [8, 7, 6, 5, 4, 3, 2].map((n) => modes(BODY.b, open('x'.repeat(n) + 'o'.repeat(8 - n)))[0].f);
    for (let i = 1; i < f.length; i++) expect(f[i]).toBeGreaterThan(f[i - 1]);
  });
  it('圧力の振れ方は、低いソで 1 つの山、高いソで符号の違う 2 つの山になる', () => {
    /* 振れ幅の 1 割より大きい所で、符号が変わる回数 */
    const turns = (m: number): number => {
      const s = [...field(BODY.b, open(table('b')[m]), hz(m))].filter((v) => Math.abs(v) > 0.1).map(Math.sign);
      return s.filter((v, i) => i && v !== s[i - 1]).length;
    };
    expect(turns(79)).toBe(0);
    expect(turns(91)).toBe(1);
  });
});

describe('鳴る高さ', () => {
  it('ちょうどの息なら、どの音も平均律から 5 セント以内。ジャーマン式の高いソ♯だけは 30 セント以内', () => {
    for (const sys of SYS)
      for (const m of NOTES) {
        const c = Math.abs(100 * (pitch(sys, m) - m));
        expect(c, `${sys} ${m}`).toBeLessThan(sys === 'g' && m === 92 ? 30 : 5);
      }
  }, 60000);
  it('息を強めると高く、弱めると低くなる', () => {
    for (const m of [72, 79, 84, 88]) {
      const [low, mid, high] = [0.75, 1, 1.4].map((k) => pitch('b', m, k));
      expect(low).toBeLessThan(mid);
      expect(high).toBeGreaterThan(mid);
      expect(high - low).toBeLessThan(1);
    }
  });
  it('低いドを 3.5 倍の息で吹くと、1 オクターブ上の近くへ移る', () => {
    expect(Math.abs(pitch('b', 72, 3.5) - 84)).toBeLessThan(1);
  });
  it('息の表は、全部の音にあり、上限を超えない', () => {
    for (const sys of SYS)
      for (const m of NOTES) {
        expect(BREATH[sys][m]).toBeGreaterThan(40);
        expect(BREATH[sys][m]).toBeLessThan(PMAX);
      }
  });
  it('前の音が鳴っていても、舌で鳴らし直すと狙った音に移る', () => {
    for (const [a, b] of [
      [72, 96],
      [96, 72],
      [79, 91],
      [88, 74],
      [95, 83],
    ]) {
      const s = new Shadow();
      for (const m of [a, b]) {
        const t = tone('b', table('b')[m]);
        s.start(t);
        s.set(t, t.p);
        for (let i = 0; i < 14; i++) s.run(0.012);
      }
      expect(Math.abs(midiOf(s.f) - b), `${a} → ${b}`).toBeLessThan(0.3);
    }
  });
});

describe('曲', () => {
  it('音はどれも音域に収まり、前の音の終わりから始まる', () => {
    for (const s of SONGS) {
      let t = 0;
      for (const x of s.notes) {
        expect(x.n).toBeGreaterThanOrEqual(LOW);
        expect(x.n).toBeLessThanOrEqual(TOP);
        expect(x.t).toBeCloseTo(t, 9);
        t += x.d;
      }
      expect(s.line.end).toBeCloseTo(t, 9);
    }
  });
  it('グリーンスリーブスの高いファは前半だけに出て、後半はソ・ファ♯・ミになる', () => {
    const n = SONGS[0].notes.map((x) => x.n);
    const half = n.indexOf(91);
    expect(n.slice(0, half).filter((m) => m > 88)).toEqual([89, 89]);
    expect(n.slice(half).filter((m) => m > 88)).toEqual([91, 91, 90, 91, 91, 90]);
  });
  it('秒から拍へ戻せる', () => {
    for (const s of SONGS) for (const b of [0, 3.5, s.line.end]) expect(s.beat(s.line.sec(b))).toBeCloseTo(b, 9);
  });
  it('途中の拍から弾くと、その拍で伸ばしている音から始まる。速さは間隔に効く', () => {
    const [s] = SONGS,
      x = s.notes[3],
      from = x.t + x.d / 2,
      a = partOf(s, 'b', from, 1),
      b = partOf(s, 'b', from, 2);
    expect(a.notes[0]).toBe(x);
    expect(a.ev[0].t).toBeCloseTo(LEAD, 9);
    expect(b.ev.length).toBe(a.ev.length);
    expect((a.ev[1].t - LEAD) / (b.ev[1].t - LEAD)).toBeCloseTo(2, 6);
  });
  it('終わりの拍からは、弾く音がない', () => {
    for (const s of SONGS) expect(partOf(s, 'b', s.line.end, 1).ev).toEqual([]);
  });
  it('最後は休みで終わる', () => {
    for (const s of SONGS) expect(partOf(s, 'g', 0, 1).ev.at(-1)?.modes).toBeNull();
  });
});

describe('MIDI ファイルの曲', () => {
  const smf = {
      ev: [],
      bpm: 120,
      tempo: [
        [0, 1],
        [5, 2],
      ],
      starts: [0, 4, 8],
      end: 8,
      chans: [0],
      names: [''],
    } as unknown as Smf,
    n = (t: number, d: number, m: number): FNote => ({ t, d, n: m, v: 80 });
  it('途中から入るパートは最初の音を頭にし、音域の外の音はオクターブを移す', () => {
    const s = fileSong(smf, [n(4, 1, 60), n(5, 2, 100)], 12, 'x.mid');
    expect(s.notes).toEqual([
      { t: 0, d: 1, n: 72 },
      { t: 1, d: 2, n: 88 },
    ]);
    expect(s.line.end).toBe(3);
    for (const b of [0, 1.5, 3]) expect(s.beat(s.line.sec(b))).toBeCloseTo(b, 9);
  });
});

describe('鍵盤の押し方', () => {
  it('最後に押した音を鳴らし、離すと残った音へ戻る', () => {
    const h = new Held();
    expect(h.press('p1', 72)).toBe(true);
    expect(h.press('p1', 72)).toBe(false);
    expect(h.press('p2', 76)).toBe(true);
    expect(h.release('p1')).toBe(false);
    expect(h.now).toBe(76);
    h.press('p3', 79);
    expect(h.release('p3')).toBe(true);
    expect(h.now).toBe(76);
    expect(h.release('p2')).toBe(true);
    expect(h.now).toBe(0);
    expect(h.release('p2')).toBe(false);
  });
  it('フォーカスが外れても、ポインタで押している音は離さない', () => {
    const h = new Held();
    h.press('p1', 74);
    expect(h.releaseAll('k')).toBe(false);
    h.press('k ', 77);
    expect(h.releaseAll('k')).toBe(true);
    expect(h.now).toBe(74);
  });
});

describe('音を出す笛', () => {
  const FS = 48000,
    /** ms ミリ秒ぶん進めたときの最大値 */
    peak = (b: Blower, ms: number): number => {
      let v = 0;
      for (let i = 0; i < (ms * FS) / 1000; i++) v = Math.max(v, Math.abs(b.step()));
      return v;
    };
  it('弱い息でも、出だしだけが大きく鳴らない', () => {
    for (const m of [72, 79, 90]) {
      const b = new Blower(FS),
        t = tone('b', table('b')[m]),
        full = new Blower(FS);
      b.note(t.modes, t.f, t.p * 0.3, 0.3, true);
      full.note(t.modes, t.f, t.p, 1, true);
      expect(peak(b, 60), `${m}`).toBeLessThan(peak(full, 60) * 0.3);
    }
  });
  it('息を止めると、0.3 秒で無音になる', () => {
    const b = new Blower(FS),
      t = tone('b', table('b')[84]);
    b.note(t.modes, t.f, t.p, 1, true);
    expect(peak(b, 200)).toBeGreaterThan(0.01);
    b.to = 0;
    peak(b, 300);
    expect(peak(b, 50)).toBe(0);
  });
});

describe('音の読み方', () => {
  it('50 セントを超えてずれても、押さえている音とみなす', () => {
    expect(nearNote(79.7, 79)).toBe(79);
    expect(nearNote(91.6, 79)).toBe(91);
    expect(nearNote(79.7, 0)).toBe(80);
  });
  it('1 オクターブ上で鳴ったら、そう書く', () => {
    expect(pitchText(hz(91), 79)).toEqual({ name: '高いソ', sub: 'G6　1575 Hz　±0 セント　押さえ方の 1 オクターブ上' });
    expect(pitchText(hz(79), 79, false).sub).toBe('G5　788 Hz');
    expect(pitchText(hz(79), 79).sub).toBe('G5　788 Hz　±0 セント');
  });
  it('音の名前とずれの書き方', () => {
    expect([72, 84, 96].map(kanaOf)).toEqual(['ド', '高いド', 'さらに高いド']);
    expect([0.2, 3, -12].map(cents)).toEqual(['±0', '+3', '−12']);
  });
});
