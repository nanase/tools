/**
 * 全ページの計算後スタイルと矩形を記録し、前後で比べる。CSS を組み直す前に記録しておき、組み直した後に比べる。
 * 使い方は DEVELOPMENT.md の「計算後スタイルの記録」
 *
 *   bun run build && bun run style save <保存先> [ページ…]   dist を開いて記録する。保存先は空か、まだないフォルダ
 *   bun run build && bun run style <保存先> [ページ…]        もう一度記録して、保存先と比べる
 *     --par 4      同時に開くページの数
 *     --lines 40   差のあるページごとに出す行数
 *     --out <dir>  比べたときの記録も残す（次の基準に使える）
 *     --unused     ページ名を渡したときも、使われなかった規則の一覧を出す
 *
 * 組み合わせは、幅 2 つ（スマホ 412 × 915 px・PC 1280 × 900 px）× 配色 3 つ（明・暗・自動）の 6 つ。ページごとに 6 回開く。
 * - 明: 配色を明に固定し、端末の設定は暗にする（固定が端末の設定に勝つことを見る）
 * - 暗: 配色を暗に固定し、OS の設定は明にする（[data-theme=dark] の規則だけが適用される）
 * - 自動: 固定せず、OS の設定を暗にする（@media (prefers-color-scheme: dark) の規則だけが適用される）
 * ページを開いてから揺れを除く仕組みは scripts/behavior.ts と同じ（scripts/page-driver.ts）
 *
 * 記録するのは、head の外の全要素の計算後スタイル（PROPS）と矩形（文書の左上からの位置と大きさ）、
 * content のある ::before・::after のスタイル、文書の大きさ。要素は、html からの道筋（タグ名と親の子の中での順）で
 * 突き合わせる。クラス名やid は突き合わせに使わない（クラス名の付け替えは差にならない）。
 * 記録しないもの: :hover・:focus など操作で変わる状態、transition（止めてある）、::placeholder などの疑似要素、
 * 560〜999 px の幅
 *
 * 記録と同時に、CDP の RuleUsageTracking で CSS の規則が使われたかを集め、全ページで 1 度も使われなかった規則を
 * 保存先の unused.txt に書く（ページ名を渡したときは --unused を付けたときだけ。--out なしなら標準出力へ出す。
 * 記録できないページがあったときは作らない）
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { launchLayoutBrowsers, layoutQueueFailures, runLayoutQueue } from './layout-browsers';
import { failUsage, needEmptyDir, takeFlag, takeOpt } from './lib/cli';
import { endIfArgsOnly } from './lib/heavy-lock';
import { pageSlug } from './lib/page-names';
import { allPages, type Browser, DIST, launchBrowser, openPage, serveDist, type Viewport } from './page-driver';
import { diffRec, group } from './style-diff';
import { collectStyles, type StyleRec } from './style-page';
import { readSrc, type Usage, unusedReport } from './style-usage';

/** 記録するプロパティ。見た目と配置に影響するもの。transition は止めてあるので含めない */
const PROPS = [
  // 配置
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'float',
  'clear',
  'z-index',
  'box-sizing',
  'margin',
  'padding',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'aspect-ratio',
  'overflow-x',
  'overflow-y',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'order',
  'align-items',
  'align-self',
  'align-content',
  'justify-content',
  'justify-items',
  'justify-self',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-template-areas',
  'grid-auto-flow',
  'grid-auto-columns',
  'grid-auto-rows',
  'grid-area',
  'table-layout',
  'border-collapse',
  'border-spacing',
  // 枠線と背景
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'outline',
  'outline-offset',
  'background-color',
  'background-image',
  'background-position',
  'background-size',
  'background-repeat',
  'background-clip',
  'box-shadow',
  'opacity',
  'visibility',
  'filter',
  'backdrop-filter',
  'mix-blend-mode',
  'isolation',
  'transform',
  'transform-origin',
  'clip-path',
  'mask-image',
  'object-fit',
  'object-position',
  // 文字
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'font-variant-numeric',
  'font-variant-caps',
  'font-feature-settings',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-indent',
  'text-decoration',
  'text-underline-offset',
  'text-transform',
  'text-overflow',
  'text-shadow',
  'white-space',
  'word-break',
  'overflow-wrap',
  'vertical-align',
  'writing-mode',
  'direction',
  'list-style-type',
  'list-style-position',
  // 操作
  'cursor',
  'pointer-events',
  'user-select',
  'touch-action',
  'appearance',
  'accent-color',
  'color-scheme',
  'caret-color',
  'resize',
  'scrollbar-width',
  'scrollbar-color',
  'scroll-behavior',
  'overscroll-behavior',
  '-webkit-tap-highlight-color',
  // 動き（止めてあるが、どの動きを付けたかは見る）
  'animation-name',
  'animation-duration',
  'animation-delay',
  'animation-iteration-count',
  'animation-timing-function',
  'animation-direction',
  'animation-fill-mode',
  // SVG
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'vector-effect',
  'text-anchor',
  'dominant-baseline',
  'paint-order',
  'stop-color',
  'stop-opacity',
  'marker-start',
  'marker-mid',
  'marker-end',
  'shape-rendering',
];

