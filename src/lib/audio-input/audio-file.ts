/**
 * 音声ファイルを選ぶ・枠へ落とすと、先頭の数秒を読み込む。ページごとの違いは、使う AudioContext と、復号した音から取り出す形
 * （take）、読み込めたあとの動き（onLoad）として受け取る。知らせの文（読み込み中・ファイル名と長さ・読めなかったとき）は共通。
 * 1 回読み込んで持つ入力で、capture.ts の AudioIn（ファイルを再生しながら解析器へ流し続ける入力）とは別のもの
 */
import { writeText } from '@lib/ui/dom';

export interface AudioFileOpts {
  /** ファイルを選ぶ <input type="file"> と、それを開くボタン */
  input: HTMLInputElement;
  button: Element;
  /** ファイルを落とす枠。落とせるあいだ drop クラスを付ける */
  drop: HTMLElement;
  /** 知らせを出す要素。読めなかったときは er クラスを付ける */
  msg: Element;
  /** 先頭から使う長さ [s] */
  max: number;
  /** 復号に使う AudioContext。作れなければ null か例外（その環境では音声を扱えない） */
  context: () => BaseAudioContext | null;
  /** 復号した音から、ページの持つ形へ取り出す。n は max 秒までの標本の数。例外を投げたら、読めなかったものとする */
  take: (b: AudioBuffer, n: number) => void;
  /** 読み込めたあと */
  onLoad: () => void;
  /** ファイル名と長さのあいだの区切り。省くと「・」 */
  sep?: string;
}

/** 選ぶ・落とす操作を結び、ファイルを渡されるたびに読み込む */
export function bindAudioFile(o: AudioFileOpts): void {
  /** 最後に渡されたファイルの番号。読み込みの途中で次を渡されたら、前のものの結果は捨てる */
  let job = 0;
  async function open(f: File | undefined): Promise<void> {
    if (!f) return;
    const mine = ++job;
    let a: BaseAudioContext | null = null;
    try {
      a = o.context();
    } catch {
      /* 作れない環境 */
    }
    if (!a) {
      writeText(o.msg, 'この環境では音声を扱えません');
      return;
    }
    writeText(o.msg, '読み込み中…');
    o.msg.classList.remove('er');
    try {
      const b = await a.decodeAudioData(await f.arrayBuffer());
      if (mine !== job) return;
      o.take(b, Math.min(b.length, Math.round(b.sampleRate * o.max)));
      writeText(
        o.msg,
        `${f.name}${o.sep ?? '・'}${b.duration <= o.max ? `${b.duration.toFixed(1)} 秒` : `先頭 ${o.max} 秒`}`,
      );
      o.msg.classList.remove('er');
    } catch {
      if (mine !== job) return;
      writeText(o.msg, 'このファイルを読み込めませんでした（WAV・MP3・FLAC など）');
      o.msg.classList.add('er');
      return;
    }
    o.onLoad();
  }
  o.button.addEventListener('click', () => o.input.click());
  o.input.addEventListener('change', () => {
    void open(o.input.files?.[0]);
    o.input.value = '';
  });
  o.drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    o.drop.classList.add('drop');
  });
  o.drop.addEventListener('dragleave', (e) => {
    if (!o.drop.contains(e.relatedTarget as Node | null)) o.drop.classList.remove('drop');
  });
  o.drop.addEventListener('drop', (e) => {
    e.preventDefault();
    o.drop.classList.remove('drop');
    void open(e.dataTransfer?.files[0]);
  });
}
