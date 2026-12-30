/**
 * local-checks の記録。PR 本文に貼る形にし、本文から読み、範囲と照らす。
 * 使い方と決まりは DEVELOPMENT.md の「ローカルの検査の記録」
 *
 * 本文の中の形（JSON は HTML のコメントの中にあるので、本文には要約の行だけが見える）
 *
 *   <!-- local-checks:begin
 *   {"v":2,"layout":[{"group":"normal","w":["412t","1000","1280"],"pages":{"pcm":"<ハッシュ>"}},{"group":"menu",…}]}
 *
 * group は崩れの検査の単位（scripts/local-checks-scope.ts の UNITS）。照らすのはページと単位の組ごと
 *   -->
 *   要約の行
 *   <!-- local-checks:end -->
 */
import { listOf, type Need, sortWidths, UNIT_JA, UNITS, type Unit } from './local-checks-scope';

export const BEGIN = '<!-- local-checks:begin';
export const END = '<!-- local-checks:end -->';
/** 記録の形式のバージョン。形を変えたら上げ、古い記録は読まない */
const VERSION = 2;

/** 1 回の崩れの検査の 1 つの単位。同じ幅で調べたページとそのハッシュ */
export interface Run {
  group: Unit;
  w: string[];
  pages: Record<string, string>;
}
export interface LocalRecord {
  v: number;
  layout: Run[];
}

/** 記録にある、1 つのページと単位のハッシュと、そのハッシュで調べた幅 */
export interface Recorded {
  hash: string;
  widths: Set<string>;
}

const UNIT_IDS = Object.keys(UNITS) as Unit[];
const isUnit = (u: unknown): u is Unit => typeof u === 'string' && (UNIT_IDS as string[]).includes(u);

/** 単位 → ページ → 記録にあるハッシュと幅 */
export function recordedPages(rec: LocalRecord): Record<Unit, Map<string, Recorded>> {
  const out = Object.fromEntries(UNIT_IDS.map((u) => [u, new Map<string, Recorded>()])) as Record<
    Unit,
    Map<string, Recorded>
  >;
  for (const run of rec.layout)
    for (const [p, hash] of Object.entries(run.pages)) {
      const m = out[run.group];
      const prev = m.get(p);
      if (prev?.hash === hash) for (const w of run.w) prev.widths.add(w);
      // 同じページと単位に違うハッシュが 2 つあれば、後の方を使う
      else m.set(p, { hash, widths: new Set(run.w) });
    }
  return out;
}

/**
 * 前の記録に、新しく調べた分を足す。同じページと単位でハッシュが同じなら幅を合わせ、違えば新しい方を残す。
 * 足す分にないページと単位は、前の記録のまま残す
 */
export function mergeRecords(old: LocalRecord | null, add: readonly Run[]): LocalRecord {
  const all = recordedPages({ v: VERSION, layout: [...(old?.layout ?? []), ...add] });
  const runs = new Map<string, Run>();
  for (const u of UNIT_IDS)
    for (const [p, r] of all[u]) {
      const w = sortWidths(r.widths);
      const k = `${u}|${w.join(',')}`;
      const run = runs.get(k) ?? { group: u, w, pages: {} };
      runs.set(k, run);
      run.pages[p] = r.hash;
    }
  return { v: VERSION, layout: [...runs.values()] };
}

/** 1 つの単位を満たすか。ハッシュが同じで、要る幅をすべて調べてあれば満たす */
export function satisfies(rec: Recorded | undefined, hash: string, widths: readonly string[]): boolean {
  return !!rec && rec.hash === hash && widths.every((w) => rec.widths.has(w));
}

/** 範囲のうち、記録のどれでも満たせない単位だけを残す。単位が 1 つも残らないページは除く */
export function unmet(scope: Map<string, Need>, records: readonly LocalRecord[]): Map<string, Need> {
  const recs = records.map(recordedPages);
  const out = new Map<string, Need>();
  for (const [p, need] of scope) {
    const units: Need['units'] = {};
    for (const u of UNIT_IDS) {
      const hash = need.units[u];
      if (hash !== undefined && !recs.some((r) => satisfies(r[u].get(p), hash, need.widths))) units[u] = hash;
    }
    if (Object.keys(units).length) out.set(p, { ...need, units });
  }
  return out;
}

/** 単位と幅ごとに、ページを 1 つの Run にまとめる */
export function toRuns(pages: Map<string, Need>): Run[] {
  const byW = new Map<string, Run>();
  for (const [p, need] of [...pages].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const w = sortWidths(need.widths);
    for (const u of UNIT_IDS) {
      const hash = need.units[u];
      if (hash === undefined) continue;
      const k = `${u}|${w.join(',')}`;
      const run = byW.get(k) ?? { group: u, w, pages: {} };
      byW.set(k, run);
      run.pages[p] = hash;
    }
  }
  return [...byW.values()];
}

