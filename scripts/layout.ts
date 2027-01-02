/**
 * 全ページを開き、崩れ（はみ出し・重なり・文字の切れ・見えない要素）を探す。前後を比べず、どのバージョンでも成り立つ条件で判定する。
 * 使い方は DEVELOPMENT.md の「レイアウト崩れの検査」
 *
 *   bun run build && bun run layout [ページ…]
 *     --width 412t,1000,1280   幅（t はスマホとしてタッチを有効にする）。既定を置き換える
 *     --add-width 719,720      既定の幅に足す（@media の境目の前後など）
 *     --scheme light           配色（light・dark・auto）。既定は light
 *     --state 既定,a,b,メニュー  調べる状態。既定は 4 つとも
 *     --par 4                  同時に開くページの数
 *     --json <file>            崩れを JSON で書く（- なら標準出力へ。そのときの経過は標準エラーへ出す）
 *     --draw                   すべて描画する
 *     --compare-draw           描画する回と省く回の記録を比べる
 *     --shots <dir>            崩れの箇所を囲んだスクリーンショットを書く。作業ツリーの外のフォルダ
 *
 * 状態
 * - 既定: 開いた直後
 * - a・b: scripts/behavior.ts と同じ。数値の行と選択肢を動かした設定を読み込みの前に書いて開き直す
 *   （設定は scripts/behavior.ts と同じ幅 1280 で開いて作る）
 * - メニュー: 既定とは別に開いた回で、上部のメニューを開き、メニューの中だけを調べて閉じる
 *   既定・a・b はメニューの中を見ず、メニューが閉じていることだけを見る。メニューを開いた跡（読み込んだ図柄・フォーカスなど）を
 *   既定の回に残さないので、既定・a・b とメニューを分けて流しても、まとめて流したときと同じ結果になる
 * ページに無い状態（メニューのボタンが無いなど）は飛ばして名前を出す。どの状態も調べられなければ失敗とする。
 * Chrome は環境変数 CHROME で指せる
 * 崩れを見つけた組み合わせは開き直し、2 回とも出たものだけを数える（1 回目だけのものは揺れとして名前を出す）。
 * ページを開いてから揺れを除く仕組みは scripts/behavior.ts と同じ（scripts/page-driver.ts）
 */
import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveExpr } from './behavior-page';
import { chromeBin } from './headless';
import { ALLOW, type Allow } from './layout-allow';
import { launchLayoutBrowsers, layoutQueueFailures, runLayoutQueue } from './layout-browsers';
import { DrawReadback, drawReadReasons, recheckWithDraw, shouldSkipDraw, withDrawFallback } from './layout-draw';
import { type CheckCfg, checkLayout, expandAll, type Found, type Kind, markRects, menuShown } from './layout-page';
import { SKIP_DRAW } from './layout-skip-draw';
import { failUsage, inside, takeFlag, takeOpt } from './lib/cli';
import { git } from './lib/git-tree';
import { pageSlug } from './lib/page-names';
import { addTimes, readTimes, slowestFirst } from './lib/page-times';
import {
  allPages,
  type Browser,
  DIST,
  launchBrowser,
  type OpenOpts,
  openPage,
  type PageHandle,
  serveDist,
} from './page-driver';

/** これを超えたら崩れとみなす [px] */
const TOL = 1;
/** 共通の部品の根。ページの CSS が当たっていないかを見る */
const SHARED = ['.rail', '.foot'];
/**
 * 既定・a・b で閉じている部品。中は「メニュー」の状態で見て、既定・a・b では閉じていることだけを見る。
 * 中だけに影響する変更（メニューの図柄など）では、既定・a・b を調べ直さずに済む（scripts/local-checks-scope.ts の MENU_ROOTS）
 */
const CLOSED = ['#menu'];
/**
 * 開くたびに専用の Chrome を起動するページ。ほかのページは 1 つの Chrome を共有する。
 * 同じ Chrome で続けて開くと、後の回だけが何倍も遅くなるページがある（前の回の描画が残るためと見ているが、確かめていない）。
 * 足す前に、続けて開いたときと単独で開いたときの時間と結果を比べる。layout-times.json の時間だけでは決めない
 * （前に開いたページの影響で遅くなったページも、時間が長く出る）
 */
const OWN_CHROME: ReadonlySet<string> = new Set(['lens']);
/** 畳んだところを開いてから調べるまでの仮想時間 [ms] */
const EXPAND_MS = 600;
/** メニューを開いてから調べるまでの仮想時間 [ms] */
const MENU_MS = 400;
/** スクリーンショットを撮るのを待つ実時間の上限 [ms]（ページの下の方を撮ると返らないことがある） */
const SHOT_MS = 30000;
/** 1 回の撮影（1 つの組み合わせ・状態で、畳んだところを開く前か後）で撮るスクリーンショットの数の上限 */
const SHOTS_MAX = 8;
/** 1 枚の高さの上限 [px] */
const SHOT_H = 4000;
const KIND_JA: Record<Kind, string> = {
  'page-overflow': '文書の横のはみ出し',
  'frame-overflow': '枠からのはみ出し',
  overlap: '操作する要素の重なり',
  'text-clip': '文字の切れ',
  invisible: '見えない',
  'shared-style': '共通の部品にページの CSS が当たる',
};
const KIND_COLOR: Record<Kind, string> = {
  'page-overflow': '#d0021b',
  'frame-overflow': '#e8590c',
  overlap: '#7048e8',
  'text-clip': '#0b7285',
  invisible: '#c2255c',
  'shared-style': '#2b8a3e',
};
const SIDE_JA: Record<string, string> = {
  left: '左',
  right: '右',
  top: '上',
  bottom: '下',
  width: '幅',
  height: '高さ',
};