/** 組み合わせ */
interface Combo {
  id: string;
  viewport: Viewport;
  /** 配色の固定（localStorage の theme）。null は端末に合わせる */
  theme: 'light' | 'dark' | null;
  /** 端末の配色 */
  scheme: 'light' | 'dark';
}
const PHONE: Viewport = { width: 412, height: 915, mobile: true };
const PC: Viewport = { width: 1280, height: 900, mobile: false };
const COMBOS: Combo[] = [];
for (const [wid, viewport] of [
  ['phone', PHONE],
  ['pc', PC],
] as const)
  for (const [tid, theme, scheme] of [
    ['light', 'light', 'dark'],
    ['dark', 'dark', 'light'],
    ['auto', null, 'dark'],
  ] as const)
    COMBOS.push({ id: `${wid}-${tid}`, viewport, theme, scheme });

/** 2 回続けて記録しても一致しないページと、その理由。ページ名を渡したときだけ記録する */
const UNSTABLE: Record<string, string> = {};

/** 保存先の meta.json */
interface Meta {
  props: string[];
  combos: string[];
  /** 組み合わせごとの窓の幅と高さ */
  viewports: Record<string, [number, number]>;
  /** 記録の形。変えたら上げる（古い基準は使えない）。4 でスマホの幅を 390 × 844 から 412 × 915 にした */
  format: number;
}

/* ---------- 引数 ---------- */
function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run style save <保存先> [ページ…]\n  bun run style <保存先> [ページ…] [--par N] [--lines N] [--out <dir>] [--unused]',
    msg,
  );
}
const args = process.argv.slice(2);
const opt = (k: string) => takeOpt(args, k, usage);
const par = Number(opt('--par') ?? 4),
  maxLines = Number(opt('--lines') ?? 40),
  outOpt = opt('--out');
if (!Number.isInteger(par) || par < 1) usage('--par には 1 以上の整数を渡してください');
if (!Number.isInteger(maxLines) || maxLines < 1) usage('--lines には 1 以上の整数を渡してください');
const forceUnused = takeFlag(args, '--unused');
const saving = args[0] === 'save';
if (saving) args.shift();
const dirArg = args.shift();
if (!dirArg) usage();
const dir = resolve(dirArg);
/** ページの記録のファイル名 */
const fileOf = (page: string): string => `${pageSlug(page)}.json.gz`;
const all = allPages();
for (const p of args) if (!all.includes(p)) usage(`${p} というページはありません`);
if (!existsSync(join(DIST, 'index.html'))) usage('dist がありません。先に bun run build を打ってください');

const metaNow: Meta = {
  props: PROPS,
  combos: COMBOS.map((c) => c.id),
  viewports: Object.fromEntries(COMBOS.map((c) => [c.id, [c.viewport.width, c.viewport.height]])),
  format: 4,
};
let saved: string[] = [];
if (saving) {
  needEmptyDir(dir, usage);
} else {
  const f = join(dir, 'meta.json');
  if (!existsSync(f)) usage(`記録がありません: ${f}`);
  const meta = JSON.parse(readFileSync(f, 'utf8')) as Meta;
  if (meta.format !== metaNow.format)
    usage(
      `保存先の記録の形の版が ${meta.format} で、今のスクリプトは ${metaNow.format} です（窓の大きさなどが違います）。比べる前に、今のスクリプトで記録し直してください`,
    );
  if (JSON.stringify(meta) !== JSON.stringify(metaNow))
    usage(
      '保存先の記録とプロパティ・組み合わせ・記録の形のどれかが違います。比べる前に、今のスクリプトで記録し直してください',
    );
  const files = new Set(readdirSync(dir));
  saved = all.filter((p) => files.has(fileOf(p)));
  for (const p of args) if (!saved.includes(p)) usage(`${p} の記録が保存先にありません`);
  if (outOpt && resolve(outOpt) === dir) usage('--out には保存先と別のフォルダを渡してください');
}
const pages = args.length
  ? args
  : (saving ? all : all.filter((p) => saved.includes(p))).filter((p) => !(p in UNSTABLE));

endIfArgsOnly();

const srv = await serveDist(par);
const browsers = await launchLayoutBrowsers(Math.min(par, pages.length), () => launchBrowser('style'), srv.close);

/* ---------- 1 回開いて記録する ---------- */
/** 規則の使われ方を全ページで集める。キーは styleSheetKey */
const usageAll: Usage = { sheets: new Map() };