/**
 * 流す崩れの検査。同じ単位の組と幅のページを 1 回にまとめる。
 * states は bun run layout の --state に渡す状態で、すべての単位なら null（--state を付けない）
 */
export function layoutJobs(pages: Map<string, Need>): { pages: string[]; widths: string[]; states: string[] | null }[] {
  const out = new Map<string, { pages: string[]; widths: string[]; states: string[] | null }>();
  for (const [p, need] of [...pages].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const us = UNIT_IDS.filter((u) => need.units[u] !== undefined);
    const widths = sortWidths(need.widths);
    const k = `${us.join(',')}|${widths.join(',')}`;
    const job = out.get(k) ?? {
      pages: [],
      widths,
      states: us.length === UNIT_IDS.length ? null : us.flatMap((u) => [...UNITS[u]]),
    };
    job.pages.push(p);
    out.set(k, job);
  }
  return [...out.values()];
}

/** 単位ごとのページの数を「本文 3 ページ・メニュー 110 ページ」の形にする。数が同じなら「3 ページ（本文とメニュー）」 */
function countUnits(pages: Map<string, Need>): string {
  const n = UNIT_IDS.map((u) => [...pages.values()].filter((x) => x.units[u] !== undefined).length);
  if (n.every((x) => x === n[0])) return `${n[0]} ページ（${UNIT_IDS.map((u) => UNIT_JA[u]).join('と')}）`;
  return UNIT_IDS.flatMap((u, i) => (n[i] ? [`${UNIT_JA[u]} ${n[i]} ページ`] : [])).join('・');
}

/** 記録のブロックを作る。commit は記録したバージョン（要約に出すだけで、照合には使わない） */
export function formatBlock(pages: Map<string, Need>, commit: string, representative = ''): string {
  const rec: LocalRecord = { v: VERSION, layout: toRuns(pages) };
  const widths = sortWidths([...pages.values()].flatMap((n) => n.widths));
  const summary = pages.size
    ? `**local-checks**: 崩れの検査（\`bun run layout\`）を ${countUnits(pages)}で通しました。幅 ${widths.join('・')}。${commit.slice(0, 7)} で記録`
    : `**local-checks**: 調べるページはありません（描画に関わるファイルの変更がない）。${commit.slice(0, 7)} で記録`;
  return `${BEGIN}\n${JSON.stringify(rec)}\n-->\n${summary}${representative ? `。${representative}` : ''}\n${END}`;
}

/** 本文の中の記録のブロックの位置。start は開始の目印、json は JSON の終わり（-->）、end はブロックの終わり（終了の目印の後） */
interface Span {
  start: number;
  json: number;
  end: number;
}

/** 本文の 1 行。at は本文の中の位置、text は行末の \r を除いた中身、fenced はコードブロックの中（囲いの行を含む） */
interface Line {
  at: number;
  text: string;
  fenced: boolean;
}

/** 本文を行に分け、コードブロック（``` か ~~~ で囲んだ所）の中に目印を付ける。閉じていないコードブロックがあれば例外 */
function linesOf(body: string): Line[] {
  const out: Line[] = [];
  let fence: string | null = null;
  let at = 0;
  for (const raw of body.split('\n')) {
    const text = raw.replace(/\r$/, '');
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(text);
    let fenced = fence !== null;
    if (m && fence === null) {
      fence = m[1];
      fenced = true;
    } else if (
      m &&
      fence !== null &&
      m[1][0] === fence[0] &&
      m[1].length >= fence.length &&
      !/\S/.test(text.slice(m[0].length))
    )
      fence = null;
    out.push({ at, text, fenced });
    at += raw.length + 1;
  }
  if (fence !== null) throw new Error('本文に閉じていないコードブロックがあります');
  return out;
}

/**
 * 記録のブロックを探す。無ければ null。目印は行頭にあるものだけを見て、コードブロックの中は見ない。
 * 開始と終了の目印が 1 つずつ、この順に並んでいなければ例外にする（位置を 1 つに決められない本文は、読みも差し替えもしない）
 */
export function locateBlock(body: string): Span | null {
  const lines = linesOf(body).filter((l) => !l.fenced);
  const begins = lines.filter((l) => l.text.startsWith(BEGIN));
  const ends = lines.filter((l) => l.text.startsWith(END));
  if (!begins.length && !ends.length) return null;
  if (!begins.length || !ends.length) throw new Error('記録のブロックの開始か終了の目印が欠けています');
  if (begins.length > 1 || ends.length > 1) throw new Error('記録のブロックが 2 つあります');
  const start = begins[0].at;
  const endAt = ends[0].at;
  const json = body.indexOf('-->', start + BEGIN.length);
  if (endAt < start || json < 0 || json >= endAt) throw new Error('記録のブロックの目印の並びが違います');
  return { start, json, end: endAt + END.length };
}