/** 幅 */
interface Width {
  /** 引数での名前（412t・1000 など） */
  id: string;
  width: number;
  height: number;
  /** スマホとして開く（タッチを有効にする） */
  mobile: boolean;
}
/** 配色。scripts/style.ts の 3 つと同じ */
const SCHEMES = {
  light: { theme: 'light', scheme: 'dark' },
  dark: { theme: 'dark', scheme: 'light' },
  auto: { theme: null, scheme: 'dark' },
} as const;
type SchemeId = keyof typeof SCHEMES;
const STATES = ['既定', 'a', 'b', 'メニュー'] as const;
type StateId = (typeof STATES)[number];

/** 1 回開いて調べる間の実時間の内訳 [ms] */
const PHASES = ['launch', 'load', 'settle', 'check', 'clock', 'other'] as const;
type Phase = (typeof PHASES)[number];
type Phases = Record<Phase, number>;
const PHASE_JA: Record<Phase, string> = {
  launch: '起動と終了',
  load: '読み込み',
  settle: '開いた直後',
  check: '調べる',
  clock: '時計',
  other: 'そのほか',
};
const noPhases = (): Phases => ({ launch: 0, load: 0, settle: 0, check: 0, clock: 0, other: 0 });

/* ---------- 引数 ---------- */
function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run layout [ページ…] [--width 412t,1000,1280] [--add-width 719,720] [--scheme light,dark,auto]\n' +
      '    [--state 既定,a,b,メニュー] [--par N] [--json <file>|-] [--shots <dir>] [--draw] [--compare-draw]',
    msg,
  );
}
const args = process.argv.slice(2);
const draw = takeFlag(args, '--draw');
const compareDraw = takeFlag(args, '--compare-draw');
/** 値が次のオプション（--…）なら、値を書き忘れたとみなす */
const opt = (k: string) => {
  const v = takeOpt(args, k, usage);
  if (v?.startsWith('--')) usage(`${k} の値がありません`);
  return v;
};
/** カンマで区切った値。空の項目は誤りとし、重なりは 1 つにする */
const list = (k: string) => {
  const v = opt(k);
  if (v === undefined) return undefined;
  const xs = v.split(',');
  if (xs.some((x) => !x)) usage(`${k} の値 ${v} に空の項目があります`);
  return [...new Set(xs)];
};
const parseWidth = (s: string): Width => {
  const m = /^(\d+)(t?)$/.exec(s);
  if (!m) usage(`幅 ${s} が読めません（412t や 1000 の形で渡してください）`);
  const width = Number(m[1]),
    mobile = m[2] === 't';
  if (width < 200 || width > 4000) usage(`幅 ${s} は 200〜4000 にしてください`);
  return { id: s, width, height: mobile ? 915 : 900, mobile };
};
const DEFAULT_WIDTHS = ['412t', '1000', '1280'];
const widthArg = list('--width'),
  addWidth = list('--add-width');
const widths = [...new Set([...(widthArg ?? DEFAULT_WIDTHS), ...(addWidth ?? [])])].map(parseWidth);
const schemeArg = list('--scheme');
const schemes = (schemeArg ?? ['light']) as SchemeId[];
for (const s of schemes) if (!Object.hasOwn(SCHEMES, s)) usage(`配色 ${s} はありません（light・dark・auto）`);
const stateArg = list('--state');
const states = (stateArg ?? [...STATES]) as StateId[];
for (const s of states) if (!STATES.includes(s)) usage(`状態 ${s} はありません（${STATES.join('・')}）`);
const par = Number(opt('--par') ?? 4);
if (!Number.isInteger(par) || par < 1) usage('--par には 1 以上の整数を渡してください');
const jsonOut = opt('--json'),
  shotsOpt = opt('--shots');
const ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const shotsDir = shotsOpt ? resolve(shotsOpt) : null;
if (shotsDir && inside(ROOT, shotsDir)) usage('--shots には作業ツリーの外のフォルダを渡してください');
for (const a of args) if (a.startsWith('--')) usage(`${a} というオプションはありません`);
const all = allPages();
for (const p of args) if (!all.includes(p)) usage(`${p} というページはありません`);
if (!existsSync(join(DIST, 'index.html'))) usage('dist がありません。先に bun run build を打ってください');
const pages = args.length ? args : all;
/** 経過を出す先。JSON を標準出力へ出すときは標準エラー */
const log = jsonOut === '-' ? (s: string) => console.error(s) : (s: string) => console.log(s);

interface Combo {
  id: string;
  w: Width;
  schemeId: SchemeId;
}
const combos: Combo[] = widths.flatMap((w) => schemes.map((s) => ({ id: `${w.id}-${s}`, w, schemeId: s })));

