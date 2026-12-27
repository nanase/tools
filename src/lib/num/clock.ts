/**
 * 時刻の入口。performance.now・Date.now・new Date() は直接呼ばず、ここを通す。
 * テストやヘッドレスの検査では、setPerfSource()・setEpochSource() で固定できる（乱数の setRandomSource() と同じ形）。
 * 日時で中身が変わるページ（月・日の出・潮など）も、epoch を固定すれば表示が決まる。
 * 読み込んだ後に performance.now や Date を上書きしても届かない（vi.useFakeTimers など）。固定には setPerfSource・setEpochSource を使う。
 *
 * AudioWorklet は別の実行環境で、主スレッドでの差し替えが届かず、performance もない。
 * organ/worklet.ts の負荷の測定は Date.now のまま残してあり、この入口を取り込まない
 */

/** performance.now を束縛したもの。引数なしで呼べる */
const nativePerf: () => number = performance.now.bind(performance);

/**
 * 差し替えられる performance.now。ページを開いてからの経過 [ms]。アニメーションの経過時間・間隔の測定に使う。
 * 内側のループから呼ばれても遅くならないよう、関数で包まず束縛そのものを差し替える（ES モジュールの生きた束縛）。
 * 呼ぶ側は、取り込んだ名前をそのまま呼ぶか渡す。値を別の変数に保存すると、差し替えが届かなくなる
 */
export let perfNow: () => number = nativePerf;

/** perfNow の元を差し替える。null で performance.now へ戻す */
export function setPerfSource(f: (() => number) | null): void {
  perfNow = f ?? nativePerf;
}

/** perfNow の秒版 [s]。perfNow に従う。音の予約や図の時刻を秒でそろえるページが使う */
export const nowS = (): number => perfNow() / 1000;

/** 差し替えられる Date.now。UNIX 時刻 [ms]。現在の日時を使うページの「今」に使う。使い方は perfNow と同じ */
export let epochNow: () => number = Date.now;

/** epochNow の元を差し替える。null で Date.now へ戻す */
export function setEpochSource(f: (() => number) | null): void {
  epochNow = f ?? Date.now;
}

/** 今の日時。new Date() の代わり。epochNow に従う */
export function nowDate(): Date {
  return new Date(epochNow());
}
