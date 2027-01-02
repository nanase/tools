/**
 * 図を出せないとき（WebGL2 がない・描画が止まった）に、メッセージの後ろへ敷く線画。見た目は styles/site.css の .gl-note。
 * 絵は public/gl-art/<name>.webp（狭い画面では <name>-m.webp）で、scripts/gl-art.ts が本来の図から作る。使うページと名前の対応は test/gl-art.test.ts が確かめる
 */

/** メッセージの要素に付ける属性。絵は、メッセージを図の代わりに出すまで読み込まない */
export const glArt = (name: string): { style: string } => {
  const url = (f: string): string => `url(${import.meta.env.BASE_URL}gl-art/${f}.webp)`;
  return { style: `--gl-art:${url(name)};--gl-art-m:${url(`${name}-m`)}` };
};

/** メッセージを、図の代わりに出す形（線画の上、図の中央）にする。文を入れてから呼ぶ。図を残したまま知らせるときは on を false にする */
export function glNote(msg: HTMLElement, on = true): void {
  msg.classList.toggle('gl-note', on);
  /* 理由と、表示できないもの・使えるものの間で折り返す。「WebGL2 を」の途中では折り返さない */
  if (on)
    msg.textContent = (msg.textContent ?? '')
      .replace(/(ため、|。)(?=[^\n])|(?<=WebGL2)(?=（)/g, '$1\n')
      .replace('WebGL2 を', 'WebGL2\u00a0を');
}