/** CDP の styleSheetAdded の header */
interface SheetHeader {
  styleSheetId: string;
  sourceURL: string;
  /** <style> の中身か（同じページの <style> はどれも sourceURL がページの URL になる） */
  isInline: boolean;
  startLine: number;
  startColumn: number;
}

async function visit(
  page: string,
  c: Combo,
  origin: string,
  browser: Browser,
): Promise<{ rec: StyleRec; errors: string[] }> {
  const headers = new Map<string, SheetHeader>();
  return openPage(
    browser,
    {
      page,
      origin,
      viewport: c.viewport,
      scheme: c.scheme,
      theme: c.theme,
      storage: null,
      audio: false,
      setup: async ({ s, listen }) => {
        listen((method, p) => {
          if (method === 'CSS.styleSheetAdded') {
            const h = (p as { header: SheetHeader }).header;
            headers.set(h.styleSheetId, h);
          }
        });
        await s('DOM.enable');
        await s('CSS.enable');
        await s('CSS.startRuleUsageTracking');
      },
    },
    async ({ run, s, errors }) => {
      const rec = await run<StyleRec>(`(${collectStyles})(${JSON.stringify(PROPS)})`);
      const { ruleUsage } = (await s('CSS.stopRuleUsageTracking')) as {
        ruleUsage: { styleSheetId: string; startOffset: number; endOffset: number; used: boolean }[];
      };
      const keyOf = (h: SheetHeader) =>
        h.sourceURL && !h.isInline ? new URL(h.sourceURL).pathname : `${page}:inline:${h.startLine}:${h.startColumn}`;
      for (const u of ruleUsage) {
        const h = headers.get(u.styleSheetId);
        if (!h) continue;
        const key = keyOf(h);
        let sheet = usageAll.sheets.get(key);
        if (!sheet) {
          const { text } = (await s('CSS.getStyleSheetText', { styleSheetId: u.styleSheetId })) as { text: string };
          sheet = { text, used: new Set() };
          usageAll.sheets.set(key, sheet);
        }
        if (u.used) sheet.used.add(u.startOffset);
      }
      return { rec, errors: [...errors] };
    },
  );
}

/** 1 ページの全組み合わせを記録する */
async function record(
  page: string,
  origin: string,
  browser: Browser,
): Promise<{ recs: Record<string, StyleRec>; ms: number }> {
  const t0 = Date.now();
  const recs: Record<string, StyleRec> = {};
  /*
   * 開いたばかりのレンダラでは、そのページの 1 回目だけ寸法が違うことがある（フォントなどの用意ができる前に
   * ページが寸法を測ると起きる）。捨てるつもりで 1 回開いて、用意を済ませてから記録する
   */
  await visit(page, COMBOS[0] as Combo, origin, browser);
  for (const c of COMBOS) {
    const v = await visit(page, c, origin, browser);
    if (v.errors.length) console.log(`  ${page} ${c.id} のエラー: ${v.errors[0]?.slice(0, 200)}`);
    recs[c.id] = v.rec;
  }
  return { recs, ms: Date.now() - t0 };
}

const readRecs = (f: string) => JSON.parse(gunzipSync(readFileSync(f)).toString('utf8')) as Record<string, StyleRec>;

/* ---------- 記録して、保存するか比べる ---------- */
const outDir = saving ? dir : outOpt ? resolve(outOpt) : null;
if (outDir) mkdirSync(outDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'style-'));
/* Ctrl+C では scripts/headless.ts が process.exit を呼び、下の finally が走らない */
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const times: [string, number][] = [];
const bytes: [string, number][] = [];
/** 全ページを通した変化の集計 */
const total = new Map<string, { n: number; pages: Set<string> }>();
let same = 0,
  changed = 0,
  failed = 0;
