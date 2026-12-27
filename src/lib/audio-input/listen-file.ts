/**
 * 聴き比べのページのファイル入力: 入力のパネルの要素（#ls-file・#ls-fileBtn・#ls-fileMsg・#ls-fileAway・.a-set）を audio-file.ts へつなぎ、
 * 読めたら入力の選択（#ls-src）をファイルにする。固定の id を使うので、1 ページに 1 本だけ置く
 */
import { $ } from '@lib/ui/dom';
import { type AudioFileOpts, bindAudioFile } from './audio-file';

export interface ListenFileOpts extends Pick<AudioFileOpts, 'max' | 'context' | 'take' | 'holdSwitch'> {
  /** 今の入力がファイルか */
  isFile: () => boolean;
  /** ファイルを選んでいる間に、別のファイルを読んだ */
  reload: () => void;
}

/** 返すのは、入力の選択を変えたあとに呼ぶ関数 */
export function bindListenFile({ isFile, reload, ...o }: ListenFileOpts): () => void {
  return bindAudioFile({
    ...o,
    input: $<HTMLInputElement>('#ls-file'),
    button: $('#ls-fileBtn'),
    drop: $('.a-set'),
    msg: $('#ls-fileMsg'),
    away: { msg: $('#ls-fileAway'), shown: isFile },
    onLoad: () => {
      if (!isFile()) $<HTMLButtonElement>('#ls-src button[data-v="file"]').click();
      else reload();
    },
  });
}
