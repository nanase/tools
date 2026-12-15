/**
 * 全ページを開き、崩れ（はみ出し・重なり・文字の切れ・見えない要素）を探す。前後を比べず、どの版でも成り立つ条件で判定する。
 * 使い方は DEVELOPMENT.md の「崩れの検査」
 *
 *   bun run build && bun run layout [ページ…]
 *     --width 412t,1000,1280   幅（t はスマホとしてタッチを有効にする）。既定を置き換える
 *     --add-width 719,720      既定の幅に足す（@media の境目の前後など）
 *     --scheme light           配色（light・dark・auto）。既定は light
 *     --state 既定,a,b,メニュー  調べる状態。既定は 4 つとも
 *     --par 4                  同時に開くページの数
 *     --json <file>            崩れを JSON で書く（- なら標準出力へ。そのときの経過は標準エラーへ出す）
 *     --shots <dir>            崩れの箇所を囲んだスクリーンショットを書く。作業ツリーの外のフォルダ
 *
 * 状態
 * - 既定: 開いた直後
 * - a・b: scripts/behavior.ts と同じ。数値の行と選択肢を動かした設定を読み込みの前に書いて開き直す
 *   （設定は 1 つ目の幅の「既定」で作る）
 * - メニュー: 「既定」で開いたまま上部のメニューを開き、メニューの中だけを調べる
 * 崩れを見つけた組み合わせは開き直し、2 回とも出たものだけを数える（1 回目だけのものは揺れとして名前を出す）。
 * ページを開いてから揺れを除く仕組みは scripts/behavior.ts と同じ（scripts/page-driver.ts）
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { derive } from './behavior-page';
import { chromeBin } from './headless';
import { ALLOW } from './layout-allow';
import { type CheckCfg, checkLayout, expandAll, type Found, type Kind, markRects } from './layout-page';
import { failUsage, takeOpt } from './lib/cli';
import { allPages, DIST, launchBrowser, openPage, type PageHandle, serveDist } from './page-driver';

/** これを超えたら崩れとみなす [px] */
const TOL = 1;
/** 共通の部品の根。ページの CSS が当たっていないかを見る（メニューは「メニュー」の状態で見る） */
const SHARED = ['.rail', '.foot'];
/** 畳んだところを開いてから調べるまでの仮想時間 [ms] */
const EXPAND_MS = 600;
/** メニューを開いてから調べるまでの仮想時間 [ms] */
const MENU_MS = 400;
/** スクリーンショットを撮るのを待つ実時間の上限 [ms]（ページの下の方を撮ると返らないことがある） */
const SHOT_MS = 30000;
/** 1 つの組み合わせ・状態で撮るスクリーンショットの数の上限 */
const SHOTS_MAX = 8;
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

/* ---------- 引数 ---------- */
function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run layout [ページ…] [--width 412t,1000,1280] [--add-width 719,720] [--scheme light,dark,auto]\n' +
      '    [--state 既定,a,b,メニュー] [--par N] [--json <file>|-] [--shots <dir>]',
    msg,
  );
}
const args = process.argv.slice(2);
const opt = (k: string) => takeOpt(args, k, usage);
const list = (v: string | undefined) => (v === undefined ? undefined : v.split(',').filter(Boolean));
const parseWidth = (s: string): Width => {
  const m = /^(\d+)(t?)$/.exec(s);
  if (!m) usage(`幅 ${s} が読めません（412t や 1000 の形で渡してください）`);
  const width = Number(m[1]),
    mobile = m[2] === 't';
  if (width < 200 || width > 4000) usage(`幅 ${s} は 200〜4000 にしてください`);
  return { id: s, width, height: mobile ? 915 : 900, mobile };
};
const DEFAULT_WIDTHS = ['412t', '1000', '1280'];
const widthArg = list(opt('--width')),
  addWidth = list(opt('--add-width'));
