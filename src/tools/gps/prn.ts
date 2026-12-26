/** C/A コード。IS-GPS-200N の 3.3.2.3 と表 3-Ia から作る */
const TAPS = [
  [2, 6],
  [3, 7],
  [4, 8],
  [5, 9],
  [1, 9],
  [2, 10],
  [1, 8],
  [2, 9],
  [3, 10],
  [2, 3],
  [3, 4],
  [5, 6],
  [6, 7],
  [7, 8],
  [8, 9],
  [9, 10],
  [1, 4],
  [2, 5],
  [3, 6],
  [4, 7],
  [5, 8],
  [6, 9],
  [1, 3],
  [4, 6],
  [5, 7],
  [6, 8],
  [7, 9],
  [8, 10],
  [1, 6],
  [2, 7],
  [3, 8],
  [4, 9],
] as const;
/** 衛星 prn のコードの初めの n チップ（0 と 1） */
export function chips(prn: number, n: number): number[] {
  const [p, q] = TAPS[prn - 1],
    a = Array<number>(10).fill(1),
    b = Array<number>(10).fill(1);
  return Array.from({ length: n }, () => {
    const v = a[9] ^ b[p - 1] ^ b[q - 1];
    a.unshift(a[2] ^ a[9]);
    a.pop();
    b.unshift(b[1] ^ b[2] ^ b[5] ^ b[7] ^ b[8] ^ b[9]);
    b.pop();
    return v;
  });
}
