/**
 * scripts/piano-scores.ts と scripts/organ-scores.ts で共通に使う、MIDI（SMF）から曲のデータ（.ts）を作る処理。
 *
 * 音の高さ・時刻・長さと、どのトラック（譜表・鍵盤）の音かを使う。テンポは、MIDI に変化があれば、最初の値に対する比として
 * 入れる。ベロシティは、強弱を付けられる楽器（Kind.dynamics）で、MIDI に 2 つ以上の値があれば入れる（MIDI を編集して
 * テンポや強弱を付ければ、作り直すだけで演奏に出る）。コントロールチェンジは使わない。時刻と長さは 4 分音符の 1/DIV に寄せ、
 * 反復を展開し、音符を 64 文字の符号で固定長に詰めて書く
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { biomeFormat } from './lib/emit';

/** 1 拍（4 分音符）の分割 */
export const DIV = 480;

/** SMF の音。時刻は元の tick */
export interface RawNote {
  /** トラックの番号（0 から） */
  tr: number;
  n: number;
  t0: number;
  t1: number;
  /** ノートオンのベロシティ（曲ごとの手直しで足した音にはない） */
  v?: number;
}

export interface Midi {
  /** 4 分音符の tick 数 */
  ppq: number;
  notes: RawNote[];
  /** テンポの変化。時刻は tick、us は 4 分音符の長さ（マイクロ秒） */
  tempo: { t: number; us: number }[];
  /** 拍子の変化。時刻は tick */
  meter: { t: number; num: number; den: number }[];
  /** トラックの名前 */
  names: string[];
  /** コントロールチェンジの番号ごとの数 */
  cc: Map<number, number>;
  /** プログラムチェンジ。時刻は tick */
  programs: { t: number; tr: number; prog: number }[];
  /** ダンパーペダル（CC64。64 以上で踏む）。時刻は tick */
  pedal: { t: number; on: boolean }[];
}

/** SMF を読み、すべてのトラックの音（時刻は tick）とテンポ・拍子を返す */
export function readMidi(buf: Uint8Array): Midi {
  let p = 0;
  const u32 = () => ((buf[p++] << 24) | (buf[p++] << 16) | (buf[p++] << 8) | buf[p++]) >>> 0,
    u16 = () => (buf[p++] << 8) | buf[p++],
    tag = () => String.fromCharCode(buf[p++], buf[p++], buf[p++], buf[p++]),
    vlq = () => {
      let v = 0,
        b: number;
      do {
        b = buf[p++];
        v = v * 128 + (b & 0x7f);
      } while (b & 0x80);
      return v;
    };
  if (tag() !== 'MThd') throw new Error('SMF ではありません');
  const hl = u32(),
    h0 = p;
  u16();
  const ntr = u16(),
    ppq = u16();
  if (ppq & 0x8000) throw new Error('SMPTE の時間単位には対応していません');
  p = h0 + hl;
  const m: Midi = { ppq, notes: [], tempo: [], meter: [], names: [], cc: new Map(), programs: [], pedal: [] };
  for (let k = 0; k < ntr; k++) {
    if (tag() !== 'MTrk') throw new Error(`トラック ${k} が壊れています`);
    const end = u32() + p;
    let t = 0,
      run = 0;
    const on = new Map<number, [number, number][]>();
    m.names.push('');
    while (p < end) {
      t += vlq();
      let st = buf[p];
      if (st & 0x80) p++;
      else st = run;
      if (st === 0xff) {
        const ty = buf[p++],
          len = vlq(),
          d = buf.subarray(p, p + len);
        p += len;
        if (ty === 0x03) m.names[k] = new TextDecoder().decode(d);
        else if (ty === 0x51) m.tempo.push({ t, us: (d[0] << 16) | (d[1] << 8) | d[2] });
        else if (ty === 0x58) m.meter.push({ t, num: d[0], den: 2 ** d[1] });
        continue;
      }
      /* システムエクスクルーシブは読み飛ばす */
      if (st === 0xf0 || st === 0xf7) {
        p += vlq();
        continue;
      }
      run = st;
      const ty = st & 0xf0,
        ch = st & 0x0f,
        a = buf[p++],
        b = ty === 0xc0 || ty === 0xd0 ? 0 : buf[p++],
        key = ch * 128 + a;
      if (ty === 0x90 && b > 0) {
        const l = on.get(key) ?? [];
        l.push([t, b]);
        on.set(key, l);
      } else if (ty === 0x80 || ty === 0x90) {
        const o = on.get(key)?.shift();
        if (o) m.notes.push({ tr: k, n: a, t0: o[0], t1: t, v: o[1] });
      } else if (ty === 0xb0) {
        m.cc.set(a, (m.cc.get(a) ?? 0) + 1);
        if (a === 64) m.pedal.push({ t, on: b >= 64 });
      } else if (ty === 0xc0) m.programs.push({ t, tr: k, prog: a });
    }
    p = end;
  }
  m.tempo.sort((a, b) => a.t - b.t);
  m.meter.sort((a, b) => a.t - b.t);
  return m;
}