const widths = [...new Set([...(widthArg ?? DEFAULT_WIDTHS), ...(addWidth ?? [])])].map(parseWidth);
const schemeArg = list(opt('--scheme'));
const schemes = (schemeArg ?? ['light']) as SchemeId[];
for (const s of schemes) if (!(s in SCHEMES)) usage(`配色 ${s} はありません（light・dark・auto）`);
const states = (list(opt('--state')) ?? [...STATES]) as StateId[];
for (const s of states) if (!STATES.includes(s)) usage(`状態 ${s} はありません（${STATES.join('・')}）`);
const par = Number(opt('--par') ?? 4);
if (!Number.isInteger(par) || par < 1) usage('--par には 1 以上の整数を渡してください');
const jsonOut = opt('--json'),
  shotsOpt = opt('--shots');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const shotsDir = shotsOpt ? resolve(shotsOpt) : null;
if (shotsDir && !relative(ROOT, shotsDir).startsWith('..'))
  usage('--shots には作業ツリーの外のフォルダを渡してください');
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

/** ページの許可リスト（CheckCfg に渡す形）と、ALLOW の中の位置 */
function allowFor(page: string): { cfg: CheckCfg['allow']; index: number[] } {
  const index: number[] = [];
  const cfg: CheckCfg['allow'] = [];
  ALLOW.forEach((a, i) => {
    if (a.page !== '*' && a.page !== page) return;
    index.push(i);
    cfg.push({ kind: a.kind ?? null, selector: a.selector });
  });
  return { cfg, index };
}

/* 対象は Chrome だけ。headless.ts は Edge を先に探すので、BROWSER がなければ Chrome を渡す */
if (!process.env.BROWSER) {
  const chrome = chromeBin();
  if (!chrome) usage('Chrome が見つかりません。環境変数 BROWSER で Chrome の実行ファイルを指してください');
  process.env.BROWSER = chrome;
}
const srv = await serveDist(par);
const browser = await launchBrowser('layout').catch((e: unknown) => {
  srv.close();
  throw e;
});

interface VisitOpts {
  page: string;
  origin: string;
  combo: Combo;
  storage: string | null;
  /** 調べる状態（既定の読み込みでは 既定・メニュー、a・b ではその 1 つ） */
  check: StateId[];
  /** a・b の設定を作るだけで、調べない */
  derive: boolean;
  /** 前の回で見つけた崩れ。渡したときは、この回とどちらにもあるものだけを撮る */
  shoot?: Map<StateId, Set<string>>;
}
interface VisitResult {
  found: Map<StateId, Found[]>;
  derived?: [string | null, string | null];
  shots: Map<StateId, Map<string, string>>;
}

async function runChecks(h: PageHandle, page: string, scope: string | null, shared: string[]): Promise<Found[]> {
  const cfg: CheckCfg = { tol: TOL, scope, shared, allow: allowFor(page).cfg };
  return h.run<Found[]>(`(${checkLayout})(${JSON.stringify(cfg)})`);
}