/* ---------- 1 回開いて調べる ---------- */
/** 出力する崩れ 1 件 */
interface Violation extends Found {
  page: string;
  combo: string;
  width: number;
  height: number;
  touch: boolean;
  scheme: SchemeId;
  state: StateId;
  /** 同じ組み合わせ・状態だけを調べ直すコマンド */
  command: string;
  /** スクリーンショットのファイル名 */
  shot?: string;
}

const keyOf = (f: Found) => `${f.kind}|${f.el.path}|${f.other?.path ?? ''}`;

/** ページと幅に当たる許可リスト（CheckCfg に渡す形）と、ALLOW の中の位置 */
function allowFor(page: string, width: number): { cfg: CheckCfg['allow']; index: number[] } {
  const index: number[] = [];
  const cfg: CheckCfg['allow'] = [];
  ALLOW.forEach((a, i) => {
    if (a.page !== '*' && a.page !== page) return;
    if (a.widths && !a.widths.includes(width)) return;
    index.push(i);
    cfg.push({ kind: a.kind ?? null, selector: a.selector, pair: a.pair ?? null });
  });
  return { cfg, index };
}

/*
 * 対象は Chrome だけ。scripts/headless.ts の browserBin() は Edge を先に探し、BROWSER が Edge を指すこともあるので、
 * Chrome を探して渡す。環境変数 CHROME で場所を指せる
 */
const chrome = process.env.CHROME ? resolve(process.env.CHROME) : chromeBin();
if (!chrome || !existsSync(chrome))
  usage('Chrome が見つかりません。環境変数 CHROME で Chrome の実行ファイルを指してください');
const srv = await serveDist(par);
/** 全体の所要時間の始まり。Chrome の起動も含める */
const started = Date.now();
/** 窓ごとに Chrome を起動する。専用の Chrome で開くページだけなら起動しない */
const windowCount = Math.min(par, pages.length);
const browsers: (Browser | null)[] = pages.every((p) => OWN_CHROME.has(p))
  ? Array.from({ length: windowCount }, () => null)
  : await launchLayoutBrowsers(windowCount, () => launchBrowser('layout', chrome), srv.close);

/** a・b の設定を作るときの開き方。scripts/behavior.ts と同じ */
const DERIVE_COMBO: Combo = {
  id: 'derive',
  w: { id: '1280', width: 1280, height: 900, mobile: false },
  /* 使わない。配色は visit() で scripts/behavior.ts に合わせる */
  schemeId: 'light',
};

interface VisitOpts {
  page: string;
  origin: string;
  browser: Browser | null;
  combo: Combo;
  storage: string | null;
  /** 調べる状態。既定・メニュー・a・b のどれか 1 つ */
  check: StateId[];
  /** a・b の設定を作るだけで、調べない */
  derive: boolean;
  skipDraw?: boolean;
  snapshots?: unknown[];
  /** 前の回で見つけた崩れ。渡したときは、この回とどちらにもあるものだけを撮る */
  shoot?: Map<StateId, Set<string>>;
}
interface VisitResult {
  found: Map<StateId, Found[]>;
  /** 調べなかった状態と理由 */
  skipped: Map<StateId, string>;
  /** 調べようとして失敗した状態と理由（ほかの状態の結果は残す） */
  failed: Map<StateId, string>;
  derived?: [string | null, string | null];
  shots: Map<StateId, Map<string, string>>;
  /** ページが出した例外とコンソールのエラー */
  errors: string[];
}

async function runChecks(
  h: PageHandle,
  page: string,
  width: number,
  scope: string | null,
  shared: string[],
  closed: string[] = [],
): Promise<Found[]> {
  const cfg: CheckCfg = { tol: TOL, scope, shared, closed, allow: allowFor(page, width).cfg };
  return h.run<Found[]>(`(${checkLayout})(${JSON.stringify(cfg)})`);
}

