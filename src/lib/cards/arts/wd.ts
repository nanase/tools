import { fx, hn, mod, P, TAU } from '../draw';

export const loop = 4;

/* 雑音除去: 左のマイクから雑音入りの波が右へ流れ、破線（閾値の処理の見立て）を越えると元の波だけが残る。
   波は 48 コマ（12 コマ/秒）で 1 周期ぶん進む */
const YC = 24,
  DX = 0.9,
  N = 48,
  SX = 60;
const clean = (i: number): number => {
  const p = (TAU * i) / N;
  return (0.55 + 0.45 * Math.cos(p)) * Math.sin(3 * p) * 14;
};
export function art(t: number): string {
  const f = Math.floor(mod(t, loop) * 12 + 1e-6) % N,
    at = (x: number): number => mod(Math.round((x - 21) / DX) - f, N),
    rough = (x: number): number => YC - clean(at(x)) - 9 * (hn(at(x) + 7) - 0.5),
    fine = (x: number): number => YC - clean(mod((x - 21) / DX - f, N));
  const n0 = 21,
    n1 = SX - 3;
  return (
    /* マイク */
    P('fc', 'M7 9q0 -4.5 4.5 -4.5t4.5 4.5v8q0 4.5 -4.5 4.5t-4.5 -4.5Z') +
    P('c', 'M4.5 16v1.5q0 7.5 7 7.5t7 -7.5v-1.5M11.5 25V43M5.5 43.5H17.5') +
    P('hd', 'M8.6 9.2h5.8v1.4h-5.8ZM8.6 12.6h5.8v1.4h-5.8Z') +
    P('b', fx(rough, n0, n0 + Math.floor((n1 - n0) / DX) * DX, Math.floor((n1 - n0) / DX))) +
    P('a', fx(fine, SX + 3, 92.5, 60)) +
    /* 境目 */
    P('c w', `M${SX} 3v4.8M${SX} 12.3v4.8M${SX} 21.6v4.8M${SX} 30.9v4.8M${SX} 40.2v4.8`) +
    /* ヘッドホン */
    P('c', 'M98 25V21Q98 8.5 106 8.5T114 21V25') +
    P(
      'fc',
      'M95.5 25.5q0 -1.5 1.5 -1.5h2.5q1.5 0 1.5 1.5v11q0 1.5 -1.5 1.5h-2.5q-1.5 0 -1.5 -1.5ZM111 25.5q0 -1.5 1.5 -1.5h2.5q1.5 0 1.5 1.5v11q0 1.5 -1.5 1.5h-2.5q-1.5 0 -1.5 -1.5Z',
      ' style="opacity:1"',
    )
  );
}
