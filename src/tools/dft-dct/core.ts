/**
 * 計算の本体。写真全体を 2 次元の DFT と DCT にかけ、選んだ波だけを絵に戻す。
 * Worker（worker.ts）の中でも、Worker を使えないときの画面側（engine.ts）でも動く。
 * 写真を受け取ると、変換結果と層の見本を 1 つずつ返す。その合間に、届いた絵の注文を先に片づける
 */
import { clamp } from '@lib/num/clamp';
import { backward, forward, type Kind } from './fast';
import { type Ask, type Dabs, EDGE, LAYERS, type Reply, type Side, TILE, type Want } from './msg';
import { boundary, cosines, isJoined, share } from './seam';

const KINDS: readonly Kind[] = ['dft', 'dct'];
const zeros = (n: number): number[] => Array<number>(n).fill(0);

/** 1 つの変換の状態 */
interface State {
  kind: Kind;
  /** 波ごとの順番。ゆるやかな波から数えて、その波までに使う実数の個数 */
  rank: Uint32Array;
  /** 係数。0・1 が赤と緑、2・3 が青と 0 をそれぞれ実部と虚部に入れて変換したもの */
  co: Float32Array[];
  /** 変換結果の明るさ（対数） */
  mag: Uint8Array;
  /** 波のうち端の段差から出た割合（DFT だけ） */
  seam: Float32Array;
  joined: boolean;
  /** 層ごとの絵（赤・緑・青）。作ったものから順に取っておく */
  bands: (Int16Array[] | null)[];
  /** 層ごとの強さ（1 画素・1 色あたりの 2 乗の平均） */
  energy: number[];
  /** なぞった範囲のフラグ */
  pen: Uint8Array;
  /** 重みが 1 の層だけを足した絵。key は層の番号のビット */
  base: { key: number; p: Float32Array[] } | null;
}

let N = 0,
  M = 0,
  song = 0,
  src: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(0),
  /** 層の境目までの実数の個数 */
  cut: number[] = [],
  /** within[2r] は、繰り返しの回数が r までの実数の個数 */
  within = new Uint32Array(0),
  states: State[] = [];

let post: (m: Reply, move: ArrayBuffer[]) => void = () => {};
/** 答えの送り先を決める */
export function connect(to: typeof post): void {
  post = to;
}

/** 1 つ計算するごとに、届いた頼みを受け取る。裏のタブの setTimeout は 1 秒ほど待たされるので使わない */
const gap = new MessageChannel();
const breathe = (): Promise<void> =>
  new Promise((ok) => {
    gap.port1.onmessage = () => ok();
    gap.port2.postMessage(0);
  });

/* ---------- 波の順番と層 ---------- */
/** DFT で組になる、向きが逆の波の番号 */
const twin = (i: number): number => ((N - Math.floor(i / N)) % N) * N + ((N - (i % N)) % N);
/** 波の細かさ（写真の幅の中の繰り返しの回数）の 2 乗の 4 倍。DCT の番号は細かさの 2 倍なので、4 倍すると整数でそろう */
function fine(k: Kind, i: number): number {
  const u = i % N,
    v = Math.floor(i / N);
  return k === 'dct' ? u * u + v * v : 4 * (Math.min(u, N - u) ** 2 + Math.min(v, N - v) ** 2);
}
/** 波をゆるやかな順に並べ、その波までに使う実数の個数を数える。DFT の組の波は、2 つを一緒に数える */
function ranks(k: Kind): Uint32Array {
  const next = new Uint32Array(2 * N * N + 2),
    r = new Uint32Array(M);
  for (let i = 0; i < M; i++) next[fine(k, i) + 1]++;
  for (let i = 1; i < next.length; i++) next[i] += next[i - 1];
  for (let i = 0; i < M; i++) {
    const j = k === 'dct' ? i : twin(i);
    if (j < i) continue;
    const f = fine(k, i);
    next[f] += i === j ? 1 : 2;
    r[i] = next[f];
    r[j] = next[f];
  }
  return r;
}
/** 輪の内側に入る実数の個数。DFT と DCT で同じにするため、どちらも DCT の数え方で決める */
const upto = (r: number): number => within[clamp(Math.round(2 * r), 0, within.length - 1)];
function layerOf(rank: number): number {
  let l = 0;
  while (rank > cut[l + 1]) l++;
  return l;
}
function size(n: number): void {
  if (N === n) return;
  N = n;
  M = n * n;
  within = new Uint32Array(Math.ceil(Math.SQRT2 * N) + 2);
  for (let i = 0; i < M; i++) within[Math.ceil(Math.sqrt(fine('dct', i)))]++;
  for (let i = 1; i < within.length; i++) within[i] += within[i - 1];
  cut = [0, ...EDGE.map(upto), M];
  states = KINDS.map((kind) => ({
    kind,
    rank: ranks(kind),
    co: [],
    mag: new Uint8Array(M),
    seam: new Float32Array(M),
    joined: false,
    bands: [],
    energy: [],
    pen: new Uint8Array(M),
    base: null,
  }));
}