/** 崩れの箇所を囲んで撮る。戻り値は崩れのキーからファイル名。撮れなくても崩れの判定には響かせない */
async function shoot(h: PageHandle, name: string, fs: Found[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!shotsDir || !fs.length) return out;
  const marks = fs.flatMap((f, i) => [
    { r: f.el.rect, color: KIND_COLOR[f.kind], label: `${i + 1} ${KIND_JA[f.kind]}` },
    ...(f.other ? [{ r: f.other.rect, color: '#868e96', label: `${i + 1} 相手` }] : []),
  ]);
  try {
    mkdirSync(shotsDir, { recursive: true });
    await h.run(`(${markRects})(${JSON.stringify(marks)})`);
    const [docW, docH] = await h.run<[number, number]>(
      '[document.documentElement.scrollWidth, document.documentElement.scrollHeight]',
    );
    /*
     * 崩れごとに周りを切り出す。相手と合わせて SHOT_H より高ければ要素だけにし、それでも高ければ要素の上端から撮る。
     * 重なる切り出しは、まとめても高さが SHOT_H を超えなければまとめる
     */
    const PAD = 60;
    type Clip = { x0: number; y0: number; x1: number; y1: number; keys: string[] };
    const clips: Clip[] = [];
    for (const f of fs) {
      const all = [f.el.rect, ...(f.other ? [f.other.rect] : [])];
      const tall = Math.max(...all.map((r) => r[1] + r[3])) - Math.min(...all.map((r) => r[1])) + 2 * PAD > SHOT_H;
      const rs = tall ? [f.el.rect] : all;
      let c: Clip = {
        x0: Math.min(...rs.map((r) => r[0])) - PAD,
        y0: Math.min(...rs.map((r) => r[1])) - PAD,
        x1: Math.max(...rs.map((r) => r[0] + r[2])) + PAD,
        y1: Math.max(...rs.map((r) => r[1] + r[3])) + PAD,
        keys: [keyOf(f)],
      };
      for (let i = clips.length - 1; i >= 0; i--) {
        const d = clips[i] as Clip;
        const overlaps = d.x0 < c.x1 && c.x0 < d.x1 && d.y0 < c.y1 && c.y0 < d.y1;
        if (!overlaps || Math.max(c.y1, d.y1) - Math.min(c.y0, d.y0) > SHOT_H) continue;
        c = {
          x0: Math.min(c.x0, d.x0),
          y0: Math.min(c.y0, d.y0),
          x1: Math.max(c.x1, d.x1),
          y1: Math.max(c.y1, d.y1),
          keys: [...d.keys, ...c.keys],
        };
        clips.splice(i, 1);
      }
      clips.push(c);
    }
    /* 仮想時間を止めたままだと撮影が返らないことがある（scripts/page-driver.ts の利用の癖） */
    await h.s('Emulation.setVirtualTimePolicy', { policy: 'advance' });
    let n = 0;
    for (const c of clips) {
      if (n >= SHOTS_MAX) break;
      const x = Math.max(0, c.x0),
        y = Math.max(0, c.y0),
        w = Math.min(docW, c.x1) - x,
        ht = Math.min(docH, c.y1, y + SHOT_H) - y;
      if (w <= 0 || ht <= 0) continue;
      n++;
      const file = `${name}-${n}.png`;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const r = (await Promise.race([
        h.s('Page.captureScreenshot', {
          format: 'png',
          clip: { x, y, width: w, height: ht, scale: 1 },
          captureBeyondViewport: true,
        }),
        new Promise<'timeout'>((ok) => {
          timer = setTimeout(() => ok('timeout'), SHOT_MS);
        }),
      ])
        .catch((e: unknown) => {
          log(`  ${file} を撮れませんでした: ${String(e).slice(0, 200)}`);
          return null;
        })
        .finally(() => clearTimeout(timer))) as { data?: string } | 'timeout' | null;
      if (r === 'timeout') log(`  ${file} を撮れませんでした（${SHOT_MS / 1000} 秒で返りません）`);
      if (!r || r === 'timeout' || !r.data) continue;
      /* 作業ツリーの中を指すリンクを置かれていても、たどって書かない */
      const path = join(shotsDir, file);
      if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
        log(`  ${file} がリンクなので書きません`);
        continue;
      }
      writeFileSync(path, Buffer.from(r.data, 'base64'));
      for (const k of c.keys) out.set(k, file);
    }
  } catch (e) {
    log(`  ${name} を撮れませんでした: ${String(e).slice(0, 200)}`);
  } finally {
    /* マークを消し、仮想時間を止め直す（このあと調べ直すことがある） */
    await h.run(`document.querySelector('[data-layout-marks]')?.remove()`).catch(() => undefined);
    await h.s('Emulation.setVirtualTimePolicy', { policy: 'pause' }).catch(() => undefined);
  }
  return out;
}

/** ページを開いて fn を呼ぶ。OWN_CHROME のページは専用の Chrome を起動し、終わったら止める。その時間は launch に数える */
async function openIn<T>(
  browser: Browser | null,
  o: OpenOpts,
  launchT: <R>(f: () => Promise<R>) => Promise<R>,
  fn: (h: PageHandle) => Promise<T>,
): Promise<T> {
  if (browser && !OWN_CHROME.has(o.page)) return openPage(browser, o, fn);
  const own = await launchT(() => launchBrowser('layout', chrome as string));
  try {
    return await openPage(own, o, fn);
  } finally {
    await launchT(() => own.stop());
  }
}

