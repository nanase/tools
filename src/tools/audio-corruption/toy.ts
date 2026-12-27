/**
 * 「しくみ」の図の簡略モデル: 3 形式の読み方を、値を 24 個に減らして動かす。読み方の規則は実際と同じで、数の細かさだけを粗くした。
 * PCM: 上と下の 2 マスで 1 つの値。ADPCM: ブロックの先頭に値そのもの、続きは前の値との差。
 * MP3: フレームの先頭に目印、続きは波の強さ。隣のフレームと半分ずつ重ねて足す（MDCT）
 */
export const LEN = 24;
/** 値の範囲 0〜63 */
export const TOP = 63;
export const TRUE = Array.from({ length: LEN }, (_, i) =>
  Math.round(31 + 17 * Math.sin(i * 0.42 + 0.3) + 7 * Math.sin(i * 1.05 + 1)),
);
export type Kind = 'pcm' | 'adpcm' | 'mp3';
export interface Cell {
  v: number;
  /** 区切りの先頭（ブロックの値、フレームの目印） */
  head: boolean;
  /** 壊した */
  hit?: boolean;
  /** 壊す前の並びでの番号 */
  id: number;
}
export type Toy = 'val' | 'del' | 'none';
/* ---------- MDCT（1 フレーム 6 個） ---------- */
export const M = 6;
const win = (n: number) => Math.sin((Math.PI / (2 * M)) * (n + 0.5));
const cs = (n: number, k: number) => Math.cos((Math.PI / M) * (n + 0.5 + M / 2) * (k + 0.5));
const at = (i: number) => (i < 0 ? TRUE[0] : i >= LEN ? TRUE[LEN - 1] : TRUE[i]) - 31;
export const MARK = 99;
/** フレームは 5 つ。k 番目は値 6(k−1) から 12 個を担当する */
export const FR = LEN / M + 1;
export function cells(k: Kind): Cell[] {
  const out: Cell[] = [];
  const add = (v: number, head = false) => out.push({ v, head, id: out.length });
  if (k === 'pcm')
    for (const v of TRUE) {
      add(v >> 3);
      add(v & 7);
    }
  else if (k === 'adpcm') {
    let p = 0;
    TRUE.forEach((v, i) => {
      if (i % 8 === 0) {
        add(v, true);
        p = v;
      } else {
        const d = Math.max(-9, Math.min(9, v - p));
        add(d);
        p += d;
      }
    });
  } else
    for (let f = 0; f < FR; f++) {
      add(MARK, true);
      for (let c = 0; c < M; c++) {
        let s = 0;
        for (let n = 0; n < 2 * M; n++) s += win(n) * at((f - 1) * M + n) * cs(n, c);
        add(Math.round(s * 2) / 2);
      }
    }
  return out;
}
export interface Read {
  y: (number | null)[];
  /** 値ごとの、読み終えたときのマスの番号（読む順の時刻） */
  when: number[];
  /** 値ごとに使ったマスの始まりと終わり */
  used: [number, number][];
}
export function read(k: Kind, c: readonly Cell[]): Read {
  const y: (number | null)[] = Array(LEN).fill(null),
    when: number[] = Array(LEN).fill(0),
    used: [number, number][] = Array.from({ length: LEN }, () => [0, 0]),
    clip = (v: number) => Math.max(0, Math.min(TOP, v));
  if (k === 'pcm')
    for (let i = 0; i < LEN; i++) {
      const a = c[i * 2],
        b = c[i * 2 + 1];
      when[i] = i * 2 + 2;
      used[i] = [i * 2, i * 2 + 2];
      if (a && b) y[i] = clip((a.v & 7) * 8 + (b.v & 7));
    }
  else if (k === 'adpcm') {
    let p = 0;
    for (let i = 0; i < LEN; i++) {
      const q = c[i];
      when[i] = i + 1;
      used[i] = [i, i + 1];
      if (!q) continue;
      p = clip(i % 8 === 0 ? q.v : p + q.v);
      y[i] = p;
    }
  } else {
    const sum = new Float64Array(LEN + 4 * M),
      got = new Uint8Array(LEN + 4 * M);
    let i = 0,
      f = 0;
    while (i < c.length) {
      const next = c[i + M + 1];
      /* 目印があり、次の目印も予定の所にあるときだけ読む。そうでなければ次の目印を探す */
      if (c[i].v === MARK && (next === undefined ? i + M < c.length : next.v === MARK)) {
        for (let n = 0; n < 2 * M; n++) {
          let s = 0;
          for (let q = 0; q < M; q++) s += c[i + 1 + q].v * cs(n, q);
          sum[f * M + n] += (s * win(n)) / (M / 2);
          got[f * M + n]++;
          const t = (f - 1) * M + n;
          if (t >= 0 && t < LEN && n < M) {
            when[t] = i + M + 1;
            used[t] = [i, i + M + 1];
          }
        }
        f++;
        i += M + 1;
      } else {
        i++;
        while (i < c.length && c[i].v !== MARK) i++;
        f++;
      }
    }
    for (let t = 0; t < LEN; t++) {
      if (!when[t]) when[t] = (Math.floor(t / M) + 2) * (M + 1);
      y[t] = clip(sum[t + M] + 31);
    }
  }
  return { y, when, used };
}
/** 壊す。i はマスの番号 */
export function harm(c: Cell[], op: Toy, i: number, k: Kind): Cell[] {
  if (op === 'none') return c;
  const n = c.map((q) => ({ ...q }));
  if (op === 'del') {
    n.splice(i, 1);
    if (n[i]) n[i].hit = true;
    return n;
  }
  const q = n[i];
  q.hit = true;
  if (q.v === MARK) q.v = 0;
  else if (k === 'pcm') q.v = i & 1 ? 7 - q.v : (q.v + 4) & 7;
  else if (k === 'adpcm') q.v = q.head ? (q.v > 31 ? q.v - 22 : q.v + 22) : q.v > 0 ? q.v - 14 : q.v + 14;
  else q.v += q.v > 0 ? -34 : 34;
  return n;
}