/* ---------- 変換と、変換結果の明るさ ---------- */
function analyse(s: State): void {
  s.co = [0, 1, 2, 3].map((c) => {
    const a = new Float32Array(M);
    if (c < 3) for (let i = 0; i < M; i++) a[i] = src[4 * i + c];
    return a;
  });
  s.bands = Array<null>(LAYERS).fill(null);
  s.base = null;
  s.seam.fill(0);
  forward(s.kind, N, s.co[0], s.co[1]);
  forward(s.kind, N, s.co[2], s.co[3]);
  s.energy = zeros(LAYERS);
  for (let i = 1; i < M; i++) s.energy[layerOf(s.rank[i])] += power(s, i) / (3 * M);
  brightness(s);
  swell(s);
}
const power = ({ co }: State, i: number): number => co[0][i] ** 2 + co[1][i] ** 2 + co[2][i] ** 2 + co[3][i] ** 2;

/** 写真の明るさを変換し、波の強さを対数で 0〜255 にする。DFT では、空いた虚部に端の段差の絵を入れて一緒に変換する */
function brightness(s: State): void {
  const a = new Float32Array(M),
    v = new Float32Array(M);
  for (let i = 0; i < M; i++) a[i] = 0.299 * src[4 * i] + 0.587 * src[4 * i + 1] + 0.114 * src[4 * i + 2];
  s.joined = isJoined(N, a);
  const log = (x: number): number => Math.min(255, (255 * Math.log10(1 + x)) / 4);
  if (s.kind === 'dct') {
    forward(s.kind, N, a, v);
    for (let i = 0; i < M; i++) s.mag[i] = log(Math.abs(a[i]));
    return;
  }
  boundary(N, a, v);
  forward(s.kind, N, a, v);
  const c = cosines(N);
  for (let i = 0; i < M; i++) {
    /* 実部と虚部に入れた 2 枚の絵の変換を、1 枚ずつに分ける */
    const j = twin(i),
      xr = (a[i] + a[j]) / 2,
      xi = (v[i] - v[j]) / 2;
    s.mag[i] = log(Math.hypot(xr, xi));
    if (i) s.seam[i] = share(xr, xi, (v[i] + v[j]) / 2, (a[j] - a[i]) / 2, c[i % N] + c[Math.floor(i / N)] - 4);
  }
}
/**
 * まわりより飛び抜けて強い波は 1 画素の点で見えないので、小さな丸に広げる。
 * まわりの筋まで広げると十字に見えるので、丸の中でいちばん強い点だけにする
 */
function swell(s: State): void {
  const m = s.mag,
    old = m.slice(),
    k = N / 512,
    R = Math.round(2.3 * k),
    far = R + 3,
    at = (x: number, y: number): number => ((y + N) % N) * N + ((x + N) % N),
    ring = (x: number, y: number, dx: number, dy: number): number =>
      old[at(x + dx, y + dy)] + old[at(x - dx, y - dy)] + old[at(x - dy, y + dx)] + old[at(x + dy, y - dx)];
  const top = (x: number, y: number): boolean => {
    const v = old[at(x, y)];
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (old[at(x + a, y + b)] > v) return false;
    return true;
  };
  for (let i = 0; i < M; i++) {
    const v = old[i];
    if (v < 130) continue;
    const x = i % N,
      y = Math.floor(i / N);
    if (ring(x, y, far, 0) > v * 0.4 || ring(x, y, far, far) > v * 0.4 || !top(x, y)) continue;
    for (let b = -R; b <= R; b++)
      for (let a = -R; a <= R; a++) {
        if (a * a + b * b > R * R + 1) continue;
        /* DCT の絵は端で反対側へつながらない */
        if (s.kind === 'dct' && (x + a < 0 || y + b < 0 || x + a >= N || y + b >= N)) continue;
        const j = at(x + a, y + b);
        m[j] = Math.max(m[j], v);
      }
  }
}