/** ph には実時間の内訳を足す。失敗した回でも、そこまでの分が残る（数えられなかった分は other） */
function visit(o: VisitOpts, ph: Phases): Promise<VisitResult> {
  /* a・b の設定を作る回は scripts/behavior.ts と同じく、端末の配色を明るくし、サイトの配色の設定は置かない */
  const sc = o.derive ? ({ scheme: 'light', theme: null } as const) : SCHEMES[o.combo.schemeId];
  const width = o.combo.w.width;
  const t0 = Date.now();
  /** 調べる・時計を進めるのにかかった実時間を数える */
  const timed =
    (k: Phase) =>
    async <R>(f: () => Promise<R>): Promise<R> => {
      const t = Date.now();
      try {
        return await f();
      } finally {
        ph[k] += Date.now() - t;
      }
    };
  const checkT = timed('check'),
    clockT = timed('clock');
  return openIn(
    o.browser,
    {
      page: o.page,
      origin: o.origin,
      viewport: { width, height: o.combo.w.height, mobile: o.combo.w.mobile },
      scheme: sc.scheme,
      theme: sc.theme,
      storage: o.storage,
      audio: false,
      skipWebGLDraw: o.skipDraw,
    },
    timed('launch'),
    async (h) => {
      ph.load = h.opened.load;
      ph.settle = h.opened.settle;
      const res: VisitResult = {
        found: new Map(),
        skipped: new Map(),
        failed: new Map(),
        shots: new Map(),
        errors: [],
      };
      const capture = async (stage: string) => {
        if (!o.snapshots) return;
        const elements = await h.run(`(() => Array.from(document.querySelectorAll('*')).map((e, i) => {
          const s = getComputedStyle(e), r = e.getBoundingClientRect();
          if (s.display === 'none' || s.visibility === 'hidden' || !r.width || !r.height) return null;
          return { i, tag: e.tagName, id: e.id, value: 'value' in e ? e.value : null,
            checked: 'checked' in e ? e.checked : null, rect: [r.x, r.y, r.width, r.height],
            text: Array.from(e.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join('') };
        }).filter(Boolean))()`);
        o.snapshots.push({ combo: o.combo.id, check: o.check, stage, elements });
      };
      const advance = (ms: number) => clockT(() => h.advance(ms));
      const guard = async () => {
        if (!o.skipDraw) return;
        const reads = await h.run<string[]>('Array.from(window.__layoutDrawReads ?? [])');
        const reasons = drawReadReasons(reads, h.errors);
        if (reasons.length) throw new DrawReadback(reasons);
      };
      /** 調べた結果を状態へ足し、求められていれば撮る（撮るのは調べた直後。後で開いたところで矩形が動くため） */
      const pick = async (st: StateId, fs: Found[], tag: string) => {
        res.found.set(st, [...(res.found.get(st) ?? []), ...fs]);
        const want = o.shoot?.get(st);
        if (!want) return;
        const both = fs.filter((f) => f.allowed === undefined && want.has(keyOf(f)));
        const shots = await shoot(h, `${pageSlug(o.page)}-${o.combo.id}-${st}${tag}`, both);
        res.shots.set(st, new Map([...(res.shots.get(st) ?? []), ...shots]));
      };
      if (o.derive) {
        const a = await h.run<string | null>(deriveExpr(o.page, h.key, -1, 1));
        await advance(100);
        const b = await h.run<string | null>(deriveExpr(o.page, h.key, 1, 2));
        res.derived = [a, b];
        o.snapshots?.push({ stage: 'derived', derived: res.derived, errors: h.errors });
        await guard();
        res.errors = [...h.errors];
        return res;
      }
      const main = o.check.find((s) => s !== 'メニュー');
      if (main) await capture('main');
      if (main) await pick(main, await checkT(() => runChecks(h, o.page, width, null, SHARED, CLOSED)), '');
      /*
       * メニューは既定とは別の回で、畳んだところを開かずに見る（開いて本文がはみ出すと、ビューポートが広がってメニューまで広がる）。
       * 既定の回では、メニューを開け閉めするのと同じだけ時間を進めてから畳んだところを開く。
       * 既定とメニューを同じ回で見ていたころと、畳んだところを開く時刻をそろえるため
       */
      if (o.check.includes('メニュー')) {
        const toggle = `(() => { const b = document.getElementById('menuBtn'); if (!b) return false; b.click(); return true })()`;
        if (await h.run<boolean>(toggle)) {
          await advance(MENU_MS);
          try {
            if (!(await h.run<boolean>(`(${menuShown})()`)))
              throw new Error('メニューのボタンを押しても、メニュー（#menu）が見えるように出ません');
            await capture('menu');
            await pick('メニュー', await checkT(() => runChecks(h, o.page, width, '#menu', ['#menu'])), '');
          } catch (e) {
            res.failed.set('メニュー', String(e).slice(0, 300));
          }
          await h.run(toggle);
          await advance(MENU_MS);
        } else res.skipped.set('メニュー', 'メニューのボタン（#menuBtn）がない');
      }
      if (main === '既定') await advance(MENU_MS * 2);
      if (main) {
        /* 畳んだところを開いて、もう一度調べる。開く前にもあったものは数えない */
        if (await h.run<number>(`(${expandAll})()`)) {
          await advance(EXPAND_MS);
          await capture('expanded');
          const seen = new Set((res.found.get(main) ?? []).map(keyOf));
          const more = (await checkT(() => runChecks(h, o.page, width, null, [])))
            .filter((f) => !seen.has(keyOf(f)))
            .map((f) => ({ ...f, opened: true }));
          await pick(main, more, '-開');
        }
      }
      await guard();
      res.errors = [...h.errors];
      o.snapshots?.push({
        combo: o.combo.id,
        check: o.check,
        stage: 'end',
        errors: res.errors,
        skipped: [...res.skipped],
        failed: [...res.failed],
      });
      return res;
    },
  ).finally(() => {
    /* 文脈を捨てる・畳んだところを開く・撮る・失敗するまでなど、数えなかった分 */
    ph.other = Math.max(0, Date.now() - t0 - ph.launch - ph.load - ph.settle - ph.check - ph.clock);
  });
}

