/** 鳴っている高さの読み方（DOM に依存しない） */
import { noteName } from '@lib/music/note';
import { cents, kanaOf, midiOf } from './tone';

/** 押さえている音のほかに鳴りうる音（半音）: 1 オクターブ下・上、1 オクターブと 5 度上、2 オクターブ上 */
const OVER = [0, -12, 12, 19, 24];
/**
 * 高さ m（MIDI の番号。小数つき）をどの音とみなすか。ref（押さえている音。運指表になければ 0）やその倍音の近くなら、
 * ずれが 50 セントを超えてもその音とみなす。息が強いと高さがずれるが、鳴らしている音の名前は変わらないため
 */
export function nearNote(m: number, ref: number): number {
  const k = ref ? OVER.find((d) => Math.abs(m - ref - d) < 1) : undefined;
  return k === undefined ? Math.round(m) : ref + k;
}
/** 図の上に出す音の名前と、音名・高さ・ずれ。鳴っていなければ（on が false）ずれを省く */
export function pitchText(f: number, ref: number, on = true): { name: string; sub: string } {
  const m = midiOf(f),
    r = nearNote(m, ref),
    d = r - ref,
    note =
      !ref || !d
        ? ''
        : d === 12
          ? '　押さえ方の 1 オクターブ上'
          : d === -12
            ? '　押さえ方の 1 オクターブ下'
            : `　押さえ方は${kanaOf(ref)}`;
  return {
    name: kanaOf(r),
    sub: `${noteName(r)}　${Math.round(f)} Hz${on ? `　${cents(100 * (m - r))} セント${note}` : ''}`,
  };
}
