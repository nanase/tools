/** サンプルの間を、窓付きの sinc で補う。D/A 変換の後の波形に近づけ、低い標本化周波数でも曲線を折れ線にしない */

/** 前後に要る余分の点数 */
export const PAD = 8;
/** 補間の係数（倍率ごと。[端数の番号][点]） */
const kernels = new Map<number, Float32Array[]>();

function kernel(u: number): Float32Array[] {
  let ks = kernels.get(u);
  if (!ks) {
    ks = Array.from({ length: u }, (_, f) => {
      const k = Float32Array.from({ length: 2 * PAD }, (_, j) => {
        const t = Math.PI * (j - PAD + 1 - f / u);
        return t === 0 ? 1 : (Math.sin(t) / t) * (0.5 + 0.5 * Math.cos(t / PAD));
      });
      /* 係数の和を 1 にそろえ、直流の大きさを変えない */
      const sum = k.reduce((a, b) => a + b, 0);
      return k.map((v) => v / sum);
    });
    kernels.set(u, ks);
  }
  return ks;
}

/** x の PAD 番目から n 点先までを u 倍の細かさにする。x は前後に PAD 点の余分を持つ（長さ n + 2 PAD + 1）。返すのは n × u + 1 点 */
export function upsample(x: Float32Array, n: number, u: number): Float32Array {
  if (u === 1) return x.slice(PAD, PAD + n + 1);
  const ks = kernel(u),
    o = new Float32Array(n * u + 1);
  for (let i = 0; i < o.length; i++) {
    const at = Math.floor(i / u) + 1,
      k = ks[i % u];
    let s = 0;
    for (let j = 0; j < 2 * PAD; j++) s += k[j] * (x[at + j] ?? 0);
    o[i] = s;
  }
  return o;
}