/** 記録の JSON を確かめる。形が違えば例外。メッセージに記録の中身を入れない（本文は誰でも書けるため） */
export function checkRecord(rec: unknown): LocalRecord {
  const r = rec as LocalRecord | null;
  if (typeof r?.v !== 'number' || r.v !== VERSION) throw new Error(`記録の形の版が違います（今は ${VERSION}）`);
  if (
    !Array.isArray(r.layout) ||
    !r.layout.every(
      (x) =>
        isUnit(x?.group) &&
        Array.isArray(x.w) &&
        x.w.every((w) => typeof w === 'string') &&
        !!x.pages &&
        typeof x.pages === 'object' &&
        !Array.isArray(x.pages) &&
        Object.values(x.pages).every((h) => typeof h === 'string'),
    )
  )
    throw new Error('記録の JSON の形が違います');
  return r;
}

/** 本文から記録を読む。ブロックが無ければ null、読めなければ例外 */
export function parseBlock(body: string): LocalRecord | null {
  const at = locateBlock(body);
  if (!at) return null;
  let rec: unknown;
  try {
    rec = JSON.parse(body.slice(at.start + BEGIN.length, at.json));
  } catch {
    throw new Error('記録の JSON が読めません');
  }
  return checkRecord(rec);
}

/**
 * 本文の記録のブロックを差し替える。無ければ足す。
 * 足す場所は、本文の最後の水平線（使ったモデルの箇条書きの前）の前。その前に「Generated with」の行があれば、さらにその前。
 * 本文の改行が CRLF なら、足すブロックも CRLF にする
 */
export function replaceBlock(body: string, block: string): string {
  const nl = body.includes('\r\n') ? '\r\n' : '\n';
  const blk = block.replaceAll('\n', nl);
  const at = locateBlock(body);
  if (at) return body.slice(0, at.start) + blk + body.slice(at.end);
  const lines = linesOf(body);
  let i = lines.length;
  for (let k = lines.length - 1; k >= 0; k--)
    if (!lines[k].fenced && /^ {0,3}(-[ \t]*){3,}$/.test(lines[k].text)) {
      i = k;
      break;
    }
  if (i < lines.length) {
    let k = i - 1;
    while (k >= 0 && lines[k].text.trim() === '') k--;
    if (k >= 0 && !lines[k].fenced && /Generated with/.test(lines[k].text)) i = k;
  }
  const cut = i < lines.length ? lines[i].at : body.length;
  const head = body.slice(0, cut).replace(/\s*$/, '');
  const tail = body.slice(cut);
  return `${head ? `${head}${nl}${nl}` : ''}${blk}${nl}${tail ? `${nl}${tail}` : ''}`;
}

/** 照合の結果 */
export interface Verdict {
  ok: boolean;
  /** 人へ出す行 */
  lines: string[];
}

/** ページと単位の組の並び。同じページが本文とメニューで 2 つ並ぶことがあるので、件で数える */
const pageList = (ps: string[]): string => listOf(ps, '件');

/** 範囲と本文の記録を照らす */
export function verify(scope: Map<string, Need>, body: string): Verdict {
  const fix = '`bun run local-checks --update-pr` で流し直し、本文の記録を差し替えてください';
  if (!scope.size)
    return { ok: true, lines: ['調べるページはありません（描画に関わるファイルの変更がない）。記録は要りません'] };
  let rec: LocalRecord | null;
  try {
    rec = parseBlock(body);
  } catch (e) {
    return { ok: false, lines: [`記録が読めません: ${(e as Error).message}`, fix] };
  }
  const names = [...scope.keys()];
  if (!rec)
    return {
      ok: false,
      lines: [
        `PR 本文に local-checks の記録がありません。${scope.size} ページを調べる必要があります: ${listOf(names, 'ページ')}`,
        fix,
      ],
    };
  const have = recordedPages(rec);
  const missing: string[] = [];
  const stale: string[] = [];
  const narrow: string[] = [];
  for (const [p, need] of scope)
    for (const u of UNIT_IDS) {
      const hash = need.units[u];
      if (hash === undefined) continue;
      const name = u === 'normal' ? p : `${p}（${UNIT_JA[u]}）`;
      const r = have[u].get(p);
      if (!r) missing.push(name);
      else if (r.hash !== hash) stale.push(name);
      else if (!satisfies(r, hash, need.widths))
        narrow.push(`${name}（${need.widths.filter((w) => !r.widths.has(w)).join('・')}）`);
    }
  const lines: string[] = [];
  if (missing.length) lines.push(`範囲の漏れ: 記録に無いページがあります: ${pageList(missing)}`);
  if (stale.length)
    lines.push(`古い記録: 記録の後に、描画に関わるファイルが変わったページがあります: ${pageList(stale)}`);
  if (narrow.length) lines.push(`範囲の漏れ: 調べていない幅があります: ${pageList(narrow)}`);
  if (lines.length) return { ok: false, lines: [...lines, fix] };
  return { ok: true, lines: [`${countUnits(scope)}の記録が、いまの版と合っています`] };
}
