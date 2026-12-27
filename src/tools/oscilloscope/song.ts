/**
 * サンプル曲（オシロスコープミュージック）。図形をなぞる速さがそのまま音の高さになる。L が横、R が縦
 */
type P2 = [number, number];
type P3 = [number, number, number];
const TAU = Math.PI * 2;
const rot = ([x, y, z]: P3, a: number, b: number): P3 => {
  const x1 = x * Math.cos(a) + z * Math.sin(a),
    z1 = -x * Math.sin(a) + z * Math.cos(a);
  return [x1, y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)];
};
const persp = ([x, y, z]: P3): P2 => [(x * 2.6) / (2.6 + z), (y * 2.6) / (2.6 + z)];
/** 点の並びを、長さに比例した時間でなぞる関数 */
function tracer(v: P2[]): (u: number) => P2 {
  const s = [0];
  for (let i = 1; i < v.length; i++)
    s.push(s[i - 1] + Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]) + 0.004);
  const end = s[s.length - 1];
  let i = 0;
  return (u) => {
    const t = u * end;
    if (t < s[i]) i = 0;
    while (i < v.length - 2 && s[i + 1] < t) i++;
    const k = (t - s[i]) / (s[i + 1] - s[i]);
    return [v[i][0] + (v[i + 1][0] - v[i][0]) * k, v[i][1] + (v[i + 1][1] - v[i][1]) * k];
  };
}
const C: P3[] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];
const EDGE = [0, 1, 2, 3, 0, 4, 5, 1, 5, 6, 2, 6, 7, 3, 7, 4, 0];
const NOTE: P2[] = [];
for (let i = 0; i <= 24; i++)
  NOTE.push([-0.38 + 0.2 * Math.cos(-(i / 24) * TAU), -0.5 + 0.14 * Math.sin(-(i / 24) * TAU)]);
NOTE.push([-0.18, 0.6], [0.48, 0.74], [0.48, -0.36]);
for (let i = 0; i <= 24; i++)
  NOTE.push([0.28 + 0.2 * Math.cos(-(i / 24) * TAU), -0.36 + 0.14 * Math.sin(-(i / 24) * TAU)]);
NOTE.push([0.48, 0.52], [-0.18, 0.38], [-0.18, -0.5]);

/** t は場面の中の時刻 [s]、u は 1 周の中の位置 */
const SCENES: { f: number[]; at: (u: number, t: number) => P2; pts?: (t: number) => P2[] }[] = [
  {
    f: [110, 110, 165, 110, 131, 110, 196, 165],
    at: () => [0, 0],
    pts: (t) =>
      EDGE.map((i) => persp(rot(C[i], t * 0.9, 0.5 + 0.35 * Math.sin(t * 0.8)))).map(([x, y]) => [x * 0.41, y * 0.41]),
  },
  {
    f: [87, 87, 131, 87, 110, 87, 175, 131],
    at: (u, t) => {
      const n = 3 + (Math.floor(t * 2) % 6),
        r = 0.42 + 0.26 * Math.cos(n * TAU * u + t * 3);
      return [r * Math.cos(TAU * u), r * Math.sin(TAU * u)];
    },
  },
  {
    f: [98, 98, 147, 98, 123, 98, 196, 147],
    at: () => [0, 0],
    pts: (t) =>
      NOTE.map(([x, y]) => {
        const a = 0.22 * Math.sin(t * 4);
        return [(x * Math.cos(a) - y * Math.sin(a)) * 0.8, (x * Math.sin(a) + y * Math.cos(a)) * 0.8];
      }),
  },
  {
    f: [55, 55, 82, 55, 65, 55, 98, 82],
    at: (u, t) => {
      const a = TAU * u,
        q = 0.62 + 0.27 * Math.cos(5 * a);
      return persp(
        rot(
          [q * Math.cos(2 * a), q * Math.sin(2 * a), 0.35 * Math.sin(5 * a)],
          0.8 * Math.sin(t * 1.3),
          0.7 * Math.cos(t * 1.3),
        ),
      ).map((v) => v * 0.68) as P2;
    },
  },
];
export const SONG_NAME = 'サンプル曲';
/** サンプル曲を作る（4 つの図形を 4 秒ずつ） */
export function song(fs = 96000): AudioBuffer {
  const len = 4,
    beat = 0.5,
    n = SCENES.length * len * fs,
    b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: fs }),
    L = b.getChannelData(0),
    R = b.getChannelData(1),
    blk = 480;
  let ph = 0;
  for (let i = 0; i < n; i += blk) {
    const t = i / fs,
      s = SCENES[Math.floor(t / len)],
      ts = t % len,
      bt = (ts % beat) / beat,
      f = s.f[Math.floor(ts / beat)],
      amp = 0.86 + 0.14 * Math.exp(-bt * 7),
      p0 = s.pts?.(ts),
      go = p0 && tracer(p0);
    for (let j = 0; j < blk; j++) {
      ph = (ph + f / fs) % 1;
      const [x, y] = go ? go(ph) : s.at(ph, ts + j / fs);
      L[i + j] = x * amp;
      R[i + j] = y * amp;
    }
  }
  /* 場面ごとに、最も大きい所を −3.1 dBFS にそろえる */
  for (let k = 0; k < SCENES.length; k++) {
    const i0 = k * len * fs,
      i1 = i0 + len * fs;
    let pk = 0;
    for (const c of [L, R]) for (let i = i0; i < i1; i++) pk = Math.max(pk, Math.abs(c[i]));
    for (const c of [L, R]) for (let i = i0; i < i1; i++) c[i] *= 0.7 / pk;
  }
  return b;
}