/** 曲の設定 */
export interface Piece {
  /** <name>.mid から <name>.ts を作る */
  name: string;
  /** 曲名（作曲者を含む） */
  title: string;
  /** 出典の段落（行に分けたもの） */
  source: string[];
  /** 加工の段落（行に分けたもの） */
  changes: string[];
  /** pd は Mutopia の Public Domain、pdm は MuseScore の Public Domain Mark */
  license: 'pd' | 'pdm' | 'cc-by-3.0' | 'cc-by-sa-2.5' | 'cc-by-sa-3.0' | 'cc-by-sa-4.0' | 'cc0';
  /** 使うトラックと、その譜表・鍵盤（h）: [トラックの番号, h] */
  tracks: [number, number][];
  /** 譜表のない演奏の MIDI の音を、この高さ以上は h = 0、未満は h = 1 に分ける（tracks の h の代わり） */
  split?: number;
  /** 拍子 [分子, 分母]。曲の途中で変わらないこと（meters のときは最初の拍子） */
  meter: [number, number];
  /** 曲の途中の拍子の変化を許し、METER（[拍, 1 小節の拍の数]）に書く */
  meters?: boolean;
  /** 時刻と長さを寄せずに、tick のまま 1/DIV 拍に直す（演奏を記録した MIDI の表情を崩さない） */
  exact?: boolean;
  /** このトラックのプログラムチェンジを REG（[拍, 番号]）に書く（レジストレーションの切り替え） */
  programs?: number;
  /**
   * MIDI のベロシティ（LilyPond が強弱記号から付けた値）を音符に入れる。指定しない曲でも、強弱を付けられる楽器で、
   * MIDI のベロシティに 2 つ以上の値があれば、そのまま入れる。値は、強弱記号のない声部に LilyPond が
   * 付ける既定のベロシティ（90）。この値の音は、同じ小節で始まる音のうち、ほかの値で最も弱いものにそろえる
   * （その小節になければ前の小節の値、曲の初めは最初に見つかる値）
   */
  vel?: number;
  /** 弱起の拍（4 分音符を 1 とする） */
  pickup: number;
  /**
   * 反復を展開した演奏順。小節の範囲 [最初, 最後] の列で、0 小節目は弱起。
   * 小節 k（1 以上）は pickup + (k − 1) × 1 小節の拍から始まる。なければ展開しない
   */
  order?: [number, number][];
  /** 反復の区切りが小節線より前にずれる拍（弱起で始まる区切り）。order の範囲の両端をこれだけ前にずらす */
  shift?: number;
  /** 前打音を本音符の開始で切る（LilyPond 2.8 の MIDI は、前打音を本音符の少し前から元の長さで鳴らす） */
  grace?: boolean;
  /**
   * MIDI のテンポの変化を、最初のテンポに対する比として TEMPO に入れる。true の曲は、テンポと強弱の扱いを加工の段落
   * （changes）に書いておく。指定しない曲は、変化があれば入れ、テンポと強弱の扱いを加工の段落の終わりに自動で書き足す
   */
  tempo?: boolean;
  /**
   * テンポの比の基準（ページの標準のテンポ、♩/分）。指定すると、MIDI の最初の値を変えても MIDI の値のとおりに鳴る
   * （MIDI を編集してテンポを付ける曲）。指定しなければ MIDI の最初の値
   */
  bpm?: number;
  /** 曲ごとの手直し。readMidi の結果を受け取り、使う音（時刻は tick）を返す */
  fix?: (m: Midi, log: (s: string) => void) => RawNote[];
  /** 最初の音の前の無音を除く（音・テンポ・ペダルを、最初の音が 0 拍になるようにずらす） */
  trim?: boolean;
  /**
   * MIDI のダンパーペダル（CC64）を PEDAL（[拍, 1 = 踏む・0 = 離す]）に書く（演奏を記録した MIDI）。
   * 反復を展開する曲には使えない
   */
  pedal?: boolean;
  /**
   * 時刻と長さを寄せて前打音を切ったあと（同じ音をまとめ、反復を展開する前）の音符の手直し（装飾の展開など）。
   * 時刻は 1/DIV 拍で、反復を展開する前の時刻
   */
  edit?: (ns: Note[], log: (s: string) => void) => Note[];
}