/** 崩れの箇所を囲んで撮る。戻り値は崩れのキーからファイル名 */
async function shoot(h: PageHandle, name: string, fs: Found[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!shotsDir || !fs.length) return out;
  mkdirSync(shotsDir, { recursive: true });
  const marks = fs.flatMap((f, i) => [
    { r: f.el.rect, color: KIND_COLOR[f.kind], label: `${i + 1} ${KIND_JA[f.kind]}` },
    ...(f.other ? [{ r: f.other.rect, color: '#868e96', label: `${i + 1} 相手` }] : []),
  ]);
  await h.run(`(${markRects})(${JSON.stringify(marks)})`);
  const [docW, docH] = await h.run<[number, number]>(
    '[document.documentElement.scrollWidth, document.documentElement.scrollHeight]',
  );
  /* 崩れごとに周りを切り出す。重なる切り出しはまとめる */
  const PAD = 60;
  type Clip = { x0: number; y0: number; x1: number; y1: number; keys: string[] };
  const clips: Clip[] = [];
  for (const f of fs) {
    const rs = [f.el.rect, ...(f.other ? [f.other.rect] : [])];
    let c: Clip = {
      x0: Math.min(...rs.map((r) => r[0])) - PAD,
      y0: Math.min(...rs.map((r) => r[1])) - PAD,
      x1: Math.max(...rs.map((r) => r[0] + r[2])) + PAD,
      y1: Math.max(...rs.map((r) => r[1] + r[3])) + PAD,
      keys: [keyOf(f)],
    };
    for (let i = clips.length - 1; i >= 0; i--) {
      const d = clips[i] as Clip;
      if (d.x0 < c.x1 && c.x0 < d.x1 && d.y0 < c.y1 && c.y0 < d.y1) {
        c = {
          x0: Math.min(c.x0, d.x0),
          y0: Math.min(c.y0, d.y0),
          x1: Math.max(c.x1, d.x1),
          y1: Math.max(c.y1, d.y1),
          keys: [...d.keys, ...c.keys],
        };
        clips.splice(i, 1);
      }
    }
    clips.push(c);
  }
  /* 仮想時間を止めたままだと撮影が返らないことがある（scripts/page-driver.ts の利用の癖） */
  await h.s('Emulation.setVirtualTimePolicy', { policy: 'advance' });
  for (const [i, c] of clips.slice(0, SHOTS_MAX).entries()) {
    const x = Math.max(0, c.x0),
      y = Math.max(0, c.y0),
      w = Math.min(Math.max(docW, c.x1), c.x1) - x,
      ht = Math.min(Math.min(docH, c.y1) - y, 4000);
    if (w <= 0 || ht <= 0) continue;
    const file = `${name}-${i + 1}.png`;
    const r = (await Promise.race([
      h.s('Page.captureScreenshot', {
        format: 'png',
        clip: { x, y, width: w, height: ht, scale: 1 },
        captureBeyondViewport: true,
      }),
      new Promise<null>((ok) => setTimeout(() => ok(null), SHOT_MS)),
    ])) as { data?: string } | null;
    if (!r?.data) {
      log(`  ${file} を撮れませんでした（${SHOT_MS / 1000} 秒で返りません）`);
      continue;
    }
    writeFileSync(join(shotsDir, file), Buffer.from(r.data, 'base64'));
    for (const k of c.keys) out.set(k, file);
  }
  /* 印を消し、仮想時間を止め直す（このあと調べ直すことがある） */
  await h.run(`document.querySelector('[data-layout-marks]')?.remove()`);
  await h.s('Emulation.setVirtualTimePolicy', { policy: 'pause' });
  return out;
}

function visit(o: VisitOpts): Promise<VisitResult> {
  const sc = SCHEMES[o.combo.schemeId];
  return openPage(
    browser,
    {
      page: o.page,
      origin: o.origin,
      viewport: { width: o.combo.w.width, height: o.combo.w.height, mobile: o.combo.w.mobile },
      scheme: sc.scheme,
      theme: sc.theme,
      storage: o.storage,
      audio: false,
    },
    async (h) => {
      const res: VisitResult = { found: new Map(), shots: new Map() };
      /** 調べた結果を状態へ足し、求められていれば撮る（撮るのは調べた直後。後で開いたところで矩形が動くため） */
      const pick = async (st: StateId, fs: Found[], tag: string) => {
        res.found.set(st, [...(res.found.get(st) ?? []), ...fs]);
        const want = o.shoot?.get(st);
        if (!want) return;
        const both = fs.filter((f) => f.allowed === undefined && want.has(keyOf(f)));
        const shots = await shoot(h, `${o.page}-${o.combo.id}-${st}${tag}`, both);
        res.shots.set(st, new Map([...(res.shots.get(st) ?? []), ...shots]));
      };
      if (o.derive) {
        const a = await h.run<string | null>(`(${derive})(${JSON.stringify(h.key)}, -1, 1)`);
        await h.advance(100);
        const b = await h.run<string | null>(`(${derive})(${JSON.stringify(h.key)}, 1, 2)`);
        res.derived = [a, b];
        return res;
      }
      const main = o.check.find((s) => s !== 'メニュー');
      if (main) await pick(main, await runChecks(h, o.page, null, SHARED), '');
      /* メニューは、畳んだところを開く前に見る（開いて本文がはみ出すと、ビューポートが広がってメニューまで広がる） */
      if (o.check.includes('メニュー')) {
        const toggle = `(() => { const b = document.getElementById('menuBtn'); if (!b) return false; b.click(); return true })()`;
        res.found.set('メニュー', []);
        if (await h.run<boolean>(toggle)) {
          await h.advance(MENU_MS);
          await pick('メニュー', await runChecks(h, o.page, '#menu', ['#menu']), '');
          await h.run(toggle);
          await h.advance(MENU_MS);
        }
      }
      if (main) {
        /* 畳んだところを開いて、もう一度調べる。開く前にもあったものは数えない */
        if (await h.run<number>(`(${expandAll})()`)) {
          await h.advance(EXPAND_MS);
          const seen = new Set((res.found.get(main) ?? []).map(keyOf));
          const more = (await runChecks(h, o.page, null, []))
            .filter((f) => !seen.has(keyOf(f)))
            .map((f) => ({ ...f, opened: true }));
          await pick(main, more, '-開');
        }
      }
      return res;
    },
  );
}

