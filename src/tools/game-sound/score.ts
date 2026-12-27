/**
 * 曲の記譜と、4 つの音の音符への変換。1 行は 16 分音符 1 つ分。
 * 旋律は「音名-行数」（r は休み）で、「(C4,E4,G4)-2」は 2 行を等分した音。小節は | で区切る。
 * 和音は「記号/低音:行数」（- は休み、! は構成音だけを決めて弾かない）
 */
import { type Note, type Patch, preset, type Tune } from './tune';

/** 伴奏の形。どれも 1 小節の行数だけ並べる。. は休み、- は伸ばす */
export interface Style {
  /**
   * パルス波 2。x は和音の根音（和音にするのは音色のアルペジオ）、0〜9 は和音の構成音を下から数えた番号。
   * 1 文字だけの = は旋律の下に和音の音を重ね、_ は旋律の 1 オクターブ下を鳴らす
   */
  p2: string;
  /** 三角波。1 は根音、5 は 5 度上、8 は 1 オクターブ上 */
  ba: string;
  /** ノイズ。k バスドラム・s スネア・h ハイハット・o 開いたハイハット・t タム */
  dr: string;
}
export interface Part {
  mel: string;
  chd: string;
  /** パルス波 2 の対旋律。あるときは伴奏の形の p2 を使わない */
  sub?: string;
}
export interface Song {
  k: string;
  name: string;
  by: string;
  /** 1 行の長さ [コマ] */
  fpr: number;
  /** 1 小節の行数 */
  bar: number;
  /** 1 拍の行数（既定 4） */
  beat?: number;
  /** 移調 [半音] */
  tr?: number;
  /** パルス波 2 の和音のいちばん低い音の下限 */
  lo: number;
  parts: Record<string, Part>;
  /** 部分の並び。: の位置が、曲の終わりから戻る先（ないときは曲の先頭） */
  form: string;
  /** 小節ごとの伴奏の形の名前。空白は読み飛ばす */
  plan: string;
  /** 伴奏の形。a を土台にして、ほかは違う所だけを書く */
  st: { a: Style } & Record<string, Partial<Style>>;
  /**
   * パルス波 2 で旋律を追いかける遅れ [行]（カノン）。
   * 曲の終わりの chase 行の旋律は、戻り先の直前の chase 行と同じにする
   */
  chase?: number;
  /** 4 つの音のプリセットと、パルス波 1 のエコーの音量 [%]・遅れ [行] */
  pat: readonly [string, string, string, string];
  ec: number;
  echo?: number;
  /** 曲どうしの聞こえの大きさをそろえる補正 [dB] */
  db: number;
}
const NM: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const CHD: Record<string, readonly number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m6: [0, 3, 7, 9],
  dim: [0, 3, 6, 9],
  aug: [0, 4, 8],
};
/** 太鼓: [周期の番号, 音量 %, 減衰 コマ] */
const DRUM = { k: [11, 65, 2.5], s: [5, 100, 4.5], t: [7, 85, 3.5], h: [2, 50, 1.6], o: [2, 55, 7] } as const;
const round = (v: number): number => Math.round(v * 1e4) / 1e4;
function pitch(s: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(s);
  if (!m) throw new Error(`音名 ${s}`);
  return NM[m[1]] + (m[2] ? 1 : 0) + 12 * (Number(m[3]) + 1);
}
/** 旋律を読む。t0 は始まりの行 */
function line(s: Song, text: string, t0: number): { t: number; ev: Note[] } {
  let t = t0;
  const ev: Note[] = [];
  text.split('|').forEach((b, i) => {
    const a = t;
    for (const x of b.trim().split(/\s+/)) {
      const [n, d] = x.split('-'),
        ns = n.startsWith('(') ? n.slice(1, -1).split(',') : [n],
        each = Number(d) / ns.length;
      ns.forEach((q, j) => {
        if (q !== 'r') ev.push({ t: round(t + j * each), d: round(each), n: pitch(q) + (s.tr ?? 0) });
      });
      t = round(t + Number(d));
    }
    if (Math.abs(t - a - s.bar) > 1e-3) throw new Error(`${s.k} の ${i + 1} 小節目が ${t - a} 行: ${b}`);
  });
  return { t: Math.round(t), ev };
}
/** 記号の並びから、始まりと長さを取り出す */
function* steps(p: string, from: number, to: number, bar: number): Generator<[number, number, string]> {
  for (let r = from; r < to; r++) {
    let x = p[r % bar];
    /* 伸ばしている間に和音が替わったら、新しい和音の音で鳴らし直す */
    if (r === from && x === '-')
      x =
        p
          .slice(0, r % bar)
          .replace(/-+$/, '')
          .at(-1) ?? x;
    if (!x || x === '-' || x === '.') continue;
    let d = 1;
    while (r + d < to && (r + d) % bar && p[(r + d) % bar] === '-') d++;
    yield [r, d, x];
  }
}
const up = (n: number, lo: number): number => lo + ((((n - lo) % 12) + 12) % 12);
/** 旋律の下に重ねる和音の音。旋律より 3 半音以上低い、いちばん近い音 */
function under(n: number, set: readonly number[]): number {
  let x = n - 3;
  while (!set.includes(((x % 12) + 12) % 12)) x--;
  return x;
}
export function compile(s: Song): Tune {
  const tr: Note[][] = [[], [], [], []],
    key = s.tr ?? 0,
    plan = s.plan.replace(/\s/g, ''),
    sub: boolean[] = [];
  let t = 0,
    loop = 0;
  const chord: { t: number; end: number; r: number; low: number | null; set: readonly number[]; play: boolean }[] = [];
  for (const k of s.form.split(/\s+/)) {
    if (k === ':') {
      if (loop) throw new Error(`${s.k} の戻り先が 2 つある`);
      loop = t;
      continue;
    }
    const p = s.parts[k];
    if (!p) throw new Error(`${s.k} の部分 ${k}`);
    const m = line(s, p.mel, t);
    tr[0].push(...m.ev);
    if (p.sub) {
      const q = line(s, p.sub, t);
      if (q.t !== m.t) throw new Error(`${s.k} の ${k} の対旋律`);
      tr[1].push(...q.ev);
      sub.fill(true, t, m.t);
      for (let r = t; r < m.t; r++) sub[r] = true;
    }
    for (const x of p.chd.trim().split(/\s+/)) {
      const [c, d] = x.split(':'),
        end = t + Number(d);
      if (c !== '-') {
        const g = /^([A-G]#?)(m6|m|7|dim|aug)?(?:\/([A-G]#?))?(!)?$/.exec(c);
        if (!g) throw new Error(`和音 ${c}`);
        const at = (z: string): number => NM[z[0]] + (z[1] ? 1 : 0) + key,
          r = at(g[1]);
        chord.push({
          t,
          end,
          r,
          low: g[3] ? at(g[3]) : null,
          set: CHD[g[2] ?? ''].map((q) => (((r + q) % 12) + 12) % 12),
          play: !g[4],
        });
      }
      t = end;
    }
    if (t !== m.t) throw new Error(`${s.k} の ${k} の和音が ${t}、旋律が ${m.t}`);
  }
  if (loop >= t) throw new Error(`${s.k} の戻り先が曲の終わりにある`);
  const rows = t,
    chd: Tune['chd'] = Array(rows).fill(null);
  if (plan.length !== rows / s.bar) throw new Error(`${s.k} の plan が ${plan.length} 小節、曲が ${rows / s.bar} 小節`);
  const style = (b: number): Style => {
    const x = s.st[plan[b]];
    if (!x) throw new Error(`${s.k} の伴奏 ${plan[b]}`);
    return { ...s.st.a, ...x };
  };
  for (const x of Object.values(s.st))
    for (const [k, p] of Object.entries(x))
      if (p.length !== s.bar && p !== '' && !(k === 'p2' && (p === '=' || p === '_')))
        throw new Error(`${s.k} の並び ${p}`);
  for (const c of chord) {
    chd.fill(c.set, c.t, c.end);
    if (!c.play) continue;
    let base = up(c.low ?? c.r, 40);
    if (base > 48) base -= 12;
    for (let a = c.t; a < c.end; ) {
      const b = Math.floor(a / s.bar),
        z = Math.min(c.end, (b + 1) * s.bar),
        y = style(b);
      if (!s.chase && !sub[a] && y.p2.length > 1)
        for (const [q, d, x] of steps(y.p2, a, z, s.bar)) {
          const root = up(c.r, s.lo),
            tones = c.set.map((v) => root + ((((v - root) % 12) + 12) % 12)).sort((i, j) => i - j),
            i = x === 'x' ? 0 : Number(x);
          tr[1].push({ t: q, d, n: tones[i % tones.length] + 12 * Math.floor(i / tones.length) });
        }
      for (const [q, d, x] of steps(y.ba, a, z, s.bar))
        tr[2].push({ t: q, d, n: base + (x === '5' && c.low === null ? 7 : x === '8' ? 12 : 0) });
      a = z;
    }
  }
  if (s.chase) {
    /* 追いかける声部は、継ぎ目の後で終わりの旋律を鳴らす。戻り先の直前と違うと、声部がつながらない */
    const last = (end: number): string =>
      tr[0].flatMap((x) => (x.t >= end - (s.chase ?? 0) && x.t < end ? [`${end - x.t}:${x.n}`] : [])).join();
    if (last(loop) !== last(rows)) throw new Error(`${s.k} の終わりの旋律が、戻り先の直前と違う`);
  }
  /* 旋律に付ける 2 つ目の声部 */
  for (const x of tr[0]) {
    const r = Math.floor(x.t),
      p2 = style(Math.floor(r / s.bar)).p2,
      set = chd[r];
    if (s.chase) {
      if (x.t + s.chase < rows) tr[1].push({ ...x, t: x.t + s.chase });
    } else if (sub[r]) continue;
    else if (p2 === '_') tr[1].push({ ...x, n: x.n - 12 });
    else if (p2 === '=' && set) tr[1].push({ ...x, n: under(x.n, set) });
  }
  for (let r = 0; r < rows; r++) {
    const q = r % s.bar,
      x = style(Math.floor(r / s.bar)).dr[q];
    if (!x || x === '.') continue;
    const [n, v, z] = DRUM[x as keyof typeof DRUM];
    tr[3].push({ t: r, d: 1, n, v, q: z });
    if (x === 'k' || x === 's' || x === 't')
      tr[2].push({ t: r, d: Math.min(2, rows - r), n: x === 'k' ? 48 : x === 's' ? 57 : 60 - (q % 8), hit: true });
  }
  tr[1].sort((a, z) => a.t - z.t);
  /* 太鼓は同じ行の低音より後に書く */
  tr[2].sort((a, z) => a.t - z.t || Number(!!a.hit) - Number(!!z.hit));
  const pat = s.pat.map((k, c) => preset(c, k)) as Patch[];
  pat[0].ec = s.ec;
  return {
    k: s.k,
    name: s.name,
    fpr: s.fpr,
    bar: s.bar,
    rows,
    loop,
    beat: s.beat ?? 4,
    echo: s.echo ?? 3,
    db: s.db,
    tr,
    chd,
    pat,
  };
}