/* ---------- 1 ページ ---------- */
interface PageResult {
  violations: Violation[];
  /** 1 回目だけに出た崩れ */
  swayed: string[];
  /** 合った許可リストの番号 */
  allowUsed: Set<number>;
  failed: string[];
  /** 調べなかった状態と理由。combo が null なら組み合わせに依らない */
  skipped: Skip[];
  /** 調べた状態の数（組み合わせごとに数える） */
  checked: number;
  /** ページが出した例外とコンソールのエラー（崩れとは数えない）。先頭に開いた回の名前を付ける */
  errors: string[];
  ms: number;
  /** 開いた回を合わせた実時間の内訳 */
  phases: Phases;
  /** 開いた回ごとの実時間（用意・組み合わせと状態・開き直し） */
  visits: { label: string; ms: number }[];
  /** 失敗した回か、調べられなかった状態がある。時間が短く出るので記録に書かない */
  partial: boolean;
  readback?: string[];
  snapshots?: unknown[];
}
interface Skip {
  combo: string | null;
  state: StateId;
  why: string;
}

const command = (page: string, c: Combo, st: StateId) =>
  `bun run layout ${page} --width ${c.w.id} --scheme ${c.schemeId} --state ${st}`;

async function record(page: string, origin: string, browser: Browser | null): Promise<PageResult> {
  if (compareDraw) {
    const a = await recordPage(page, origin, browser, false, []);
    const b = await recordPage(page, origin, browser, false, []);
    const reads = new Set<string>();
    const skipped = async () => {
      try {
        return await recordPage(page, origin, browser, true, []);
      } catch (e) {
        if (!(e instanceof DrawReadback)) throw e;
        for (const read of e.reads) reads.add(read);
        return null;
      }
    };
    const c = await skipped();
    const d = await skipped();
    if (JSON.stringify(a.snapshots) !== JSON.stringify(b.snapshots)) {
      log(`${page}: 通常描画の記録が揺れます`);
      a.failed.push(`${page}: 通常描画の記録が揺れます`);
    } else if (reads.size) {
      log(`${page}: ${[...reads].join('・')} を検知したため一覧に足せません`);
      a.failed.push(`${page}: ${[...reads].join('・')} を検知`);
    } else if (
      c &&
      d &&
      JSON.stringify(a.snapshots) === JSON.stringify(c.snapshots) &&
      JSON.stringify(a.snapshots) === JSON.stringify(d.snapshots) &&
      !a.failed.length &&
      !b.failed.length &&
      !c.failed.length &&
      !d.failed.length
    ) {
      log(`${page}: 一覧へ足せます`);
    } else {
      log(`${page}: 描画を省くと記録が異なります`);
      a.failed.push(`${page}: 描画を省くと記録が異なります`);
    }
    return a;
  }
  const start = Date.now();
  const skipDraw = shouldSkipDraw(page, SKIP_DRAW, draw, shotsDir !== null);
  const { result, reads } = await withDrawFallback(skipDraw, (skip) => recordPage(page, origin, browser, skip));
  if (reads.length) {
    log(`${page}: ${reads.join('・')} を検知したため、描画して調べ直しました。一覧から外してください`);
    result.ms = Date.now() - start;
    result.readback = reads;
  }
  return result;
}
async function recordPage(
  page: string,
  origin: string,
  browser: Browser | null,
  skipDraw: boolean,
  snapshots?: unknown[],
): Promise<PageResult> {
  const t0 = Date.now();
  const res: PageResult = {
    violations: [],
    swayed: [],
    allowUsed: new Set(),
    failed: [],
    skipped: [],
    checked: 0,
    errors: [],
    ms: 0,
    phases: noPhases(),
    visits: [],
    partial: false,
    snapshots,
  };
  /** 開いた回の時間を足す。失敗した回も足し、名前に目印を付ける */
  const took = (label: string, ph: Phases, t: number, ok: boolean) => {
    res.visits.push({ label: ok ? label : `${label}（失敗）`, ms: Date.now() - t });
    for (const k of PHASES) res.phases[k] += ph[k];
    if (!ok) res.partial = true;
  };
  const skip = (combo: string | null, state: StateId, why: string) => res.skipped.push({ combo, state, why });
  const addErrors = (label: string, es: string[]) => {
    for (const e of es) if (!res.errors.includes(`${label}: ${e}`)) res.errors.push(`${label}: ${e}`);
  };
  const wantA = states.includes('a'),
    wantB = states.includes('b');
  /*
   * a・b の設定は、scripts/behavior.ts と同じ開き方（幅 1280）で開いた直後のページから作る。調べる幅や状態に依らないので、
   * 1 つの状態だけを実行し直しても同じ設定になる。調べる回とは別に開く（調べる回では折りたたみを開くので、それが設定に残りうる）
   */
  let derived: [string | null, string | null] | null = null;
  if (wantA || wantB) {
    const t = Date.now(),
      ph = noPhases();
    const r = await visit(
      { page, origin, browser, combo: DERIVE_COMBO, storage: null, check: [], derive: true, skipDraw, snapshots },
      ph,
    ).catch((e: unknown) => {
      if (e instanceof DrawReadback) throw e;
      res.failed.push(`${page} a・b の設定の用意: ${String(e).slice(0, 300)}`);
      return null;
    });
    took('用意', ph, t, r !== null);
    derived = r?.derived ?? null;
    if (r) addErrors('a・b の設定の用意', r.errors);
  }
  /** 1 つの組み合わせで開く回 */
  const plan: { check: StateId[]; storage: string | null }[] = [];
  for (const s of ['既定', 'メニュー'] as const) if (states.includes(s)) plan.push({ check: [s], storage: null });
  if (derived) {
    const [a, b] = derived;
    if (wantA && a) plan.push({ check: ['a'], storage: a });
    else if (wantA) skip(null, 'a', '動かして保存される設定がない');
    if (wantB && b && !(wantA && b === a)) plan.push({ check: ['b'], storage: b });
    else if (wantB) skip(null, 'b', b ? 'a と同じ設定になる' : '動かして保存される設定がない');
  }
  for (const c of combos) {
    const { index } = allowFor(page, c.w.width);
    for (const v of plan) {
      const label = `${page} ${c.id} ${v.check.join('・')}`;
      const t1 = Date.now(),
        ph1 = noPhases();
      const r1 = await visit({ page, origin, browser, combo: c, ...v, derive: false, skipDraw, snapshots }, ph1).catch(
        (e: unknown) => {
          if (e instanceof DrawReadback) throw e;
          res.failed.push(`${label}: ${String(e).slice(0, 300)}`);
          return null;
        },
      );
      took(`${c.id} ${v.check.join('・')}`, ph1, t1, r1 !== null && !r1.failed.size);
      if (!r1) continue;
      res.checked += r1.found.size;
      for (const [st, why] of r1.skipped) skip(c.id, st, why);
      for (const [st, why] of r1.failed) res.failed.push(`${page} ${c.id} ${st}: ${why}`);
      addErrors(`${c.id} ${v.check.join('・')}`, r1.errors);
      for (const fs of r1.found.values())
        for (const f of fs) if (f.allowed !== undefined) res.allowUsed.add(index[f.allowed] as number);
      const bad = new Map<StateId, Set<string>>();
      for (const [st, fs] of r1.found) {
        const ks = fs.filter((f) => f.allowed === undefined).map(keyOf);
        if (ks.length) bad.set(st, new Set(ks));
      }
      if (!bad.size) continue;
      /* 開き直して、2 回とも出たものだけを数える */
      const t2 = Date.now(),
        ph2 = noPhases();
      const r2 = await recheckWithDraw((skipDraw) =>
        visit({ page, origin, browser, combo: c, ...v, derive: false, shoot: bad, snapshots, skipDraw }, ph2),
      ).catch((e: unknown) => {
        res.failed.push(`${label} の開き直し: ${String(e).slice(0, 300)}`);
        return null;
      });
      took(`${c.id} ${v.check.join('・')} 開き直し`, ph2, t2, r2 !== null && !r2.failed.size);
      if (!r2) continue;
      addErrors(`${c.id} ${v.check.join('・')} の開き直し`, r2.errors);
      for (const [st, ks] of bad) {
        const again = r2.found.get(st);
        /* 開き直した回で調べられなければ、揺れではなく失敗とする */
        if (!again) {
          res.failed.push(
            `${label} の開き直し: ${st} を調べられませんでした（${r2.failed.get(st) ?? r2.skipped.get(st) ?? '理由は不明'}）`,
          );
          continue;
        }
        const shots = r2.shots.get(st);
        for (const f of again) {
          const k = keyOf(f);
          if (f.allowed !== undefined || !ks.has(k)) continue;
          res.violations.push({
            page,
            combo: c.id,
            width: c.w.width,
            height: c.w.height,
            touch: c.w.mobile,
            scheme: c.schemeId,
            state: st,
            ...f,
            command: command(page, c, st),
            ...(shots?.get(k) ? { shot: shots.get(k) } : {}),
          });
        }
        const seen = new Set(again.map(keyOf));
        for (const k of ks) if (!seen.has(k)) res.swayed.push(`${page} ${c.id} ${st} ${k}`);
      }
    }
  }
  snapshots?.push({ stage: 'result', skipped: res.skipped, errors: res.errors, failed: res.failed });
  res.ms = Date.now() - t0;
  return res;
}

