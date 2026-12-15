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

/** 本文から記録を読む。ブロックが無ければ null、読めなければ例外 */
export function parseBlock(body: string): LocalRecord | null {
  const i = body.indexOf(BEGIN);
  if (i < 0) return null;
  const close = body.indexOf('-->', i + BEGIN.length);
  if (close < 0) throw new Error('記録のブロックの JSON が --> で閉じていません');
  if (body.indexOf(BEGIN, i + 1) >= 0) throw new Error('記録のブロックが 2 つあります');
  let rec: LocalRecord;
  try {
    rec = JSON.parse(body.slice(i + BEGIN.length, close));
  } catch (e) {
    throw new Error(`記録の JSON が読めません: ${(e as Error).message}`);
  }
  if (rec?.v !== VERSION) throw new Error(`記録の形の版が ${rec?.v} です（今は ${VERSION}）。流し直してください`);
  if (
    !Array.isArray(rec.layout) ||
    !rec.layout.every(
      (r) =>
        Array.isArray(r?.w) &&
        r.w.every((w) => typeof w === 'string') &&
        r.pages &&
        typeof r.pages === 'object' &&
        Object.values(r.pages).every((h) => typeof h === 'string'),
    )
  )
    throw new Error('記録の JSON の形が違います');
  return rec;
}

/**
 * 本文の記録のブロックを差し替える。無ければ足す。
 * 足す場所は、本文の最後の水平線（使ったモデルの箇条書きの前）の前。その前に「Generated with」の行があれば、さらにその前
 */
export function replaceBlock(body: string, block: string): string {
  const i = body.indexOf(BEGIN);
  if (i >= 0) {
    const j = body.indexOf(END, i);
    if (j < 0) throw new Error(`記録のブロックの終わり（${END}）がありません`);
    return body.slice(0, i) + block + body.slice(j + END.length);
  }
  const lines = body.split('\n');
  let at = lines.length;
  for (let k = lines.length - 1; k >= 0; k--)
    if (/^ {0,3}(-[ \t]*){3,}$/.test(lines[k])) {
      at = k;
      break;
    }
  if (at < lines.length) {
    let k = at - 1;
    while (k >= 0 && lines[k].trim() === '') k--;
    if (k >= 0 && /Generated with/.test(lines[k])) at = k;
  }
  const head = lines.slice(0, at).join('\n').replace(/\s*$/, '');
  const tail = lines.slice(at).join('\n');
  return `${head ? `${head}\n\n` : ''}${block}\n${tail ? `\n${tail}` : ''}`;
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
