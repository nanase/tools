/**
 * 改修の前後の見た目を、スクリーンショットで比べる。基準のバージョンと比べるバージョンを作業ツリーの外でビルドし、
 * 部品の見本（/parts/、scripts/gallery.ts）と範囲のページを、ページの高さ全体で撮る。
 * 前後で画素の違う部分を切り出して前・後・差を並べた一覧（index.html と index.json）を、作業ツリーの外に書く。
 * 使い方は DEVELOPMENT.md の「前後の画像比較」
 *
 *   bun run shot-diff [ページ…]
 *     --base <rev>             基準のバージョン。既定は origin/main から分かれた点
 *     --head <rev>             比べるバージョン。既定は HEAD（コミットしていない変更は入らない）
 *     --all                    範囲によらず全ページ
 *     --width 412t,1280        幅（t はスマホとしてタッチを有効にする）。既定はページで 412t,1280、見本で 412t,1000,1280
 *     --scheme light,dark      配色（light・dark・auto）。既定はページで light、見本で light,dark
 *     --state 既定,開          状態（既定・開・a・b・メニュー）。既定は 既定,開
 *     --par 4                  同時に開くページの数
 *     --out <dir>              一覧を書くフォルダ（作業ツリーの外の、空かまだないフォルダ）。既定は一時フォルダ
 *
 * - ページを省くと、local-checks と同じ範囲（scripts/local-checks-scope.ts。ハッシュの違うページ）に、見本のページと、
 *   基準のバージョンにだけあるページ（消したページ）を足す
 * - ビルドは一時フォルダの tools-shot-diff/build-<コミット> に置き、2 回目から使い回す。新しい 4 つだけを残す
 * - ほかの shot-diff とは同時に走らない（tools-shot-diff/lock。ビルドの片付けが使っているバージョンを消さないように）
 * - 状態
 *   - 既定: 開いた直後。開: 既定のあとに折りたたみ（閉じた details・閉じたパネル・「その他」）を開いた後
 *   - a・b: scripts/layout.ts と同じ設定を読み込みの前に書いて開き直す。設定は基準のバージョンで作り、両方のバージョンに使う
 *   - メニュー: 既定のあとに上部のメニューを開いた後。開かなければ撮れない組として数える
 *   - 「開」は、メニューを撮らないときも同じだけ時間を進めてから撮る（状態の組み合わせで撮る時刻を変えない）
 * - 揺れを除く仕組みは scripts/page-driver.ts（behavior・style・layout と同じ）。加えて、文字のアンチエイリアスが
 *   描くたびに揺れないよう、ブラウザの描画を 1 本の糸と CPU に限る（RASTER）
 * - 前後で 1 画素でも違えば、両方のバージョンを 1 つずつ開き直して撮り直す。どちらかのバージョンが 1 回目と 2 回目で違えば（撮り直しで
 *   状態が撮れなくなったときも）「揺れ」として分ける。載せるのは前後の違う回の画像で、どの回かは index.json の take
 * - 差は気にしない。差があっても終了コードは 0。撮れないページか、1 組も撮れなかったときは 1、引数の誤りは 2
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveExpr } from './behavior-page';
import { chromeBin } from './headless';
import { expandAll, menuShown } from './layout-page';
import { failUsage, inside, needEmptyDir, takeFlag, takeOpt } from './lib/cli';
import { git as gitIn, gitTree } from './lib/git-tree';
import { endIfArgsOnly } from './lib/heavy-lock';
import { pageSlug } from './lib/page-names';
import { crop, decodePng, encodePng, type Image } from './lib/png';
import { release, tryLock } from './lib/repo-lock';
import { sleepSync } from './lib/sleep';
import { pagesOf, RELATED_FILE, scopeOf } from './local-checks-scope';
import { launchBrowser, openPage, type PageHandle, serveDist } from './page-driver';

const ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
/** ビルドと一覧の既定の保存先 */
const CACHE = join(tmpdir(), 'tools-shot-diff');
/** 残すビルドと一覧の数 */
const KEEP_BUILDS = 4;
const KEEP_REPORTS = 3;
/** 既定の保存先の一覧の名前（日時）。この形のフォルダだけを片付ける */
const STAMP = /^\d{8}-\d{6}$/;
/** ほかの shot-diff を待つ間隔 [ms] */
const WAIT_MS = 5_000;
/** 文字のアンチエイリアスを揺らさない描画の設定（同じバージョンを 2 回撮って画素が一致することを確認した） */
const RASTER = [
  '--disable-gpu',
  '--disable-gpu-rasterization',
  '--disable-partial-raster',
  '--disable-lcd-text',
  '--font-render-hinting=none',
  '--num-raster-threads=1',
];
/** 畳んだところを開いてから撮るまでの仮想時間 [ms]（scripts/layout.ts と同じ） */
const EXPAND_MS = 600;
/** メニューを開いてから撮るまでの仮想時間 [ms] */
const MENU_MS = 400;
/** 撮るのを待つ実時間の上限 [ms]。重いページ（halo）と同時に撮ると、軽いページでも 60 秒を超えることがある */
const SHOT_MS = 300_000;
/** 撮る高さの上限 [px]。超える分は撮らない */
const MAX_H = 30_000;
/** 差のある範囲をまとめる行の間隔 [px] と、その周りに足す余白 [px] */
const GAP = 24;
const PAD = 24;
/** 切り出す範囲の高さの上限 [px] と、幅の下限 [px] */
const BAND_H = 1200;
const BAND_MIN_W = 320;
/** 1 項目に並べる差の範囲の数の上限 */
const MAX_BANDS = 10;

