/**
 * 音声ファイルを選ぶ・パネルへ落とすと、先頭の数秒を読み込む。ページごとの違いは、使う AudioContext と、復号した音から取り出す形
 * （take）、読み込めたあとの動き（onLoad）として受け取る。メッセージ（読み込み中・ファイル名と長さ・読めなかったとき）は共通。
 * ファイルの行を出していない入力のときは、読み込み中と失敗を行の外（away）にも出す。
 * 1 回読み込んで持つ入力で、capture.ts の AudioIn（ファイルを再生しながら解析器へ流し続ける入力）とは別のもの
 */
import { writeText } from '@lib/ui/dom';

export interface AudioFileOpts {
  /** ファイルを選ぶ <input type="file"> と、それを開くボタン */
  input: HTMLInputElement;
  button: Element;
  /** ファイルを落とすパネル。落とせるあいだ drop クラスを付ける */
  drop: HTMLElement;
  /** メッセージを出す要素。読めなかったときは er クラスを付ける */
  msg: Element;
  /** ファイルの行の外にメッセージを出す要素と、行を表示しているか。省略すると行の中だけで知らせる */
  away?: { msg: Element; shown: () => boolean };
  /** ファイルを渡されるたびに呼ぶ。返した関数が読み込めたときに真なら、取り出すだけにして onLoad を呼ばない（入力を切り替えない） */
  holdSwitch?: () => () => boolean;
  /** 先頭から使う長さ [s] */
  max: number;
  /** 復号に使う AudioContext。作れなければ null か例外（その環境では音声を扱えない） */
  context: () => BaseAudioContext | null;
  /** 復号した音から、ページの持つ形へ取り出す。n は max 秒までのサンプルの数。例外を投げたら、読めなかったものとする */
  take: (b: AudioBuffer, n: number) => void;
  /** 読み込めたあと */
  onLoad: () => void;
  /** ファイル名と長さのあいだの区切り。省くと「・」 */
  sep?: string;
}

/** 選ぶ・落とす操作を結び、ファイルを渡されるたびに読み込む。返すのは、入力の選択を変えたあとに呼ぶ関数 */
export function bindAudioFile(o: AudioFileOpts): () => void {
  /** 最後に渡されたファイルの番号。読み込みの途中で次を渡されたら、前のものの結果は捨てる */
  let job = 0;
  let loading = false;
  /** ファイルの行を出していない間の失敗の文。入力の選択を変えたら下ろす */
  let unseen = '';
  function tellAway(): void {
    if (!o.away) return;
    const { msg, shown } = o.away;
    writeText(msg, shown() ? '' : loading ? 'ファイルを読み込み中…' : unseen);
    msg.classList.toggle('er', !loading && unseen !== '');
  }
  /** ファイルの行の文を書き、行の外の知らせも合わせる */
  function tell(text: string, kind: '' | 'busy' | 'er'): void {
    writeText(o.msg, text);
    o.msg.classList.toggle('er', kind === 'er');
    loading = kind === 'busy';
    unseen = kind === 'er' && !o.away?.shown() ? text : '';
    tellAway();
  }
  async function open(f: File | undefined): Promise<void> {
    if (!f) return;
    const mine = ++job;
    const held = o.holdSwitch?.();
    let a: BaseAudioContext | null = null;
    try {
      a = o.context();
    } catch {
      /* 作れない環境 */
    }
    if (!a) {
      tell('この環境では音声を扱えません。', 'er');
      return;
    }
    tell('読み込み中…', 'busy');
    try {
      const b = await a.decodeAudioData(await f.arrayBuffer());
      if (mine !== job) return;
      o.take(b, Math.min(b.length, Math.round(b.sampleRate * o.max)));
      tell(`${f.name}${o.sep ?? '・'}${b.duration <= o.max ? `${b.duration.toFixed(1)} 秒` : `先頭 ${o.max} 秒`}`, '');
    } catch {
      if (mine !== job) return;
      tell('このファイルを読み込めませんでした。WAV・MP3・FLAC などの音声ファイルを選んでください。', 'er');
      return;
    }
    if (!held?.()) o.onLoad();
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
  return () => {
    unseen = '';
    tellAway();
  };
}