/** 明るさ 0〜255 に付ける色。DFT は黄、DCT は青緑で、強いほど白に寄せる */
const COLORS = [
  [255, 196, 64],
  [84, 236, 226],
].map((rgb) =>
  Uint8Array.from({ length: 256 * 3 }, (_, i) => {
    const t = Math.floor(i / 3) / 255,
      c = rgb[i % 3];
    return t < 0.55 ? (c * t) / 0.55 : c + ((255 - c) * (t - 0.55)) / 0.45;
  }),
);
function chart(k: Side): void {
  const s = states[k],
    dim = new Uint8ClampedArray(4 * M),
    lit = new Uint8ClampedArray(4 * M),
    red = k ? null : new Uint8ClampedArray(4 * M),
    col = COLORS[k],
    h = N / 2;
  for (let d = 0, p = 0; d < M; d++, p += 4) {
    /* DFT は、いちばんゆるやかな波が真ん中に来るように半分ずらす */
    const i = k ? d : ((Math.floor(d / N) + h) % N) * N + (((d % N) + h) % N),
      m = s.mag[i],
      r = col[3 * m],
      g = col[3 * m + 1],
      b = col[3 * m + 2];
    dim[p] = dim[p + 1] = dim[p + 2] = m * 0.3;
    lit[p] = r;
    lit[p + 1] = g;
    lit[p + 2] = b;
    dim[p + 3] = lit[p + 3] = 255;
    if (red) {
      const u = Math.min(1, 1.5 * s.seam[i]),
        z = Math.min(255, m * 1.7);
      red[p] = r + u * (z - r);
      red[p + 1] = g + u * (z * 0.22 - g);
      red[p + 2] = b + u * (z * 0.28 - b);
      red[p + 3] = 255;
    }
  }
  const move = [dim.buffer, lit.buffer];
  if (red) move.push(red.buffer);
  post({ t: 'chart', no: song, kind: k, n: N, dim, lit, red, joined: s.joined }, move);
}

/* ---------- 選んだ波を絵に戻す ---------- */
/** pick が true を返す波だけを足した、赤・緑・青の絵 */
function restore(s: State, pick: (i: number) => boolean): Float32Array[] {
  const out = s.co.map(() => new Float32Array(M)),
    on = new Uint8Array(N);
  for (let i = 0; i < M; i++) {
    if (!pick(i)) continue;
    for (let c = 0; c < 4; c++) out[c][i] = s.co[c][i];
    on[Math.floor(i / N)] = 1;
  }
  backward(s.kind, N, out[0], out[1], on);
  backward(s.kind, N, out[2], out[3], on);
  return out.slice(0, 3);
}
/** 層の絵を 16 ビットの整数で持つときの倍率 */
const Q = 48;
function band(s: State, l: number): Int16Array[] {
  const have = s.bands[l];
  if (have) return have;
  const { rank } = s,
    [from, to] = [cut[l], cut[l + 1]];
  const made = restore(s, (i) => rank[i] > from && rank[i] <= to).map((f) => {
    const o = new Int16Array(M);
    for (let i = 0; i < M; i++) o[i] = Math.round(f[i] * Q);
    return o;
  });
  s.bands[l] = made;
  return made;
}
/** 平均の明るさを含まない絵は暗いので、明暗を 2 の累乗の倍率で強める */
const boost = (p: number, max = 16): number => clamp(2 ** Math.round(Math.log2(34 / Math.sqrt(p + 1e-9))), 1, max);

/** 層の見本。そのまま縮めると細かい波が消えるので、マスごとに灰色からいちばん離れた画素を残す */
function tile(k: Side, l: number): void {
  const s = states[k],
    p = band(s, l),
    o = new Uint8ClampedArray(4 * TILE * TILE),
    gain = (l ? boost(s.energy[l]) * (l > 2 ? 2 : 1) : 1) / Q,
    st = N / TILE;
  const far = (x0: number, y0: number): number => {
    let best = y0 * N + x0,
      top = -1;
    if (!l) return best;
    for (let y = y0; y < y0 + st - 0.5; y++)
      for (let x = x0; x < x0 + st - 0.5; x++) {
        const i = y * N + x,
          v = Math.abs(p[0][i] + p[1][i] + p[2][i]);
        if (v > top) {
          top = v;
          best = i;
        }
      }
    return best;
  };
  for (let j = 0; j < TILE * TILE; j++) {
    const i = far(Math.floor((j % TILE) * st), Math.floor(Math.floor(j / TILE) * st));
    for (let c = 0; c < 3; c++) o[4 * j + c] = (l ? 128 : 0) + gain * p[c][i];
    o[4 * j + 3] = 255;
  }
  post({ t: 'tile', no: song, kind: k, l, px: o }, [o.buffer]);
}

