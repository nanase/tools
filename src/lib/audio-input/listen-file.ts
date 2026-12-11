/**
 * 聴き比べのページのファイル入力: 入力の枠の要素（#ls-file・#ls-fileBtn・#ls-fileMsg・.a-set）を audio-file.ts へつなぎ、
 * 読めたら入力の選択（#ls-src）をファイルにする。固定の id を使うので、1 ページに 1 本だけ置く
 */
import { $ } from '@lib/ui/dom';
import { type AudioFileOpts, bindAudioFile } from './audio-file';

export interface ListenFileOpts extends Pick<AudioFileOpts, 'max' | 'context' | 'take'> {
  /** 今の入力がファイルか */
  isFile: () => boolean;
  /** ファイルを選んでいる間に、別のファイルを読んだ */
  reload: () => void;
}

export function bindListenFile({ isFile, reload, ...o }: ListenFileOpts): void {
  bindAudioFile({
    ...o,
    input: $<HTMLInputElement>('#ls-file'),
    button: $('#ls-fileBtn'),
    drop: $('.a-set'),
    msg: $('#ls-fileMsg'),
    onLoad: () => {
      if (!isFile()) $<HTMLButtonElement>('#ls-src button[data-v="file"]').click();
      else reload();
    },
  });
}
