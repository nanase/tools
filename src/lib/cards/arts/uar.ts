import { mod, P, pl, r1 } from '../draw';

export const loop = 5;

/** 文字 A（0x41）を送る線の値。スタートビット・下のビットから 8 つ・ストップビット */
const A = [0, 1, 0, 0, 0, 0, 0, 1, 0, 1],
  X0 = 5,
  /** 1 ビットの幅 */
  W = 8.4,
  HI = 9,
  LO = 25;
const y = (b: number): number => (b ? HI : LO);
/** 受信側の画面に出る文字 A の線 */
const LETTER = 'M100.5 28.3L105.5 15.8L110.5 28.3M102.4 24H108.6';

/* UART: 線の波形を受信側が 1 ビットずつ真ん中で読み取り、読み終えると右の画面に A が出る */
export function art(t: number): string {
  /* 4 秒で読み終え、1 秒はそのまま見せる */
  const n = Math.min(10, (mod(t + 4.2, loop) / 4) * 10),
    pts: [number, number][] = [
      [X0 - 4, HI],
      [X0, HI],
    ];
  let scale = `M${X0} 38H${X0 + 10 * W}`,
    reads = '';
  A.forEach((b, i) => {
    pts.push([X0 + i * W, y(b)], [X0 + (i + 1) * W, y(b)]);
    const x = r1(X0 + (i + 0.5) * W);
    if (i + 0.5 <= n)
      reads += `${P('a t', `M${x} ${y(b)}V38`)}<circle class="hd" cx="${x}" cy="${y(b)}" r="3.4"/><circle class="fa" cx="${x}" cy="${y(b)}" r="2.5"/>`;
  });
  for (let i = 0; i <= 10; i++) scale += `M${r1(X0 + i * W)} 35V41`;
  return (
    P('b', pl(pts)) +
    P('c t', scale) +
    reads +
    '<rect class="fs" x="95" y="8" width="21" height="28" rx="3"/>' +
    P('a', n >= 10 ? LETTER : 'M100 30H111')
  );
}
