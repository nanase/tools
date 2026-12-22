import { mod, P, pl, r1 } from '../draw';

export const loop = 4;

const X0 = 40,
  X1 = 80,
  /** 1 ビットの長さ */
  W = 13.4,
  OUT = [1, 0, 1, 1],
  IN = [1, 1, 0, 1];

/** 線を進むビット。1 は塗り、0 は中を抜く。dir は進む向き */
const bits = (y: number, seq: number[], c: string, d: number, dir: number): string => {
  let s = '';
  for (let k = -1; k <= 4; k++) {
    const x = X0 + k * W + 3.5 + (dir > 0 ? mod(d, W) : W - mod(d, W)),
      n = dir > 0 ? k - Math.floor(d / W + 1e-9) : k + 1 + Math.floor(d / W + 1e-9),
      v = seq[mod(n, 4)];
    if (x > X0 - 7 && x < X1 + 1)
      s += `<rect class="hd" x="${r1(x)}" y="${y - 3.2}" width="6.4" height="6.4"/><rect class="${v ? `f${c}` : c}" x="${r1(x + 0.6)}" y="${y - 2.6}" width="5.2" height="5.2"/>`;
  }
  return s;
};

/* SPI: 左がマスタのマイコン、右がスレーブのフラッシュメモリ。線は上から SCK・MOSI・MISO・CS。
   SCK の波とビットは同じ速さで進み、1 クロックに 1 ビットを両方向へ同時に送る */
export function art(t: number): string {
  const d = (mod(t, loop) / loop) * W * 8 + 3.1,
    ck: [number, number][] = [];
  for (let k = -2; k <= 9; k++) {
    const x = X0 + k * (W / 2) + mod(d, W),
      up = mod(k, 2) === 0,
      a = Math.min(X1 + 3, Math.max(X0 - 3, x)),
      b = Math.min(X1 + 3, Math.max(X0 - 3, x + W / 2));
    if (b > a) ck.push([a, up ? 6.5 : 13], [b, up ? 6.5 : 13]);
  }
  let pins = '';
  for (const x of [12, 20, 28]) pins += `M${x} 6V3M${x} 42V45`;
  for (const y of [10, 19.5, 29, 38.5]) pins += `M7 ${y}H4M113 ${y}H116`;
  return (
    P('c', 'M36 19.5H84M36 29H84M36 38.5H84') +
    bits(19.5, OUT, 'a', d, 1) +
    bits(29, IN, 'b', d, -1) +
    P('a', pl(ck)) +
    P('c', pins) +
    '<rect class="hd" x="7" y="6" width="31" height="36" rx="2"/><rect class="fa" x="7" y="6" width="31" height="36" rx="2" opacity=".25"/><rect class="c" x="7" y="6" width="31" height="36" rx="2"/>' +
    '<rect class="a" x="14" y="15" width="17" height="18" rx="1"/><circle class="fc" cx="11.5" cy="10.5" r="1.5"/>' +
    '<rect class="hd" x="82" y="6" width="31" height="36" rx="2"/><rect class="fb" x="82" y="6" width="31" height="36" rx="2" opacity=".25"/><rect class="c" x="82" y="6" width="31" height="36" rx="2"/>' +
    P('b', 'M89 16.5V31.5C89 37 106 37 106 31.5V16.5M89 24C89 29.5 106 29.5 106 24') +
    '<ellipse class="b" cx="97.5" cy="16.5" rx="8.5" ry="4"/>'
  );
}