/* ---------- 1 ページ ---------- */
interface PageResult {
  violations: Violation[];
  /** 1 回目だけに出た崩れ */
  swayed: string[];
  /** 合った許可リストの番号 */
  allowUsed: Set<number>;
  failed: string[];
  ms: number;
}

const command = (page: string, c: Combo, st: StateId) =>
  `bun run layout ${page} --width ${c.w.id} --scheme ${c.schemeId} --state ${st}`;

async function record(page: string, origin: string): Promise<PageResult> {
  const t0 = Date.now();
  const res: PageResult = { violations: [], swayed: [], allowUsed: new Set(), failed: [], ms: 0 };
  const { index } = allowFor(page);
  /*
   * a・b の設定は、1 つ目の組み合わせで開いた直後のページから作る（scripts/behavior.ts と同じ作り方）。
   * 調べる回とは別に開く。調べる回では畳んだところを開くので、開いた状態が設定に残りうるため
   */
  let derived: [string | null, string | null] = [null, null];
  if (states.includes('a') || states.includes('b')) {
    const c = combos[0] as Combo;
    const r = await visit({ page, origin, combo: c, storage: null, check: [], derive: true }).catch((e: unknown) => {
      res.failed.push(`${page} ${c.id} a・b の設定の用意: ${String(e).slice(0, 300)}`);
      return null;
    });
    derived = r?.derived ?? derived;
  }
  const [a, b] = derived;
  /** 1 つの組み合わせで開く回 */
  const plan: { check: StateId[]; storage: string | null }[] = [];
  const first = states.filter((s) => s === '既定' || s === 'メニュー');
  if (first.length) plan.push({ check: first, storage: null });
  if (states.includes('a') && a) plan.push({ check: ['a'], storage: a });
  if (states.includes('b') && b && b !== a) plan.push({ check: ['b'], storage: b });
  for (const c of combos)
    for (const v of plan) {
      const label = `${page} ${c.id} ${v.check.join('・')}`;
      const r1 = await visit({ page, origin, combo: c, ...v, derive: false }).catch((e: unknown) => {
        res.failed.push(`${label}: ${String(e).slice(0, 300)}`);
        return null;
      });
      if (!r1) continue;
      for (const fs of r1.found.values())
        for (const f of fs) if (f.allowed !== undefined) res.allowUsed.add(index[f.allowed] as number);
      const bad = new Map<StateId, Set<string>>();
      for (const [st, fs] of r1.found) {
        const ks = fs.filter((f) => f.allowed === undefined).map(keyOf);
        if (ks.length) bad.set(st, new Set(ks));
      }
      if (!bad.size) continue;
      /* 開き直して、2 回とも出たものだけを数える */
      const r2 = await visit({ page, origin, combo: c, ...v, derive: false, shoot: bad }).catch((e: unknown) => {
        res.failed.push(`${label} の開き直し: ${String(e).slice(0, 300)}`);
        return null;
      });
      if (!r2) continue;
      for (const [st, ks] of bad) {
        const again = r2.found.get(st) ?? [];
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
  res.ms = Date.now() - t0;
  return res;
}

/* ---------- 全ページ ---------- */
const started = Date.now();
const violations: Violation[] = [];
const swayed: string[] = [];
const failed: string[] = [];
const allowUsed = new Set<number>();
const times: [string, number][] = [];
const queue = [...pages];
try {
  await Promise.all(
    Array.from({ length: Math.min(par, queue.length) }, async (_, w) => {
      for (let page = queue.shift(); page && !browser.closed; page = queue.shift()) {
        const r = await record(page, srv.origins[w] as string);
        times.push([page, r.ms]);
        violations.push(...r.violations);
        swayed.push(...r.swayed);
        failed.push(...r.failed);
        for (const i of r.allowUsed) allowUsed.add(i);
        for (const f of r.failed) log(`── 調べられません ${f}`);
        log(
          `${page}  ${(r.ms / 1000).toFixed(1)} 秒  ${r.violations.length ? `崩れ ${r.violations.length} 件` : '崩れなし'}`,
        );
        for (const v of r.violations) {
          const px = Object.entries(v.px)
            .map(([s, n]) => `${SIDE_JA[s]} ${n}px`)
            .join('・');
          log(
            `  [${v.combo} ${v.state}] ${KIND_JA[v.kind]}  ${v.el.label}${v.other ? ` ↔ ${v.other.label}` : ''}` +
              `${px ? `  ${px}` : ''}${v.note ? `（${v.note}）` : ''}`,
          );
        }
      }
    }),
  );
  if (browser.closed && queue.length) {
    log(`── ブラウザとの接続が切れたため、${queue.length} ページを開いていません: ${queue.join(' ')}`);
    failed.push(...queue.map((p) => `${p}: 開いていません`));
  }
} finally {
  browser.close();
  srv.close();
}
const seconds = Math.round((Date.now() - started) / 1000);
times.sort((a, b) => b[1] - a[1]);
log(
  `\n${pages.length} ページ × ${combos.length} 組 × 状態 ${states.join('・')}  ${seconds} 秒（同時に ${par}）。` +
    `遅い順: ${times
      .slice(0, 5)
      .map(([p, ms]) => `${p} ${(ms / 1000).toFixed(1)} 秒`)
      .join('、')}`,
);
if (swayed.length)
  log(`1 回目だけに出て、開き直すと出なかった崩れ（揺れ）: ${swayed.length} 件\n  ${swayed.join('\n  ')}`);
/* 全ページ・既定の組み合わせで流したときだけ、使われなかった許可を出す（減らせる候補） */
const full = !args.length && !widthArg && !schemeArg && states.length === STATES.length;
const unusedAllow = ALLOW.map((a, i) => ({ ...a, i })).filter((a) => !allowUsed.has(a.i));
if (full && unusedAllow.length)
  log(
    `どの崩れにも合わなかった許可（消せる候補）:\n  ${unusedAllow.map((a) => `${a.page} ${a.selector}`).join('\n  ')}`,
  );
const existing = ALLOW.filter((a, i) => a.existing && allowUsed.has(i));
if (existing.length)
  log(
    `前からある崩れとして許可リストで外したもの（直したら消す）:\n  ${existing.map((a) => `${a.page} ${a.selector}  ${a.why}`).join('\n  ')}`,
  );
if (shotsDir && violations.some((v) => v.shot)) log(`スクリーンショット: ${shotsDir}`);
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
    },
    null,
    1,
  )}\n`;
  if (jsonOut === '-') process.stdout.write(body);
  else writeFileSync(resolve(jsonOut), body);
}
process.exit(violations.length || failed.length ? 1 : 0);