const STATES = ['既定', '開', 'a', 'b', 'メニュー'] as const;
type StateId = (typeof STATES)[number];
const STATE_SLUG: Record<StateId, string> = { 既定: 'default', 開: 'open', a: 'a', b: 'b', メニュー: 'menu' };
const STATE_JA: Record<StateId, string> = {
  既定: '開いた直後',
  開: '畳んだところを開いた後',
  a: '設定 a',
  b: '設定 b',
  メニュー: 'メニューを開いた後',
};
/** 配色。scripts/layout.ts・style.ts の 3 つと同じ */
const SCHEMES = {
  light: { theme: 'light', scheme: 'dark', ja: '明' },
  dark: { theme: 'dark', scheme: 'light', ja: '暗' },
  auto: { theme: null, scheme: 'dark', ja: '自動' },
} as const;
type SchemeId = keyof typeof SCHEMES;

/* ---------- 引数 ---------- */
function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run shot-diff [ページ…] [--base <rev>] [--head <rev>] [--all] [--width 412t,1280]\n' +
      '    [--scheme light,dark,auto] [--state 既定,開,a,b,メニュー] [--par N] [--out <dir>]',
    msg,
  );
}
const args = process.argv.slice(2);
const opt = (k: string) => {
  const v = takeOpt(args, k, usage);
  if (v?.startsWith('--')) usage(`${k} の値がありません`);
  return v;
};
const list = (k: string) => {
  const v = opt(k);
  if (v === undefined) return undefined;
  const xs = v.split(',');
  if (xs.some((x) => !x)) usage(`${k} の値 ${v} に空の項目があります`);
  return [...new Set(xs)];
};
interface Width {
  id: string;
  width: number;
  height: number;
  mobile: boolean;
}
const parseWidth = (s: string): Width => {
  const m = /^(\d+)(t?)$/.exec(s);
  if (!m) usage(`幅 ${s} が読めません（412t や 1280 の形で渡してください）`);
  const width = Number(m[1]),
    mobile = m[2] === 't';
  if (width < 200 || width > 4000) usage(`幅 ${s} は 200〜4000 にしてください`);
  return { id: s, width, height: mobile ? 915 : 900, mobile };
};
const baseArg = opt('--base'),
  headArg = opt('--head'),
  all = takeFlag(args, '--all'),
  widthArg = list('--width')?.map(parseWidth),
  schemeArg = list('--scheme') as SchemeId[] | undefined,
  stateArg = list('--state') as StateId[] | undefined,
  outArg = opt('--out'),
  par = Number(opt('--par') ?? 4);
for (const s of schemeArg ?? []) if (!Object.hasOwn(SCHEMES, s)) usage(`配色 ${s} はありません（light・dark・auto）`);
for (const s of stateArg ?? []) if (!STATES.includes(s)) usage(`状態 ${s} はありません（${STATES.join('・')}）`);
if (!Number.isInteger(par) || par < 1) usage('--par には 1 以上の整数を渡してください');
for (const a of args) if (a.startsWith('--')) usage(`${a} というオプションはありません`);
if (all && args.length) usage('--all とページ名は一緒に渡せません');
const states: StateId[] = stateArg ?? ['既定', '開'];
const outDir = outArg ? resolve(outArg) : join(CACHE, 'reports', stamp());
if (inside(ROOT, outDir)) usage('--out には作業ツリーの外のフォルダを渡してください');
needEmptyDir(outDir, usage);
const chrome = process.env.CHROME ? resolve(process.env.CHROME) : chromeBin();
if (!chrome || !existsSync(chrome))
  usage('Chrome が見つかりません。環境変数 CHROME で Chrome の実行ファイルを指してください');

function stamp(): string {
  const d = new Date(),
    p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/* ---------- バージョンとビルド ---------- */
const git = (a: string[]): string => gitIn(ROOT, a).trim();
const commitOf = (rev: string): string => {
  try {
    return git(['rev-parse', '--verify', `${rev}^{commit}`]);
  } catch {
    usage(`${rev} というコミットがありません`);
  }
};
if (!baseArg && spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: ROOT, stdio: 'inherit' }).status !== 0)
  console.error('origin の main を取りに行けませんでした。手元の origin/main を使います');
const head = commitOf(headArg ?? 'HEAD');
const base = baseArg ? commitOf(baseArg) : git(['merge-base', 'origin/main', head]);
endIfArgsOnly();
if (!headArg && git(['status', '--porcelain', '--untracked-files=normal']))
  console.error('作業ツリーに、コミットしていない変更があります。比べるのは HEAD のコミットです');
const subject = (sha: string) => git(['log', '-1', '--format=%s', sha]);

