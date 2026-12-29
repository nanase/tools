/** 楽器の 18 本の管と、その音 */
import type { StruckSound } from '@lib/audio/struck-sound';
import { HAMMERS, type Hammer, type Partial, render, strike } from './tone';
import { fitLen, makeTube, type Tube } from './tube';

/** 音域（C4〜F5） */
export const LO = 60,
  HI = 77,
  NT = HI - LO + 1;
const NAMES = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
export const kana = (n: number): string => NAMES[((n % 12) + 12) % 12];
/** 低い音からの管 */
export const tubes: readonly Tube[] = Array.from({ length: NT }, (_, i) => makeTube(fitLen(LO + i)));
/** 音域の外の音を、オクターブ単位で音域に移す */
export const into = (n: number): number =>
  n < LO ? n + 12 * Math.ceil((LO - n) / 12) : n > HI ? n - 12 * Math.ceil((n - HI) / 12) : n;

/** 部分音の組。下の桁から 1 番目の部分音 */
export const ALL = 0xffff,
  CORE = 0b111000;
/** 聞こえる高さを決める部分音（4・5・6 番目）か。k は 0 から数える */
export const isCore = (k: number): boolean => ((CORE >> k) & 1) === 1;

export class Chimes {
  ham: Hammer = HAMMERS.std;
  /** 鳴らす部分音の組 */
  mask = ALL;
  constructor(private readonly sound: StruckSound) {}
  /** 管 i を叩いたときの部分音 */
  parts(i: number): Partial[] {
    return strike(tubes[i], this.ham);
  }
  private wave(i: number): AudioBuffer {
    const { ham, mask } = this;
    return this.sound.wave([i, ham.id, mask].join('/'), () =>
      render(
        this.parts(i).map((p, k) => ((mask >> k) & 1 ? p : { ...p, a: 0 })),
        ham,
      ),
    );
  }
  /** 管 i を時刻 at に強さ v で叩く */
  hit(i: number, at = 0, v = 1): void {
    this.sound.play(i, this.wave(i), at, v, (i / (NT - 1) - 0.5) * 0.7);
  }
  /** すべての管を時刻 at から止める */
  damp(at: number, tau = 0.09): void {
    for (let i = 0; i < NT; i++) this.sound.damp(i, at, tau);
  }
  /** 曲で使う音 notes の管から順に、すべての管の波形を作っておく */
  warm(notes: Iterable<number>): void {
    const order = new Set([...Array.from(notes, (n) => n - LO), ...tubes.keys()]);
    this.sound.warm([...order].map((i) => () => void this.wave(i)));
  }
}