/** 楽器ごとの設定 */
export interface Kind {
  /** 出力のディレクトリ（<name>.mid もここに置く） */
  dir: URL;
  /** リポジトリのルートからの出力のディレクトリ（表示用） */
  path: string;
  /** このスクリプト（表示用） */
  script: string;
  /** h ごとの名前と、音の高さの範囲 [最低, 最高] */
  staves: { name: string; lo: number; hi: number }[];
  /** 同じ時刻・同じ高さの音を、h が違っても 1 つにまとめる（ピアノは鍵盤が 1 つなので） */
  mergeAcross: boolean;
  /** ベロシティで強弱を付けられる楽器（ピアノ）。オルガンは鍵を押す強さで音が変わらないので、ベロシティを使わない */
  dynamics: boolean;
}

/** 音符。時刻と長さは 1/DIV 拍 */
export interface Note {
  t: number;
  d: number;
  n: number;
  h: number;
  /** 元の時刻か終わりが 1/96 拍の格子に乗らない（前打音） */
  odd: boolean;
  /** ベロシティ（入れる曲だけ） */
  v?: number;
}

/**
 * テンポの変化 steps（[時刻, 比] を時刻の順に並べたもの。反復を展開する前の時刻）を、演奏順の時刻の列にする。
 * segs は展開する範囲 [始まり, 終わり) の列（展開しないなら null）で、範囲の始まりには、その時刻に効いている比を置く。
 * 前と同じ比の項（初めは比 1）は除き、同じ時刻の項は後ろのものを残す
 */