/** コマンドを流す。失敗したら出力を出して止める */
function run(cmd: string, a: string[], cwd: string, env?: NodeJS.ProcessEnv): void {
  const r = spawnSync(cmd, a, { cwd, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) {
    console.error(`${cmd} ${a.join(' ')} が失敗しました（${cwd}）\n${r.stdout ?? ''}${r.stderr ?? ''}`);
    process.exit(1);
  }
}

/** sha のバージョンを一時フォルダに出してビルドし、dist のフォルダを返す。部品の見本（TOOLS_GALLERY=1）も入れる */
function buildOf(sha: string): string {
  const dir = join(CACHE, `build-${sha.slice(0, 12)}`),
    dist = join(dir, 'dist'),
    done = join(dir, '.done');
  if (existsSync(done)) {
    const now = new Date();
    utimesSync(done, now, now);
    console.log(`${sha.slice(0, 12)} のビルドを使い回します（${dir}）`);
    return dist;
  }
  console.log(`${sha.slice(0, 12)} をビルドします（${dir}）`);
  rmSync(dir, { recursive: true, force: true });
  const src = join(dir, 'src');
  mkdirSync(src, { recursive: true });
  run('git', ['archive', '--format=tar', '-o', join(dir, 'src.tar'), sha], ROOT);
  run('tar', ['-xf', join(dir, 'src.tar'), '-C', src], dir);
  rmSync(join(dir, 'src.tar'));
  run('bun', ['install', '--frozen-lockfile'], src);
  run('bun', ['run', 'build', '--outDir', dist], src, { TOOLS_GALLERY: '1' });
  writeFileSync(done, sha);
  return dist;
}

/** 保存先の中の古いものを消す。名前が match に合うフォルダのうち、新しい keep 個と、keepAlso を残す */
function prune(dir: string, match: (name: string) => boolean, keep: number, keepAlso: string[], mark = ''): void {
  if (!existsSync(dir)) return;
  const xs = readdirSync(dir)
    .filter(match)
    .map((f) => join(dir, f))
    .filter((f) => !keepAlso.includes(f))
    .map((f) => ({ f, t: statSync(mark ? join(f, mark) : f, { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .sort((a, b) => b.t - a.t);
  for (const { f } of xs.slice(Math.max(0, keep - keepAlso.length))) rmSync(f, { recursive: true, force: true });
}

/** ほかの shot-diff が終わるのを待ってロックを取る。終わるとき（例外・Ctrl+C を含む）に外す */
function lock(): void {
  mkdirSync(CACHE, { recursive: true });
  const dir = join(CACHE, 'lock');
  let told = false;
  for (;;) {
    const other = tryLock(dir, process.pid);
    if (other === null) {
      process.on('exit', () => release(dir, process.pid));
      for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(130));
      return;
    }
    if (!told) console.log(`ほかの shot-diff（PID ${other}）が終わるのを待ちます`);
    told = true;
    sleepSync(WAIT_MS);
  }
}

const started = Date.now();
lock();
const baseDist = buildOf(base);
const headDist = buildOf(head);
prune(CACHE, (f) => f.startsWith('build-'), KEEP_BUILDS, [join(baseDist, '..'), join(headDist, '..')], '.done');
/* 今回の一覧を含めて KEEP_REPORTS 個にする。--out で既定の保存先に書いた一覧も、名前が日時の形なら数える */
prune(join(CACHE, 'reports'), (f) => STAMP.test(f), KEEP_REPORTS - 1, [outDir]);
mkdirSync(outDir, { recursive: true });

/* ---------- 撮るページ ---------- */
/** dist の中の部品の見本のページ（parts・parts/<名前>） */
function galleryIn(dist: string): string[] {
  const dir = join(dist, 'parts');
  if (!existsSync(join(dir, 'index.html'))) return [];
  return [
    'parts',
    ...readdirSync(dir)
      .filter((f) => existsSync(join(dir, f, 'index.html')))
      .map((f) => `parts/${f}`),
  ];
}
const pageFile = (dist: string, page: string) => join(dist, page === 'index' ? '' : page, 'index.html');
const gallery = [...new Set([...galleryIn(baseDist), ...galleryIn(headDist)])].sort();
const isGallery = (p: string) => p === 'parts' || p.startsWith('parts/');
let pages: string[];
if (args.length) pages = args;
else if (all)
  pages = [...new Set([...pagesOf(gitTree(ROOT, base)), ...pagesOf(gitTree(ROOT, head)), ...gallery])].sort();
else {
  const [bt, ht] = [gitTree(ROOT, base), gitTree(ROOT, head)];
  const now = new Set(pagesOf(ht));
  /* 範囲は比べるバージョンのページだけを数えるので、基準のバージョンにだけあるページ（消したページ）を足す */
  pages = [
    ...gallery,
    ...scopeOf(bt, ht, { related: readFileSync(join(ROOT, RELATED_FILE), 'utf8') }).keys(),
    ...pagesOf(bt).filter((p) => !now.has(p)),
  ];
}
/* ページ名の形だけを通す。./impact のような名前は、ページ名で引く表（DERIVE_KEEP など）に当たらない */
for (const p of pages)
  if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(p))
    usage(`${p} はページの名前の形ではありません（impact や piano/versions の形）`);
  else if (!existsSync(pageFile(baseDist, p)) && !existsSync(pageFile(headDist, p)))
    usage(`${p} というページは、どちらの版にもありません`);
console.log(`基準: ${base.slice(0, 12)} ${subject(base)}`);
console.log(`比較対象: ${head.slice(0, 12)} ${subject(head)}`);
console.log(`撮るページ（${pages.length}）: ${pages.join(' ') || 'なし'}`);

interface Combo {
  id: string;
  w: Width;
  scheme: SchemeId;
}
const combosOf = (page: string): Combo[] => {
  const ws = widthArg ?? (isGallery(page) ? ['412t', '1000', '1280'] : ['412t', '1280']).map(parseWidth);
  const ss = schemeArg ?? (isGallery(page) ? (['light', 'dark'] as const) : (['light'] as const));
  return ws.flatMap((w) => ss.map((scheme) => ({ id: `${w.id}-${scheme}`, w, scheme })));
};

/* ---------- 撮る ---------- */
const srvBase = await serveDist(par, baseDist);
const srvHead = await serveDist(par, headDist).catch((e: unknown) => {
  srvBase.close();
  throw e;
});
const browser = await launchBrowser('shot-diff', chrome, RASTER).catch((e: unknown) => {
  srvBase.close();
  srvHead.close();
  throw e;
});

/** ページの高さ全体を撮る。仮想時間を止めたままだと撮影が返らないことがある（scripts/page-driver.ts の利用の癖） */
async function shot(h: PageHandle): Promise<{ png: Buffer; cut: boolean }> {
  await h.s('Emulation.setVirtualTimePolicy', { policy: 'advance' });
  try {
    const [w, ht] = await h.run<[number, number]>(
      '[document.documentElement.scrollWidth, document.documentElement.scrollHeight]',
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const r = (await Promise.race([
      h.s('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 0, width: w, height: Math.min(ht, MAX_H), scale: 1 },
        captureBeyondViewport: true,
      }),
      new Promise<never>((_, ng) => {
        timer = setTimeout(() => ng(new Error(`${SHOT_MS / 1000} 秒で撮れません`)), SHOT_MS);
      }),
    ]).finally(() => clearTimeout(timer))) as { data: string };
    return { png: Buffer.from(r.data, 'base64'), cut: ht > MAX_H };
  } finally {
    await h.s('Emulation.setVirtualTimePolicy', { policy: 'pause' }).catch(() => undefined);
  }
}

interface Shot {
  png: Buffer;
  cut: boolean;
  /** 復号した画素。比べるときに初めて作る */
  img?: Image;
}
const pixels = (s: Shot): Image => {
  s.img ??= decodePng(s.png);
  return s.img;
};
/** 画素が同じか。PNG のバイト列が同じなら同じ。違っても、付加情報や圧縮の違いなら同じとみなす */
function samePixels(a: Shot, b: Shot): boolean {
  if (a.png.equals(b.png)) return true;
  const [x, y] = [pixels(a), pixels(b)];
  return x.width === y.width && x.height === y.height && Buffer.from(x.data).equals(Buffer.from(y.data));
}
interface Visit {
  /** 状態 → 撮った画像。畳んだところが無いページの「開」は入らない */
  shots: Map<StateId, Shot>;
  /** 撮らなかった状態と理由（ページに無い） */
  skipped: Map<StateId, string>;
  /** 撮れなかった状態と理由（ページにあるのに、その状態にならない） */
  failed: Map<StateId, string>;
  errors: string[];
}

/** 1 回開いて撮る。check は「既定・開・メニュー」の組か、a・b の 1 つ */
function visit(
  origin: string,
  page: string,
  c: Combo,
  storage: string | null,
  check: StateId[],
  forDerive = false,
): Promise<Visit & { derived?: [string | null, string | null] }> {
  const sc = forDerive ? ({ theme: null, scheme: 'light' } as const) : SCHEMES[c.scheme];
  return openPage(
    browser,
    {
      page,
      origin,
      viewport: { width: c.w.width, height: c.w.height, mobile: c.w.mobile },
      scheme: sc.scheme,
      theme: sc.theme,
      storage,
      audio: false,
    },
    async (h) => {
      const res: Visit & { derived?: [string | null, string | null] } = {
        shots: new Map(),
        skipped: new Map(),
        failed: new Map(),
        errors: [],
      };
      if (forDerive) {
        const a = await h.run<string | null>(deriveExpr(page, h.key, -1, 1));
        await h.advance(100);
        const b = await h.run<string | null>(deriveExpr(page, h.key, 1, 2));
        res.derived = [a, b];
        res.errors = [...h.errors];
        return res;
      }
      const main = check.find((s) => s !== '開' && s !== 'メニュー') ?? (check.includes('開') ? '既定' : null);
      if (main && check.includes(main)) res.shots.set(main, await shot(h));
      /* 「開」は、メニューを撮らなくても同じだけ時間を進めてから撮る（scripts/layout.ts と同じ）。
         --state の組み合わせや、片方のバージョンにだけメニューがあることで、撮る時刻が変わらないようにする */
      let menuMs = 0;
      if (check.includes('メニュー')) {
        const toggle = `(() => { const b = document.getElementById('menuBtn'); if (!b) return false; b.click(); return true })()`;
        if (await h.run<boolean>(toggle)) {
          await h.advance(MENU_MS);
          if (await h.run<boolean>(`(${menuShown})()`)) res.shots.set('メニュー', await shot(h));
          else res.failed.set('メニュー', 'メニューのボタンを押しても、メニュー（#menu）が見えるように出ません');
          await h.run(toggle);
          await h.advance(MENU_MS);
          menuMs = MENU_MS * 2;
        } else res.skipped.set('メニュー', 'メニューのボタン（#menuBtn）がない');
      }
      if (check.includes('開') && menuMs < MENU_MS * 2) await h.advance(MENU_MS * 2 - menuMs);
      if (check.includes('開')) {
        if (await h.run<number>(`(${expandAll})()`)) {
          await h.advance(EXPAND_MS);
          res.shots.set('開', await shot(h));
        } else res.skipped.set('開', '畳んだところがない');
      }
      res.errors = [...h.errors];
      return res;
    },
  );
}

/* ---------- 差 ---------- */
interface Band {
  y: number;
  height: number;
  x: number;
  width: number;
  /** 差の範囲が BAND_H より高く、下を切った */
  cut?: true;
  before: string;
  after: string;
  diff: string;
}
type Status = 'diff' | 'sway' | 'base-only' | 'head-only' | 'same';
interface Item {
  id: string;
  page: string;
  width: number;
  height: number;
  touch: boolean;
  scheme: SchemeId;
  state: StateId;
  status: Status;
  /** 見出し（ページ・幅・配色・状態） */
  title: string;
  /** 違う画素の数と、比べた広さに対する割合 */
  changed?: number;
  ratio?: number;
  /** 画像の大きさ [幅, 高さ]。そのバージョンに無ければ null */
  size: { before: [number, number] | null; after: [number, number] | null };
  /** ページが MAX_H より高く、下を撮っていない */
  cut?: true;
  /** 結果が揺れたバージョン（1 回目と 2 回目で画素が違ったか、2 回目に撮れなかった） */
  swayed?: ('基準' | '比較対象')[];
  /** 載せた画像を撮った回（1 か 2）。撮り直さなかった組は 1 */
  take: 1 | 2;
  full: { before?: string; after?: string };
  bands: Band[];
  /** 並べなかった差の範囲の数 */
  moreBands?: number;
}

const items: Item[] = [];
const failed: string[] = [];
const skipped: { page: string; combo: string | null; state: StateId; why: string }[] = [];
const pageErrors: { page: string; errors: string[] }[] = [];
const save = (name: string, png: Buffer): string => {
  writeFileSync(join(outDir, name), png);
  return name;
};

/** 違う画素を範囲ごとにまとめ、前・後・差の切り出しを書く */
function compare(id: string, a: Image, b: Image): { changed: number; ratio: number; bands: Band[]; more: number } {
  const W = Math.max(a.width, b.width),
    H = Math.max(a.height, b.height);
  const pa = new Uint32Array(a.data.buffer, a.data.byteOffset, a.width * a.height),
    pb = new Uint32Array(b.data.buffer, b.data.byteOffset, b.width * b.height);
  const mask = new Uint8Array(W * H);
  let changed = 0;
  /** 行ごとの違う画素の左端と右端（無ければ -1） */
  const rowX0 = new Int32Array(H).fill(-1),
    rowX1 = new Int32Array(H).fill(-1);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inA = x < a.width && y < a.height,
        inB = x < b.width && y < b.height;
      if (!inA && !inB) continue;
      if (inA && inB && pa[y * a.width + x] === pb[y * b.width + x]) continue;
      mask[y * W + x] = 1;
      changed++;
      if (rowX0[y] < 0) rowX0[y] = x;
      rowX1[y] = x;
    }
  const raw: { y0: number; y1: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < H; y++) {
    if (rowX0[y] < 0) continue;
    const last = raw.at(-1);
    if (last && y - last.y1 <= GAP) {
      last.y1 = y;
      last.x0 = Math.min(last.x0, rowX0[y] as number);
      last.x1 = Math.max(last.x1, rowX1[y] as number);
    } else raw.push({ y0: y, y1: y, x0: rowX0[y] as number, x1: rowX1[y] as number });
  }
  const bands: Band[] = raw.slice(0, MAX_BANDS).map((r, i) => {
    let x = Math.max(0, r.x0 - PAD),
      w = Math.min(W, r.x1 + PAD + 1) - x;
    if (w < BAND_MIN_W) {
      const want = Math.min(W, BAND_MIN_W);
      x = Math.max(0, Math.min(W - want, x - Math.floor((want - w) / 2)));
      w = want;
    }
    const y = Math.max(0, r.y0 - PAD),
      full = Math.min(H, r.y1 + PAD + 1) - y,
      h = Math.min(full, BAND_H);
    const diff: Image = { width: w, height: h, data: new Uint8Array(w * h * 4) };
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const sx = x + xx,
          sy = y + yy,
          o = (yy * w + xx) * 4;
        if (mask[sy * W + sx]) {
          diff.data.set([230, 0, 80, 255], o);
          continue;
        }
        const src = sx < b.width && sy < b.height ? b : sx < a.width && sy < a.height ? a : null;
        if (!src) continue;
        const so = (sy * src.width + sx) * 4,
          lum =
            0.3 * (src.data[so] as number) + 0.59 * (src.data[so + 1] as number) + 0.11 * (src.data[so + 2] as number),
          v = Math.round(255 - (255 - lum) * 0.3);
        diff.data.set([v, v, v, 255], o);
      }
    const n = `${id}-${i + 1}`;
    return {
      y,
      height: h,
      x,
      width: w,
      ...(full > h ? { cut: true as const } : {}),
      before: save(`${n}-before.png`, encodePng(crop(a, x, y, w, h))),
      after: save(`${n}-after.png`, encodePng(crop(b, x, y, w, h))),
      diff: save(`${n}-diff.png`, encodePng(diff)),
    };
  });
  /* 割合の分母は、どちらかの画像がある広さ */
  const area = a.width * a.height + b.width * b.height - Math.min(a.width, b.width) * Math.min(a.height, b.height);
  return { changed, ratio: changed / area, bands, more: Math.max(0, raw.length - MAX_BANDS) };
}

const titleOf = (page: string, c: Combo, st: StateId) =>
  `${page}・${c.w.width} px${c.w.mobile ? '（スマホ）' : ''}・${SCHEMES[c.scheme].ja}・${STATE_JA[st]}`;

/** 1 つの組み合わせ・状態の結果を items に足す */
function record(page: string, c: Combo, st: StateId, r1: [Shot?, Shot?], r2?: [Shot?, Shot?]): Status {
  const id = `${pageSlug(page)}-${c.id}-${STATE_SLUG[st]}`;
  const [b1, h1] = r1;
  /* 撮り直したとき、1 回目と 2 回目で画素が違うか、2 回目に撮れなかったバージョンは揺れた */
  const swayed: ('基準' | '比較対象')[] = [];
  let take: 1 | 2 = 1;
  if (r2) {
    const [b2, h2] = r2;
    const moved = (x1?: Shot, x2?: Shot) => !!x1 && (!x2 || !samePixels(x1, x2));
    if (moved(b1, b2)) swayed.push('基準');
    if (moved(h1, h2)) swayed.push('比較対象');
    /* 載せるのは同じ回の組。2 回目もそろって前後が違えば 2 回目、そうでなければ前後の違った 1 回目 */
    if (b2 && h2 && !samePixels(b2, h2)) take = 2;
  }
  const [before, after] = take === 2 && r2 ? r2 : r1;
  const item: Item = {
    id,
    page,
    width: c.w.width,
    height: c.w.height,
    touch: c.w.mobile,
    scheme: c.scheme,
    state: st,
    status: 'same',
    title: titleOf(page, c, st),
    size: { before: null, after: null },
    take,
    full: {},
    bands: [],
  };
  const ia = before ? pixels(before) : null,
    ib = after ? pixels(after) : null;
  item.size = { before: ia ? [ia.width, ia.height] : null, after: ib ? [ib.width, ib.height] : null };
  if (before?.cut || after?.cut) item.cut = true;
  if (!before || !after) {
    item.status = before ? 'base-only' : 'head-only';
    if (before) item.full.before = save(`${id}-before.png`, before.png);
    if (after) item.full.after = save(`${id}-after.png`, after.png);
  } else if (!samePixels(before, after)) {
    item.status = swayed.length ? 'sway' : 'diff';
    if (swayed.length) item.swayed = swayed;
    item.full.before = save(`${id}-before.png`, before.png);
    item.full.after = save(`${id}-after.png`, after.png);
    const d = compare(id, ia as Image, ib as Image);
    item.changed = d.changed;
    item.ratio = d.ratio;
    item.bands = d.bands;
    if (d.more) item.moreBands = d.more;
  }
  items.push(item);
  return item.status;
}

async function shootPage(page: string, w: number): Promise<{ ms: number; counts: Map<Status, number> }> {
  const t0 = Date.now();
  const counts = new Map<Status, number>();
  const origins = [srvBase.origins[w] as string, srvHead.origins[w] as string];
  const has = [existsSync(pageFile(baseDist, page)), existsSync(pageFile(headDist, page))];
  const errs: string[] = [];
  const addErrors = (label: string, es: string[]) => {
    for (const e of es) if (!errs.includes(`${label}: ${e}`)) errs.push(`${label}: ${e}`);
  };
  /* a・b の設定は基準のバージョン（無ければ比べるバージョン）で、幅 1280 で開いて作る（scripts/layout.ts と同じ） */
  let derived: [string | null, string | null] | null = null;
  if (states.includes('a') || states.includes('b')) {
    const i = has[0] ? 0 : 1;
    const c: Combo = { id: 'derive', w: { id: '1280', width: 1280, height: 900, mobile: false }, scheme: 'light' };
    const r = await visit(origins[i] as string, page, c, null, [], true).catch((e: unknown) => {
      failed.push(`${page} a・b の設定の用意: ${String(e).slice(0, 300)}`);
      return null;
    });
    if (r) addErrors(`${i ? '比較対象' : '基準'} a・b の設定の用意`, r.errors);
    derived = r?.derived ?? null;
  }
  const plan: { check: StateId[]; storage: string | null }[] = [];
  const first = states.filter((s) => s === '既定' || s === '開' || s === 'メニュー');
  if (first.length) plan.push({ check: first, storage: null });
  for (const [k, st] of [
    [0, 'a'],
    [1, 'b'],
  ] as const) {
    if (!states.includes(st)) continue;
    const s = derived?.[k] ?? null;
    if (s && !(st === 'b' && derived?.[0] === s && states.includes('a'))) plan.push({ check: [st], storage: s });
    else skipped.push({ page, combo: null, state: st, why: s ? 'a と同じ設定になる' : '動かして保存される設定がない' });
  }
  for (const c of combosOf(page))
    for (const v of plan) {
      const label = `${page} ${c.id} ${v.check.join('・')}`;
      /* 1 回目は両方のバージョンを同時に開く。撮り直しは 1 つずつ開き、同時に開いた順番の差が前後の差として残らないようにする
         （halo の写真のように、描き終わるのが計算の混み具合で変わるページがある） */
      const take = async (together: boolean): Promise<[Visit | null, Visit | null] | null> => {
        const one = (i: number) => (has[i] ? visit(origins[i] as string, page, c, v.storage, v.check) : null);
        try {
          if (together) return (await Promise.all([one(0), one(1)])) as [Visit | null, Visit | null];
          const b = await one(0);
          return [b, await one(1)];
        } catch (e) {
          failed.push(`${label}: ${String(e).slice(0, 300)}`);
          return null;
        }
      };
      const r1 = await take(true);
      if (!r1) continue;
      const side = (i: number) => (i ? '比較対象' : '基準');
      for (const [i, r] of r1.entries()) if (r) addErrors(`${side(i)} ${c.id}`, r.errors);
      /* その状態にならなかったバージョンがあれば、その状態は撮れない組として数え、並べない */
      const broken = new Set<StateId>();
      for (const [i, r] of r1.entries())
        for (const [st, why] of r?.failed ?? []) {
          broken.add(st);
          failed.push(`${page} ${c.id} ${st}（${side(i)}）: ${why}`);
        }
      const want = v.check.filter((st) => !broken.has(st) && r1.some((r) => r?.shots.has(st)));
      for (const st of v.check)
        if (!want.includes(st) && !broken.has(st)) {
          const why = r1.find((r) => r?.skipped.has(st))?.skipped.get(st) ?? '撮れなかった';
          skipped.push({ page, combo: c.id, state: st, why });
        }
      const pair = (r: [Visit | null, Visit | null], st: StateId): [Shot?, Shot?] => [
        r[0]?.shots.get(st),
        r[1]?.shots.get(st),
      ];
      const differs = want.some((st) => {
        const [a, b] = pair(r1, st);
        return a && b && !samePixels(a, b);
      });
      const r2 = differs ? await take(false) : null;
      if (r2) for (const [i, r] of r2.entries()) if (r) addErrors(`${side(i)} ${c.id} 撮り直し`, r.errors);
      for (const st of want) {
        const s = record(page, c, st, pair(r1, st), r2 ? pair(r2, st) : undefined);
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
  if (errs.length) pageErrors.push({ page, errors: errs });
  return { ms: Date.now() - t0, counts };
}

const queue = [...pages];
try {
  await Promise.all(
    Array.from({ length: Math.min(par, queue.length) }, async (_, w) => {
      while (!browser.closed) {
        const page = queue.shift();
        if (!page) break;
        const r = await shootPage(page, w);
        const n = (s: Status) => r.counts.get(s) ?? 0;
        console.log(
          `${page}  ${(r.ms / 1000).toFixed(1)} 秒  差あり ${n('diff')}・揺れ ${n('sway')}・片方だけ ${n('base-only') + n('head-only')}・差なし ${n('same')}`,
        );
      }
    }),
  );
  if (browser.closed && queue.length)
    failed.push(...queue.map((p) => `${p}: ブラウザとの接続が切れたため開いていません`));
} finally {
  browser.close();
  srvBase.close();
  srvHead.close();
}

/* ---------- 一覧 ---------- */
if (pages.length && !items.length && !failed.length)
  failed.push('撮れた組がありません。撮らなかった状態の理由を見てください');
const ORDER: Record<Status, number> = { diff: 0, sway: 1, 'base-only': 2, 'head-only': 3, same: 4 };
/* 同じページの組が並ぶように、状態の区分の中はページ・状態・幅・配色の順 */
items.sort(
  (a, b) =>
    ORDER[a.status] - ORDER[b.status] ||
    a.page.localeCompare(b.page) ||
    STATES.indexOf(a.state) - STATES.indexOf(b.state) ||
    a.width - b.width ||
    a.scheme.localeCompare(b.scheme),
);
const seconds = Math.round((Date.now() - started) / 1000);
const count = (s: Status) => items.filter((i) => i.status === s).length;
const report = {
  format: 1,
  base: { sha: base, subject: subject(base) },
  head: { sha: head, subject: subject(head) },
  created: new Date().toISOString(),
  seconds,
  pages,
  states,
  items,
  skipped,
  failed,
  pageErrors,
};
writeFileSync(join(outDir, 'index.json'), `${JSON.stringify(report, null, 1)}\n`);
writeFileSync(join(outDir, 'index.html'), html());

console.log(
  `\n${pages.length} ページ・${items.length} 組  ${seconds} 秒（同時に ${par}）。` +
    `差あり ${count('diff')}・揺れ ${count('sway')}・基準だけ ${count('base-only')}・比較対象だけ ${count('head-only')}・差なし ${count('same')}`,
);
for (const f of failed) console.log(`撮れません: ${f}`);
console.log(`一覧: ${join(outDir, 'index.html')}`);
process.exit(failed.length ? 1 : 0);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function html(): string {
  const shown = items.filter((i) => i.status !== 'same');
  const sizeText = (i: Item) => {
    const [a, b] = [i.size.before, i.size.after];
    if (a && b && (a[0] !== b[0] || a[1] !== b[1])) return `大きさ ${a[0]}×${a[1]} → ${b[0]}×${b[1]} px`;
    const s = a ?? b;
    return s ? `大きさ ${s[0]}×${s[1]} px` : '';
  };
  const fig = (cap: string, src: string) =>
    `<figure><figcaption>${cap}</figcaption><a href="${esc(src)}"><img src="${esc(src)}" alt="${cap}" loading="lazy"></a></figure>`;
  const item = (i: Item) => {
    const meta = [
      i.status === 'diff' || i.status === 'sway'
        ? `違う画素 ${i.changed?.toLocaleString('ja-JP') ?? 0}（${((i.ratio ?? 0) * 100).toFixed(2)} %）`
        : '',
      sizeText(i),
      i.swayed ? `揺れた版: ${i.swayed.join('・')}（載せたのは ${i.take} 回目）` : '',
      i.cut ? `${MAX_H} px より下は撮っていない` : '',
      i.full.before ? `<a href="${esc(i.full.before)}">前の全体</a>` : '',
      i.full.after ? `<a href="${esc(i.full.after)}">後の全体</a>` : '',
    ].filter(Boolean);
    const body = i.bands.length
      ? i.bands
          .map(
            (b) =>
              `<div class="band"><p class="bh">上から ${b.y}〜${b.y + b.height} px・左から ${b.x}〜${b.x + b.width} px${b.cut ? `（帯が高いので ${BAND_H} px で切った）` : ''}</p><div class="trio">${fig('前', b.before)}${fig('後', b.after)}${fig('差', b.diff)}</div></div>`,
          )
          .join('') + (i.moreBands ? `<p class="bh">ほかに ${i.moreBands} か所（全体の画像で見る）</p>` : '')
      : i.full.before || i.full.after
        ? `<div class="one">${i.full.before ? fig('前', i.full.before) : ''}${i.full.after ? fig('後', i.full.after) : ''}</div>`
        : '<p class="bh">画像がありません</p>';
    return `<section id="${esc(i.id)}"><h3>${esc(i.title)}</h3><p class="meta">${meta.join('・')}</p>${body}</section>`;
  };
  const group = (s: Status, title: string) => {
    const xs = shown.filter((i) => i.status === s);
    return xs.length ? `<h2>${title}（${xs.length}）</h2>${xs.map(item).join('')}` : '';
  };
  const toc = shown.map((i) => `<li><a href="#${esc(i.id)}">${esc(i.title)}</a></li>`).join('');
  const same = items.filter((i) => i.status === 'same');
  const samePages = [...new Set(same.map((i) => i.page))]
    .map((p) => `<li>${esc(p)}: ${same.filter((i) => i.page === p).length} 組</li>`)
    .join('');
  /* 高さの上限で下を撮っていない組は、差なしでも下に差があるかもしれない */
  const sameCut = same.filter((i) => i.cut);
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>前後の画像比較</title>
<style>
:root{color-scheme:light dark;--bg:#f6f6f3;--fg:#1d1d1b;--sub:#5d5d58;--line:#d8d8d2;--card:#fff;--hit:#e6004f}
@media (prefers-color-scheme:dark){:root{--bg:#18191b;--fg:#ececea;--sub:#a3a39e;--line:#3a3b3e;--card:#222326}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.6 system-ui,sans-serif}
main{max-width:1600px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:0 0 8px}h2{font-size:17px;margin:28px 0 8px;padding-top:8px;border-top:2px solid var(--line)}
h3{font-size:15px;margin:0 0 4px}
.sum,.meta,.bh{color:var(--sub);margin:0 0 6px}
.sum b{color:var(--fg)}
section{margin:12px 0;padding:12px;border:1px solid var(--line);border-radius:6px;background:var(--card)}
.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:start}
.one{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:start}
.one img{max-height:600px;object-fit:contain;object-position:top left}
figure{margin:0}figcaption{font-size:12px;color:var(--sub)}
img{display:block;max-width:100%;height:auto;border:1px solid var(--line);background:repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/16px 16px}
.band{margin-top:10px}
a{color:inherit}
ul{margin:4px 0;padding-left:1.4em}
@media (max-width:900px){.trio,.one{grid-template-columns:minmax(0,1fr)}}
</style></head><body><main>
<h1>前後の画像比較</h1>
<p class="sum">基準（前）: <b>${base.slice(0, 12)}</b> ${esc(subject(base))}<br>比較対象（後）: <b>${head.slice(0, 12)}</b> ${esc(subject(head))}</p>
<p class="sum">${pages.length} ページ・${items.length} 組・${seconds} 秒。差あり <b>${count('diff')}</b>・揺れ <b>${count('sway')}</b>・基準だけ <b>${count('base-only')}</b>・比較対象だけ <b>${count('head-only')}</b>・差なし <b>${count('same')}</b>${failed.length ? `・撮れない <b>${failed.length}</b>` : ''}</p>
<p class="sum">差の画像は、違う画素を赤で、ほかを比較対象の淡い灰色で描く。</p>
${toc ? `<details open><summary>差のある組（${shown.length}）</summary><ul>${toc}</ul></details>` : items.length ? '<p>差はありません。</p>' : ''}
${failed.length ? `<h2>撮れない（${failed.length}）</h2><ul>${failed.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
${group('diff', '差あり')}
${group('sway', '揺れ（同じ版を撮り直すと画素が変わった）')}
${group('base-only', '基準だけにある')}
${group('head-only', '比較対象だけにある')}
${same.length ? `<h2>差なし（${same.length}）</h2>${sameCut.length ? `<p class="bh">次の ${sameCut.length} 組は ${MAX_H} px より下を撮っていないので、下の差は見ていない</p><ul>${sameCut.map((i) => `<li>${esc(i.title)}</li>`).join('')}</ul>` : ''}<details><summary>ページごとの組の数</summary><ul>${samePages}</ul></details>` : ''}
${skipped.length ? `<h2>撮らなかった状態（${skipped.length}）</h2><ul>${skipped.map((s) => `<li>${esc(`${s.page} ${s.combo ?? '全組'} ${s.state}: ${s.why}`)}</li>`).join('')}</ul>` : ''}
</main></body></html>
`;
}