/* ---------- 全ページ ---------- */
const violations: Violation[] = [];
const swayed: string[] = [];
const failed: string[] = [];
const skipped: (Skip & { page: string })[] = [];
const pageErrors: { page: string; errors: string[] }[] = [];
let checked = 0;
const allowUsed = new Set<number>();
const times: [string, PageResult][] = [];
/*
 * 前に流したときの時間の記録（git の共通のフォルダに置き、worktree で共有する）。遅いページから開く。
 * git の外で動かしたときは記録を使わず、名前の順に開く
 */
const timesPath = (() => {
  try {
    return resolve(ROOT, git(ROOT, ['rev-parse', '--git-common-dir']).trim(), 'layout-times.json');
  } catch {
    return null;
  }
})();
const queue = timesPath ? slowestFirst(pages, readTimes(timesPath)) : [...pages];
try {
  const outcome = await runLayoutQueue(queue, browsers, async (page, w) => {
    const r = await record(page, srv.origins[w] as string, browsers[w] ?? null);
    times.push([page, r]);
    violations.push(...r.violations);
    swayed.push(...r.swayed);
    failed.push(...r.failed);
    skipped.push(...r.skipped.map((x) => ({ page, ...x })));
    if (r.errors.length) pageErrors.push({ page, errors: r.errors });
    checked += r.checked;
    for (const i of r.allowUsed) allowUsed.add(i);
    for (const f of r.failed) log(`── 調べられません ${f}`);
    log(
      `${page}  ${(r.ms / 1000).toFixed(1)} 秒  ${r.violations.length ? `崩れ ${r.violations.length} 件` : '崩れなし'}`,
    );
    for (const x of r.skipped) log(`  調べなかった状態 [${x.combo ?? '全組'} ${x.state}] ${x.why}`);
    for (const e of r.errors.slice(0, 3)) log(`  ページのエラー ${e.slice(0, 200)}`);
    for (const v of r.violations) {
      const px = Object.entries(v.px)
        .map(([s, n]) => `${SIDE_JA[s]} ${n}px`)
        .join('・');
      log(
        `  [${v.combo} ${v.state}] ${KIND_JA[v.kind]}  ${v.el.label}${v.other ? ` ↔ ${v.other.label}` : ''}` +
          `${px ? `  ${px}` : ''}${v.note ? `（${v.note}）` : ''}`,
      );
    }
  });
  for (const { page } of outcome.interrupted) for (const [p, r] of times) if (p === page) r.partial = true;
  for (const message of layoutQueueFailures(outcome)) {
    failed.push(message);
    log(`── 調べられません ${message}`);
  }
} finally {
  await Promise.allSettled(browsers.map((b) => b?.stop()));
  srv.close();
}
const seconds = Math.round((Date.now() - started) / 1000);
times.sort((a, b) => b[1].ms - a[1].ms);
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;
log(
  `\n${pages.length} ページ × ${combos.length} 組 × 状態 ${states.join('・')}  ${seconds} 秒（同時に ${par}）。` +
    `遅い順: ${times
      .slice(0, 5)
      .map(([p, r]) => `${p} ${sec(r.ms)}`)
      .join('、')}`,
);
/* 遅いページの内訳。どこに時間がかかったかを見て、速くする所を探す */
for (const [p, r] of times.slice(0, 5)) {
  if (!r.visits.length) continue;
  log(`  ${p}: ${PHASES.map((k) => `${PHASE_JA[k]} ${sec(r.phases[k])}`).join('・')}`);
  log(`    ${r.visits.map((v) => `${v.label} ${sec(v.ms)}`).join('、')}`);
}
/*
 * 時間の記録を書き足す。全部の状態を調べ、どの回も失敗しなかったページだけ（状態を絞った回や、途中で止まった回の時間は短い）
 */