export function tempoSteps(
  steps: readonly (readonly [number, number])[],
  segs: readonly (readonly [number, number])[] | null,
): [number, number][] {
  const at = (t: number) => steps.reduce((r, [s, v]) => (s <= t ? v : r), 1),
    all: (readonly [number, number])[] = [];
  if (!segs) all.push(...steps);
  else {
    let off = 0;
    for (const [s, e] of segs) {
      all.push([off, at(s)]);
      for (const [t, r] of steps) if (t > s && t < e) all.push([off + t - s, r]);
      off += e - s;
    }
  }
  const out: [number, number][] = [];
  let prev = 1;
  for (const [t, r] of all) {
    if (r === prev) continue;
    const last = out[out.length - 1];
    if (last && last[0] === t) last[1] = r;
    else out.push([t, r]);
    prev = r;
  }
  return out;
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** 音名（C4 = 60） */
export const noteName = (n: number) => NAMES[n % 12] + (Math.floor(n / 12) - 1);

/** 寄せる先として好む拍の分割。前にあるほど好む（5 連符の 2/5・3/5 拍を、近くの 1/48 拍の格子より好む） */
const GRID = [1, 2, 3, 4, 6, 8, 12, 16, 24, 5, 10, 32, 20, 48, 15, 30, 40, 60, 80, 96, 120, 160, 240, DIV];
const level = (c: number) => GRID.findIndex((g) => (c * g) % DIV === 0);

/**
 * 元の tick で表した時刻や長さを 1/DIV 拍に寄せる。LilyPond の MIDI は開始と長さをそれぞれ切り捨てるので
 * （3 連符の長さが 1 tick 短い、5 連符の位置が 1 tick 早いなど）、元の値の ±1 tick の範囲で、拍の分割として
 * 最も単純な値を選ぶ。同じ単純さなら近いほう。終わりは開始と長さを別々に寄せて求める
 */
function snapper(ppq: number) {
  const r = DIV / ppq;
  let inexact = 0,
    moved = 0;
  const snap = (tick: number) => {
    const x = tick * r,
      lo = Math.max(0, Math.ceil((tick - 1) * r)),
      hi = Math.floor((tick + 1) * r);
    let best = Math.round(x),
      bl = level(best);
    for (let c = lo; c <= hi; c++) {
      const l = level(c);
      if (l < bl || (l === bl && Math.abs(c - x) < Math.abs(best - x))) {
        best = c;
        bl = l;
      }
    }
    if (!Number.isInteger(x)) inexact++;
    if (best !== Math.round(x)) moved++;
    return best;
  };
  return { snap, count: () => ({ inexact, moved }) };
}

const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const enc = (v: number, w: number) => {
  if (!Number.isInteger(v) || v < 0 || v >= 64 ** w) throw new Error(`符号にできない値 ${v}（${w} 文字）`);
  let s = '';
  for (let k = 0; k < w; k++, v = Math.floor(v / 64)) s = A[v % 64] + s;
  return s;
};

const LICENSE = {
  cc0: {
    name: 'CC0 1.0 Universal',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    spdx: 'CC0-1.0',
  },
  'cc-by-3.0': {
    name: 'Creative Commons Attribution 3.0 Unported',
    url: 'https://creativecommons.org/licenses/by/3.0/',
    spdx: 'CC-BY-3.0',
  },
  'cc-by-sa-2.5': {
    name: 'Creative Commons Attribution-ShareAlike 2.5 Generic',
    url: 'https://creativecommons.org/licenses/by-sa/2.5/',
    spdx: 'CC-BY-SA-2.5',
  },
  'cc-by-sa-3.0': {
    name: 'Creative Commons Attribution-ShareAlike 3.0 Unported',
    url: 'https://creativecommons.org/licenses/by-sa/3.0/',
    spdx: 'CC-BY-SA-3.0',
  },
  'cc-by-sa-4.0': {
    name: 'Creative Commons Attribution-ShareAlike 4.0 International',
    url: 'https://creativecommons.org/licenses/by-sa/4.0/',
    spdx: 'CC-BY-SA-4.0',
  },
};

/** 最初の音が 0 tick になるように、音・テンポ・拍子・ペダルをずらす（それより前の変化は 0 tick にまとめる） */
function trimMidi(m: Midi, log: (s: string) => void): Midi {
  const t0 = Math.min(...m.notes.map((x) => x.t0)),
    at = (t: number) => Math.max(0, t - t0);
  log(`最初の音の前の ${+(t0 / m.ppq).toFixed(3)} 拍を除いた`);
  return {
    ...m,
    notes: m.notes.map((x) => ({ ...x, t0: x.t0 - t0, t1: x.t1 - t0 })),
    tempo: m.tempo.map((x) => ({ ...x, t: at(x.t) })),
    meter: m.meter.map((x) => ({ ...x, t: at(x.t) })),
    programs: m.programs.map((x) => ({ ...x, t: at(x.t) })),
    pedal: m.pedal.map((x) => ({ ...x, t: at(x.t) })),
  };
}

/** 1 曲の .ts を作る。<name>.mid がなければ警告を出して飛ばす */
export function build(p: Piece, k: Kind): void {
  const src = new URL(`${p.name}.mid`, k.dir),
    out = new URL(`${p.name}.ts`, k.dir);
  if (!existsSync(src)) {
    console.warn(`skip ${k.path}/${p.name}.ts: ${k.path}/${p.name}.mid がありません`);
    return;
  }
  const msgs: string[] = [],
    log = (s: string) => msgs.push(s),
    m = p.trim ? trimMidi(readMidi(readFileSync(src)), log) : readMidi(readFileSync(src));
  if (p.pedal && p.order) throw new Error(`${p.name}: 反復を展開する曲のペダルは書けません`);
  const bar = (p.meter[0] * 4) / p.meter[1];
  /* 拍子は曲の途中で変わらず、設定と同じであること（meters なら変化を [拍, 1 小節の拍の数] の列にする） */
  const meters: [number, number][] = [[0, bar]];
  for (const x of m.meter) {
    if (p.meters) {
      const b = x.t / m.ppq,
        len = (x.num * 4) / x.den,
        last = meters[meters.length - 1];
      if (b === last[0]) last[1] = len;
      else if (len !== last[1]) meters.push([b, len]);
      continue;
    }
    if (x.num !== p.meter[0] || x.den !== p.meter[1])
      throw new Error(`${p.name}: MIDI の拍子 ${x.num}/${x.den}（${x.t / m.ppq} 拍）が設定と違います`);
  }
  if (m.cc.get(64) && !p.pedal) log(`CC64（ペダル）が ${m.cc.get(64)} 個あるが使わない`);

  /* 拍の位置を小節と拍で表す（展開前・展開後のどちらの時刻にも使う）。拍子が変わるときは、変わった拍から数え直す */
  const barAt = (beat: number): [number, number] => {
    let k1 = 0,
      b = beat - p.pickup;
    for (let i = 0; i < meters.length; i++) {
      const [s0, len] = meters[i],
        e0 = i + 1 < meters.length ? meters[i + 1][0] : Infinity,
        span = Math.max(0, Math.min(beat, e0) - Math.max(s0, p.pickup));
      if (beat < e0) {
        b = beat - Math.max(s0, p.pickup);
        k1 += Math.floor(b / len);
        return [k1 + 1, b - Math.floor(b / len) * len];
      }
      k1 += Math.round(span / len);
    }
    return [k1 + 1, b];
  };
  const where = (beat: number) => {
    const [k1, b] = barAt(beat);
    return `${k1} 小節 ${+(b + 1).toFixed(3)} 拍目`;
  };

  const raw = p.fix ? p.fix(m, log) : m.notes,
    hOf = new Map(p.tracks);
  for (const [tr] of p.tracks)
    if (tr >= m.names.length) throw new Error(`${p.name}: トラック ${tr} がありません（${m.names.length} 個）`);
  const sn = snapper(m.ppq),
    snap = p.exact ? (tick: number) => Math.round((tick * DIV) / m.ppq) : sn.snap,
    count = sn.count,
    g96 = m.ppq / 96;
  /* ベロシティを入れる曲: 強弱記号から付いた値を使う曲（vel）と、MIDI に 2 つ以上の値がある曲（編集して強弱を付けた曲） */
  const vs0 = raw.flatMap((x) => (hOf.has(x.tr) && x.v !== undefined ? [x.v] : [])),
    rawVel = p.vel === undefined && k.dynamics && new Set(vs0).size > 1,
    hasVel = p.vel !== undefined || rawVel,
    /* 曲ごとの手直しで足した音（ベロシティがない）には、最も多い値を付ける */
    usual = [...new Set(vs0)].reduce(
      (a, b) => (vs0.filter((v) => v === b).length > vs0.filter((v) => v === a).length ? b : a),
      64,
    );
  if (rawVel) log(`ベロシティ ${Math.min(...vs0)}〜${Math.max(...vs0)}（MIDI の値をそのまま入れた）`);
  let ns: Note[] = [];
  for (const x of raw) {
    const h = hOf.has(x.tr) && p.split !== undefined ? (x.n >= p.split ? 0 : 1) : hOf.get(x.tr);
    if (h === undefined) continue;
    const t = snap(x.t0);
    ns.push({
      t,
      d: Math.max(1, snap(x.t1 - x.t0)),
      n: x.n,
      h,
      odd: x.t0 % g96 !== 0 || x.t1 % g96 !== 0,
      ...(hasVel ? { v: x.v ?? p.vel ?? usual } : {}),
    });
  }
  ns.sort((a, b) => a.t - b.t || a.h - b.h || a.n - b.n);

  /* 強弱記号のない声部の音（既定のベロシティ）を、同じ小節の、強弱記号のある声部の最も弱い音にそろえる */
  if (p.vel !== undefined) {
    const barOf = (x: Note) => barAt(x.t / DIV)[0],
      marked = ns.filter((x) => x.v !== p.vel),
      weakest = new Map<number, number>();
    if (!marked.length) throw new Error(`${p.name}: 強弱記号から付いたベロシティがありません`);
    for (const x of marked) weakest.set(barOf(x), Math.min(weakest.get(barOf(x)) ?? 127, x.v as number));
    let level = weakest.get(barOf(marked[0])) as number,
      fixed = 0;
    for (const x of ns) {
      level = weakest.get(barOf(x)) ?? level;
      if (x.v !== p.vel) continue;
      x.v = level;
      fixed++;
    }
    const vs = ns.map((x) => x.v as number);
    log(
      `ベロシティ ${Math.min(...vs)}〜${Math.max(...vs)}（既定の ${p.vel} だった ${fixed} 音を、同じ小節の最も弱い値にそろえた）`,
    );
  }

  /* 前打音は、同じ譜表・鍵盤でそのあとに始まる音の開始で切る */
  if (p.grace) {
    const cut: string[] = [];
    for (const x of ns) {
      if (!x.odd) continue;
      const next = ns.find((y) => y.h === x.h && y.t > x.t && y.t < x.t + x.d);
      if (!next) continue;
      cut.push(`${where(x.t / DIV)} ${noteName(x.n)}`);
      x.d = next.t - x.t;
    }
    if (cut.length) log(`前打音を本音符の開始で切った ${cut.length} 音: ${cut.join('、')}`);
  }

  if (p.edit) ns = p.edit(ns, log).sort((a, b) => a.t - b.t || a.h - b.h || a.n - b.n);

  /* 同じ時刻・同じ高さの音を 1 つにまとめる（長いほうを残し、同じなら h の小さいほう） */
  const merged = new Map<string, Note>();
  let dup = 0,
    across = 0;
  for (const x of ns) {
    const key = k.mergeAcross ? `${x.t}/${x.n}` : `${x.t}/${x.n}/${x.h}`,
      y = merged.get(key);
    if (!y) {
      merged.set(key, x);
      continue;
    }
    dup++;
    if (y.h !== x.h) across++;
    if (x.d > y.d) merged.set(key, x);
  }
  ns = [...merged.values()];
  if (dup) log(`同じ時刻・同じ高さの音 ${dup} 個をまとめた${across ? `（うち譜表の違う音 ${across}）` : ''}`);

  /* 反復を展開する */
  let length = Math.max(...ns.map((x) => x.t + x.d)),
    played: [number, number][] | null = null;
  if (p.order) {
    const shift = Math.round((p.shift ?? 0) * DIV),
      start = (k1: number) => (k1 === 0 ? 0 : Math.round((p.pickup + (k1 - 1) * bar) * DIV)) - shift;
    /* 続いている範囲はつなぐ（つないだ範囲の中では、音を切らない） */
    const segs: [number, number][] = [];
    for (const [a, b] of p.order) {
      if (a > b || a < 0) throw new Error(`${p.name}: 小節の範囲 [${a}, ${b}] が正しくありません`);
      const s = Math.max(0, start(a)),
        e = start(b + 1),
        last = segs[segs.length - 1];
      if (last && last[1] === s) last[1] = e;
      else segs.push([s, e]);
    }
    const out: Note[] = [];
    let off = 0,
      cut = 0,
      lost = 0;
    for (const [i, [s, e]] of segs.entries()) {
      for (const x of ns) {
        if (x.t < s && x.t + x.d > s && i > 0) lost++;
        if (x.t < s || x.t >= e) continue;
        let d = x.d;
        if (x.t + d > e && i < segs.length - 1) {
          d = e - x.t;
          cut++;
        }
        out.push({ ...x, t: x.t - s + off, d });
      }
      off += e - s;
    }
    if (cut) log(`範囲の終わりを越える音 ${cut} 個を、範囲の終わりで切った`);
    if (lost) log(`範囲の前から鳴り続く音 ${lost} 個（展開後は鳴らない）`);
    ns = out;
    length = off;
    played = segs;
  }
  ns.sort((a, b) => a.t - b.t || a.h - b.h || a.n - b.n);

  /* 音域と、同じ鍵の音の重なり（前の音が鳴っているうちに同じ高さの音が始まる）を確かめる */
  for (const x of ns) {
    const st = k.staves[x.h];
    if (!st) throw new Error(`${p.name}: h = ${x.h} は使えません`);
    if (x.n < st.lo || x.n > st.hi)
      throw new Error(`${p.name}: ${where(x.t / DIV)} の ${noteName(x.n)} が ${st.name}の音域の外です`);
  }
  const held = new Map<string, number>();
  let overlap = 0;
  for (const x of ns) {
    const key = k.mergeAcross ? `${x.n}` : `${x.n}/${x.h}`,
      e = held.get(key);
    if (e !== undefined && e > x.t) overlap++;
    held.set(key, Math.max(e ?? 0, x.t + x.d));
  }
  if (overlap) log(`同じ鍵で前の音が鳴っているうちに始まる音 ${overlap} 個（そのまま残す）`);

  /*
   * テンポの変化（基本のテンポに対する比。反復を展開した曲は、演奏順の拍に直す）。基本は bpm か MIDI の最初の値で、
   * どちらもなければ MIDI の既定の ♩ = 120
   */
  if (p.tempo && m.tempo[0]?.t !== 0) throw new Error(`${p.name}: 最初のテンポがありません`);
  const base = p.bpm ? 60e6 / p.bpm : m.tempo[0]?.t === 0 ? m.tempo[0].us : 500000,
    baseBpm = +(60e6 / base).toFixed(2),
    tempo = tempoSteps(
      m.tempo.map((x) => [snap(x.t), Math.round((base / x.us) * 10000) / 10000]),
      played,
    ).map(([t, r]): [number, number] => [t / DIV, r]);
  if (p.tempo || tempo.length)
    log(
      `基本のテンポ ♩ = ${baseBpm}（${p.bpm ? 'ページの標準' : 'MIDI の最初の値'}）${tempo.length ? `、変化 ${tempo.length} 個` : ''}`,
    );

  /* テンポと強弱の扱い（tempo を指定しない曲は、加工の段落の終わりに書き足す。短ければ最後の行に続ける） */
  const changes = [...p.changes];
  if (p.tempo === undefined) {
    const tempoNote = `テンポは、MIDI の変化（♩ = ${baseBpm} が基本）を、基本に対する比として TEMPO に入れた。`,
      velNote = rawVel ? 'ベロシティは MIDI の値をそのまま入れた。' : hasVel ? '' : '強弱は使わない。';
    if (tempo.length || rawVel) changes.push(velNote + (tempo.length ? tempoNote : 'テンポは使わない。'));
    else changes[changes.length - 1] += hasVel ? 'テンポは使わない。' : '強弱とテンポは使わない。';
  }

  /* レジストレーションの切り替え（プログラムチェンジ） */
  const reg =
    p.programs === undefined ? [] : m.programs.filter((x) => x.tr === p.programs).map((x) => [snap(x.t) / DIV, x.prog]);
  if (reg.length)
    log(
      `プログラムチェンジ ${reg.length} 個（番号 ${[...new Set(reg.map((x) => x[1]))].sort((a, b) => a - b).join('・')}）`,
    );

  /* ダンパーペダル（状態の変わる点だけ。同じ時刻なら後ろのもの） */
  const pedal: [number, number][] = [];
  if (p.pedal)
    for (const x of m.pedal) {
      const b = snap(x.t) / DIV,
        last = pedal[pedal.length - 1];
      if (last && last[0] === b) last[1] = +x.on;
      else if ((last?.[1] ?? 0) !== +x.on) pedal.push([b, +x.on]);
    }
  if (p.pedal) log(`ペダル（CC64）の踏みかえ ${pedal.filter((x) => x[1]).length} 回を PEDAL に入れた`);

  /* 符号にする: 前の音からの間（3）、長さ（3）、音の高さ（2）、h（1）、ベロシティ（2。入れる曲だけ） */
  const width = hasVel ? 11 : 9;
  let data = '',
    prev = 0;
  for (const x of ns) {
    data += enc(x.t - prev, 3) + enc(x.d, 3) + enc(x.n, 2) + enc(x.h, 1) + (x.v === undefined ? '' : enc(x.v, 2));
    prev = x.t;
  }
  const lines = data.match(new RegExp(`.{1,${width * 12}}`, 'g')) ?? [],
    end = Math.max(...ns.map((x) => x.t + x.d)) / DIV,
    [endBar, endRest] = barAt(length / DIV),
    full = endBar - 1,
    rest = +endRest.toFixed(3),
    counts = k.staves.map((_, h) => ns.filter((x) => x.h === h).length);
  const meter = `${p.meter[0]}/${p.meter[1]} 拍子${meters.length > 1 ? '（途中で変わる）' : ''}${p.pickup ? `、最初の ${p.pickup} 拍は弱起` : ''}`,
    size = `${full} 小節${rest ? `と ${rest} 拍` : ''}`;

  const lic = p.license === 'pd' || p.license === 'pdm' ? undefined : LICENSE[p.license],
    license = lic
      ? [
          `このファイルと ${p.name}.mid は原作と同じ ${lic.name}`,
          `（${lic.url}）で公開する。リポジトリのほかのファイルの MIT ライセンスは適用しない。`,
          '',
          `SPDX-License-Identifier: ${lic.spdx}`,
        ]
      : p.license === 'pd'
        ? [
            `原作はパブリックドメイン（Mutopia の表記は Public Domain）。このファイルと ${p.name}.mid も著作権を主張しない。`,
          ]
        : [
            '原作はパブリックドメイン（MuseScore の表記は Public Domain Mark 1.0）。',
            `このファイルと ${p.name}.mid も著作権を主張しない。`,
          ];
  const head = [
    /* 曲名が半角の文字で終わるときだけ空白を入れる */
    `${p.title}${/[!-~]$/.test(p.title) ? ' ' : ''}の音符。`,
    `${k.script} で ${p.name}.mid から作る（直接編集しない）。`,
    '',
    ...p.source,
    ...changes,
    '',
    ...license,
  ];
  const velSrc = hasVel ? '\n      v: v(DATA.slice(i + 9, i + 11)),' : '',
    tempoSrc = tempo.length ? `[\n${tempo.map(([t, r]) => `  [${t}, ${r}],`).join('\n')}\n]` : '[]',
    list = (xs: number[][]) => `[\n${xs.map((x) => `  [${x.join(', ')}],`).join('\n')}\n]`,
    extra = [
      ...(p.meters
        ? [
            `\n/** 拍子: [拍, 1 小節の拍（4 分音符）の数]（その拍から） */\nexport const METER: readonly [number, number][] = ${list(meters)};`,
          ]
        : []),
      ...(pedal.length
        ? [
            `
/** ダンパーペダル: [拍, 1 = 踏む・0 = 離す]（MIDI の CC64） */
export const PEDAL: readonly [number, number][] = ${list(pedal)};`,
          ]
        : []),
      ...(reg.length
        ? [
            `\n/** レジストレーションの切り替え: [拍, 番号]（MIDI のプログラムチェンジ） */\nexport const REG: readonly [number, number][] = ${list(reg)};`,
          ]
        : []),
    ].join('\n');

  const text = `/**
${head.map((l) => (l ? ` * ${l}` : ' *')).join('\n')}
 */
import type { ScoreNote } from './types';

/** 1 拍（4 分音符）を ${DIV} に分けた時刻・長さ。1 音 ${width} 文字: 前の音からの間（3）、長さ（3）、音の高さ（2）、${k.staves.length > 2 ? '鍵盤' : '譜表'}（1）${hasVel ? '、ベロシティ（2）' : ''} */
const DATA =
${lines.map((l) => `  '${l}'`).join(' +\n')};

const A = '${A}';
const v = (s: string) => [...s].reduce((x, c) => x * 64 + A.indexOf(c), 0);

/** テンポの変化: [拍, 基本のテンポに対する比]。最初の項より前の比は 1 */
export const TEMPO: readonly [number, number][] = ${tempoSrc};
${extra}
/** 音符（${ns.length} 音、${size}。${meter}） */
export function notes(): ScoreNote[] {
  const out: ScoreNote[] = [];
  let t = 0;
  for (let i = 0; i < DATA.length; i += ${width}) {
    t += v(DATA.slice(i, i + 3));
    out.push({
      t: t / ${DIV},
      d: v(DATA.slice(i + 3, i + 6)) / ${DIV},
      n: v(DATA.slice(i + 6, i + 8)),
      h: v(DATA[i + 8]),${velSrc}
    });
  }
  return out;
}
`;
  writeFileSync(out, text);
  biomeFormat([out]);

  const lo = Math.min(...ns.map((x) => x.n)),
    hi = Math.max(...ns.map((x) => x.n)),
    { inexact, moved } = count();
  const endAt = Math.abs((end - p.pickup) / bar - Math.round((end - p.pickup) / bar)) < 1e-9 ? '小節線' : where(end);
  console.log(
    `wrote ${k.path}/${p.name}.ts（${ns.length} 音、${size}、${noteName(lo)}–${noteName(hi)}、` +
      `${k.staves.map((s, h) => `${s.name} ${counts[h]}`).join('・')}、最後の音の終わり ${end} 拍 = ${endAt}）`,
  );
  if (inexact) msgs.push(`1/${DIV} 拍で表せない元の時刻・長さ ${inexact} 個、最も近い値と違う値に寄せた ${moved} 個`);
  for (const s of msgs) console.log(`  ${s}`);
}