/** なぞった丸を、DFT と DCT の両方のフラグに書き込む。もう一方の画像に切り替えても、同じ細かさと傾きの波が残る */
function dabs(m: Dabs): void {
  for (const s of states) {
    const dct = s.kind === 'dct',
      f = dct ? 2 : 1,
      R = m.r * f;
    const dab = (fx: number, fy: number): void => {
      const cx = fx * f,
        cy = fy * f;
      for (let v = Math.ceil(cy - R); v <= cy + R; v++)
        for (let u = Math.ceil(cx - R); u <= cx + R; u++) {
          if ((u - cx) ** 2 + (v - cy) ** 2 > R * R || !(u || v)) continue;
          if (dct) {
            if (u >= 0 && v >= 0 && u < N && v < N) s.pen[v * N + u] = 1;
          } else if (Math.abs(u) <= N / 2 && Math.abs(v) <= N / 2) {
            const i = ((v + N) % N) * N + ((u + N) % N);
            s.pen[i] = 1;
            s.pen[twin(i)] = 1;
          }
        }
    };
    for (const [x, y] of m.at) {
      if (dct) dab(Math.abs(x), Math.abs(y));
      else {
        dab(x, y);
        /* DCT の 1 つの波は左右どちらの傾きも含むので、DFT では両方を残す */
        if (m.kind) dab(x, -y);
      }
    }
  }
}

/** なぞっている間の粗い画像。輪の内側だけなら、縦横が半分のマスでも画素の真ん中の値を正しく求められる */
function draft(s: State, r: number): Float32Array[] | null {
  const n = N / 2,
    lim = upto(r),
    dft = s.kind === 'dft';
  if (r > n / 2 - 2) return null;
  const o = s.co.map(() => new Float32Array(n * n)),
    on = new Uint8Array(n),
    top = dft ? Math.ceil(r) + 1 : Math.min(n - 1, 2 * Math.ceil(r) + 2),
    from = dft ? -top : 0;
  for (let v = from; v <= top; v++)
    for (let u = from; u <= top; u++) {
      const i = ((v + N) % N) * N + ((u + N) % N);
      if (s.rank[i] > lim) continue;
      const y = (v + n) % n,
        j = y * n + ((u + n) % n),
        /* 半分のマスの真ん中は元の画素の境目に来るので、DFT は半画素分ずらす */
        a = dft ? (Math.PI * (u + v)) / N : 0,
        c = 0.5 * Math.cos(a),
        d = 0.5 * Math.sin(a);
      for (const k of [0, 2]) {
        o[k][j] = s.co[k][i] * c - s.co[k + 1][i] * d;
        o[k + 1][j] = s.co[k][i] * d + s.co[k + 1][i] * c;
      }
      on[y] = 1;
    }
  backward(s.kind, n, o[0], o[1], on);
  backward(s.kind, n, o[2], o[3], on);
  return o.slice(0, 3);
}

/** 層を重みどおりに足した絵 */
function stack(s: State, w: readonly number[]): Float32Array[] {
  const key = w.reduce((k, v, l) => (v === 1 ? k | (1 << l) : k), 0);
  const add = (to: Float32Array[], l: number, g: number): void => {
    const b = band(s, l);
    for (let c = 0; c < 3; c++) {
      const x = to[c],
        y = b[c];
      for (let i = 0; i < M; i++) x[i] += (g * y[i]) / Q;
    }
  };
  if (s.base?.key !== key) {
    const p = [0, 1, 2].map(() => new Float32Array(M));
    for (let l = 0; l < LAYERS; l++) if (w[l] === 1) add(p, l, 1);
    s.base = { key, p };
  }
  if (w.every((v) => v === 0 || v === 1)) return s.base.p;
  const p = s.base.p.map((x) => x.slice());
  for (let l = 0; l < LAYERS; l++) if (w[l] > 0 && w[l] < 1) add(p, l, w[l]);
  return p;
}