if (timesPath && !stateArg && !draw && !compareDraw && !shotsDir) {
  const add = Object.fromEntries(
    times.filter(([, r]) => !r.failed.length && !r.partial).map(([p, r]) => [p, Math.round(r.ms / combos.length)]),
  );
  try {
    if (!addTimes(timesPath, add)) log(`時間の控え（${timesPath}）のロックが取れないので、書き足しませんでした`);
  } catch (e) {
    log(`時間の控え（${timesPath}）を書けませんでした: ${String(e).slice(0, 200)}`);
  }
}
if (swayed.length)
  log(`1 回目だけに出て、開き直すと出なかった崩れ（揺れ）: ${swayed.length} 件\n  ${swayed.join('\n  ')}`);
/*
 * 全ページを既定の幅・配色・状態で流し、どのページも調べ終えたときだけ、使われなかった許可を出す（消せる候補）。
 * 絞って流すと、その外の許可が使われないのは当たり前なので出さない
 */
const full = !args.length && !widthArg && !addWidth && !schemeArg && !stateArg && !failed.length;
/** 許可の項目を 1 行で */
const allowLine = (a: Allow) =>
  [
    a.page,
    a.kind ?? '全種類',
    a.selector,
    ...(a.pair ? [`相手 ${a.pair}`] : []),
    ...(a.widths ? [`幅 ${a.widths.join('・')}`] : []),
  ].join('  ');
const unusedAllow = ALLOW.filter((_, i) => !allowUsed.has(i));
if (full && unusedAllow.length)
  log(`どの崩れにも合わなかった許可（消せる候補）:\n  ${unusedAllow.map(allowLine).join('\n  ')}`);
const existing = ALLOW.filter((a, i) => a.existing && allowUsed.has(i));
if (existing.length)
  log(
    `前からある崩れとして許可リストで外したもの（直したら消す）:\n  ${existing.map((a) => `${allowLine(a)}  ${a.why}`).join('\n  ')}`,
  );
if (shotsDir && violations.some((v) => v.shot)) log(`スクリーンショット: ${shotsDir}`);
if (!checked && !failed.length) failed.push('どのページのどの状態も調べていません');
log(`崩れ ${violations.length} 件、調べられない ${failed.length} 件`);
if (jsonOut) {
  const body = `${JSON.stringify(
    {
      format: 1,
      pages,
      combos: combos.map((c) => ({
        id: c.id,
        width: c.w.width,
        height: c.w.height,
        touch: c.w.mobile,
        scheme: c.schemeId,
      })),
      states,
      seconds,
      violations,
      swayed,
      failed,
      skipped,
      pageErrors,
      drawReadbacks: times.filter(([, r]) => r.readback).map(([page, r]) => ({ page, reads: r.readback })),
      times: times.map(([page, r]) => ({ page, ms: r.ms, phases: r.phases, visits: r.visits })),
    },
    null,
    1,
  )}\n`;
  if (jsonOut === '-') process.stdout.write(body);
  else writeFileSync(resolve(jsonOut), body);
}
process.exit(violations.length || failed.length ? 1 : 0);