/** 1 回目に差があり、記録し直したら一致したページ */
const swayed: string[] = [];
const started = Date.now();
const queue = [...pages];
try {
  const outcome = await runLayoutQueue(queue, browsers, async (page, w) => {
    const browser = browsers[w] as Browser;
    const r = await record(page, srv.origins[w] as string, browser).catch((e: unknown) => {
      console.log(`── 記録できません ${page}: ${String(e).slice(0, 300)}`);
      failed++;
      return null;
    });
    if (!r) return;
    times.push([page, r.ms]);
    const gz = gzipSync(JSON.stringify(r.recs));
    bytes.push([page, gz.length]);
    if (outDir) writeFileSync(join(outDir, fileOf(page)), gz);
    if (saving) {
      console.log(`${page}  ${(r.ms / 1000).toFixed(1)} 秒  ${(gz.length / 1024).toFixed(0)} KB`);
      return;
    }
    const before = readRecs(join(dir, fileOf(page)));
    /** 組み合わせごとの変化 */
    const compare = (recs: Record<string, StyleRec>) =>
      COMBOS.map((c) => ({
        id: c.id,
        ch: diffRec(PROPS, before[c.id] as StyleRec, recs[c.id] as StyleRec),
      })).filter((x) => x.ch.length);
    let found = compare(r.recs),
      sec = r.ms;
    /*
     * ページを開いた直後の寸法が、たまに食い違うページがある（organ の main の margin など）。
     * 差があれば 1 度だけ記録し直し、2 回目で一致すれば揺れとして数える。2 回とも差があれば、2 回目の差を出す
     */
    if (found.length) {
      const again = await record(page, srv.origins[w] as string, browser).catch((e: unknown) => {
        console.log(`  ${page} の記録し直しに失敗: ${String(e).slice(0, 200)}`);
        return null;
      });
      if (again) {
        sec += again.ms;
        const second = compare(again.recs);
        if (!second.length) swayed.push(`${page}（${found.map((x) => x.id).join('・')}）`);
        found = second;
      }
    }
    if (!found.length) {
      same++;
      console.log(`${page}  ${(sec / 1000).toFixed(1)} 秒  一致`);
      return;
    }
    const lines: string[] = [];
    const diffs = found.length;
    for (const { id, ch } of found) {
      lines.push(`  [${id}] 要素 ${ch.length} 件の変化`);
      for (const g of group(ch)) {
        lines.push(`    ×${g.n} ${g.key}   例: ${g.samples.join(' | ')}`);
        const tt = total.get(g.key) ?? { n: 0, pages: new Set<string>() };
        tt.n += g.n;
        tt.pages.add(page);
        total.set(g.key, tt);
      }
    }
    changed++;
    console.log(`── 差分 ${page}  ${(sec / 1000).toFixed(1)} 秒  ${COMBOS.length} 組中 ${diffs} 組`);
    for (const l of lines.slice(0, maxLines)) console.log(l.length > 400 ? `${l.slice(0, 400)} …` : l);
    if (lines.length > maxLines) console.log(`  … 残り ${lines.length - maxLines} 行（--lines で増やせます）`);
  });
  for (const message of layoutQueueFailures(outcome)) {
    console.log(`── 記録できません ${message}`);
    failed++;
  }
} finally {
  await Promise.allSettled(browsers.map((b) => b.stop()));
  srv.close();
  rmSync(tmp, { recursive: true, force: true });
}
if (saving) writeFileSync(join(dir, 'meta.json'), `${JSON.stringify(metaNow)}\n`);
times.sort((a, b) => b[1] - a[1]);
const sum = bytes.reduce((s, [, n]) => s + n, 0);
console.log(
  `\n${pages.length} ページ × ${COMBOS.length} 組 ${((Date.now() - started) / 1000).toFixed(0)} 秒（同時に ${par}）。` +
    `遅い順: ${times
      .slice(0, 5)
      .map(([p, ms]) => `${p} ${(ms / 1000).toFixed(1)} 秒`)
      .join('、')}。記録の大きさ ${(sum / 1024 / 1024).toFixed(1)} MB（gzip）`,
);
if (total.size) {
  console.log('\n変化の種類（要素数の多い順、上位 15）');
  for (const [k, t] of [...total].sort((a, b) => b[1].n - a[1].n).slice(0, 15))
    console.log(`  ×${t.n}（${t.pages.size} ページ）${k}`);
}
if (!args.length) {
  for (const [p, why] of Object.entries(UNSTABLE))
    console.log(`記録しないページ ${p}: ${why}（名前を渡せば記録します）`);
  const fresh = saving ? [] : all.filter((p) => !saved.includes(p) && !(p in UNSTABLE));
  if (fresh.length) console.log(`基準の記録にないので比べていないページ: ${fresh.join(' ')}`);
}
if ((!args.length || forceUnused) && !failed) {
  const rep = unusedReport(usageAll, readSrc(fileURLToPath(new URL('../src/', import.meta.url))), args.length > 0);
  if (outDir) writeFileSync(join(outDir, 'unused.txt'), rep.text);
  console.log(
    `\nどのページでも使われなかった CSS の規則 ${rep.count} 件${outDir ? `（${join(outDir, 'unused.txt')}）` : ''}`,
  );
  if (!outDir) console.log(rep.text);
}
if (saving) {
  console.log(
    `記録 ${pages.length - failed} ページを ${dir} へ保存しました${failed ? `（記録できないページ ${failed}）` : ''}`,
  );
  process.exit(failed ? 1 : 0);
}
if (swayed.length) console.log(`1 回目に差があり、記録し直すと一致したページ（揺れ）: ${swayed.join(' ')}`);
console.log(`一致 ${same}、差分 ${changed}、記録できない ${failed}`);
process.exit(changed || failed ? 1 : 0);