const smooth = (x: number): number => {
  const v = clamp(x, 0, 1);
  return v * v * (3 - 2 * v);
};
function make(m: Want): void {
  const s = states[m.kind],
    /** 平均の明るさをどれだけ含むか */
    base = m.mode === 'layers' ? m.w[0] : m.mode === 'in' ? 1 : 0;
  let p: Float32Array[] | null = null,
    n = N,
    sum = 0;
  if (m.mode === 'layers') {
    p = stack(s, m.w);
    for (let l = 0; l < LAYERS; l++) sum += m.w[l] ** 2 * s.energy[l];
  } else {
    const lim = upto(m.ring),
      { rank, pen } = s,
      use =
        m.mode === 'in'
          ? (i: number) => rank[i] <= lim
          : m.mode === 'out'
            ? (i: number) => rank[i] > lim
            : (i: number) => pen[i] === 1;
    if (m.mode === 'in' && m.draft) {
      p = draft(s, m.ring);
      if (p) n = N / 2;
    }
    p ??= restore(s, use);
    if (!base) for (let i = 1; i < M; i++) if (use(i)) sum += power(s, i) / (3 * M);
  }
  /* 平均の明るさを含まない絵は、灰色を中心にして強める。いちばんゆるやかな層を付け外しする途中は、平均の明るさに倍率を掛けず、倍率も少しずつ変える */
  const top = sum < 1e-6 ? 1 : boost(sum, m.mode === 'pen' ? 256 : 16),
    gain = top ** (1 - base),
    mid = [s.co[0][0], s.co[1][0], s.co[2][0]].map((v) => (base * v) / N),
    o = new Uint8ClampedArray(4 * n * n);
  for (let i = 0; i < n * n; i++) {
    for (let c = 0; c < 3; c++)
      o[4 * i + c] = gain === 1 ? 128 * (1 - base) + p[c][i] : 128 * (1 - base) + mid[c] + gain * (p[c][i] - mid[c]);
    o[4 * i + 3] = 255;
  }
  let e = 0;
  const whole = n === N;
  if (whole) for (let i = 0; i < M; i++) for (let c = 0; c < 3; c++) e += (o[4 * i + c] - src[4 * i + c]) ** 2;
  /** 端の 2 つの画素の差。境目の赤い線の濃さにする */
  const jump = (a: number, b: number): number =>
    smooth(
      (Math.abs(o[4 * a] - o[4 * b]) +
        Math.abs(o[4 * a + 1] - o[4 * b + 1]) +
        Math.abs(o[4 * a + 2] - o[4 * b + 2]) -
        24) /
        150,
    );
  const gapX = Float32Array.from({ length: n }, (_, i) => jump(i, (n - 1) * n + i)),
    gapY = Float32Array.from({ length: n }, (_, i) => jump(i * n, i * n + n - 1));
  post(
    {
      t: 'made',
      no: song,
      kind: m.kind,
      n,
      px: o,
      gain: base ? 1 : gain,
      miss: base === 1 && whole ? (Math.sqrt(e / (3 * M)) / 255) * 100 : null,
      same: whole && e === 0,
      gapX,
      gapY,
    },
    [o.buffer, gapX.buffer, gapY.buffer],
  );
}

/* ---------- 頼みを順に片づける ---------- */
/** 絵の注文は、いちばん新しい 1 つだけを持つ */
let want: Want | null = null,
  todo: (() => void)[] = [],
  /** 先に用意する変換。画面に出しているほう */
  first: Side = 0,
  busy = false;
/** 変換結果 1 枚と層の見本で、1 つの変換の用意が整う */
const SET = 1 + LAYERS;

export function take(m: Ask): void {
  if (m.t === 'load') {
    song = m.no;
    src = m.rgba;
    want = null;
    todo = [() => size(m.n)];
    first = m.first;
    for (const k of first ? ([1, 0] as const) : ([0, 1] as const)) {
      todo.push(() => {
        analyse(states[k]);
        chart(k);
      });
      for (let l = 0; l < LAYERS; l++) todo.push(() => tile(k, l));
    }
    /* なぞった範囲は写真のすぐ後に届くので、前の写真のフラグはここで消す */
    for (const s of states) s.pen.fill(0);
  } else if (m.t === 'wipe') for (const s of states) s.pen.fill(0);
  else if (m.t === 'dabs') dabs(m);
  else want = m;
  if (!busy) void run();
}
async function run(): Promise<void> {
  busy = true;
  try {
    while (want || todo.length) {
      const ready = want && want.no === song && todo.length < SET * (want.kind === first ? 2 : 1);
      if (want && ready) {
        const m = want;
        want = null;
        make(m);
      } else if (todo.length) todo.shift()?.();
      else want = null;
      await breathe();
    }
  } catch (e) {
    want = null;
    todo = [];
    post({ t: 'fail', text: String(e) }, []);
  }
  busy = false;
}
