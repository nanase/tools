/**
 * local-checks の記録。PR 本文に貼る形にし、本文から読み、範囲と照らす。
 * 使い方と決まりは DEVELOPMENT.md の「ローカルの検査の記録」
 *
 * 本文の中の形（JSON は HTML のコメントの中にあるので、本文には要約の行だけが見える）
 *
 *   <!-- local-checks:begin
 *   {"v":1,"layout":[{"w":["412t","1000","1280"],"pages":{"pcm":"<ハッシュ>"}}]}
 *   -->
 *   要約の行
 *   <!-- local-checks:end -->
 */
import { type Need, sortWidths } from './local-checks-scope';

export const BEGIN = '<!-- local-checks:begin';
export const END = '<!-- local-checks:end -->';
/** 記録の形の版。形を変えたら上げ、古い記録は読まない */
const VERSION = 1;

/** 1 回の崩れの検査。同じ幅で調べたページとそのハッシュ */
export interface Run {
  w: string[];
  pages: Record<string, string>;
}
export interface LocalRecord {
  v: number;
  layout: Run[];
}

/** ページ → 記録にあるハッシュと、そのハッシュで調べた幅 */
export function recordedPages(rec: LocalRecord): Map<string, { hash: string; widths: Set<string> }> {
  const out = new Map<string, { hash: string; widths: Set<string> }>();
  for (const run of rec.layout)
    for (const [p, hash] of Object.entries(run.pages)) {
      const prev = out.get(p);
      if (prev?.hash === hash) for (const w of run.w) prev.widths.add(w);
      // 同じページに違うハッシュが 2 つあれば、後の方を使う
      else out.set(p, { hash, widths: new Set(run.w) });
    }
  return out;
}

/** need を満たすか。ハッシュが同じで、要る幅をすべて調べてあれば満たす */
export function satisfies(rec: { hash: string; widths: Set<string> } | undefined, need: Need): boolean {
  return !!rec && rec.hash === need.hash && need.widths.every((w) => rec.widths.has(w));
}

/** 幅ごとに、ページを 1 つの Run にまとめる */
export function toRuns(pages: Map<string, Need>): Run[] {
  const byW = new Map<string, Run>();
  for (const [p, need] of [...pages].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const w = sortWidths(need.widths);
    const k = w.join(',');
    const run = byW.get(k) ?? { w, pages: {} };
    byW.set(k, run);
    run.pages[p] = need.hash;
  }
  return [...byW.values()];
}

/** 記録のブロックを作る。commit は記録した版（要約に出すだけで、照合には使わない） */
export function formatBlock(pages: Map<string, Need>, commit: string): string {
  const rec: LocalRecord = { v: VERSION, layout: toRuns(pages) };
  const widths = sortWidths([...pages.values()].flatMap((n) => n.widths));
  const summary = pages.size
    ? `**local-checks**: 崩れの検査（\`bun run layout\`）を ${pages.size} ページで通しました。幅 ${widths.join('・')}。${commit.slice(0, 7)} で記録`
    : `**local-checks**: 調べるページはありません（描画に関わるファイルの変更がない）。${commit.slice(0, 7)} で記録`;
  return `${BEGIN}\n${JSON.stringify(rec)}\n-->\n${summary}\n${END}`;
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

/** 本文を行に分け、コードブロック（``` か ~~~ で囲んだ所）の中に印を付ける。閉じていないコードブロックがあれば例外 */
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
 * 記録のブロックを探す。無ければ null。目印は行の頭にあるものだけを見て、コードブロックの中は見ない。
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
        Array.isArray(x?.w) &&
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

const pageList = (ps: string[]): string =>
  ps.length > 12 ? `${ps.slice(0, 12).join('・')} ほか ${ps.length - 12} ページ` : ps.join('・');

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
        `PR 本文に local-checks の記録がありません。${scope.size} ページを調べる必要があります: ${pageList(names)}`,
        fix,
      ],
    };
  const have = recordedPages(rec);
  const missing: string[] = [];
  const stale: string[] = [];
  const narrow: string[] = [];
  for (const [p, need] of scope) {
    const r = have.get(p);
    if (!r) missing.push(p);
    else if (r.hash !== need.hash) stale.push(p);
    else if (!satisfies(r, need)) narrow.push(`${p}（${need.widths.filter((w) => !r.widths.has(w)).join('・')}）`);
  }
  const lines: string[] = [];
  if (missing.length) lines.push(`範囲の漏れ: 記録に無いページがあります: ${pageList(missing)}`);
  if (stale.length)
    lines.push(`古い記録: 記録の後に、描画に関わるファイルが変わったページがあります: ${pageList(stale)}`);
  if (narrow.length) lines.push(`範囲の漏れ: 調べていない幅があります: ${pageList(narrow)}`);
  if (lines.length) return { ok: false, lines: [...lines, fix] };
  return { ok: true, lines: [`${scope.size} ページの記録が、いまの版と合っています`] };
}
