/**
 * ビルドした HTML の head へ、ページのスクリプトが静的 import でたどる JS の modulepreload を足す統合
 * （astro.config.ts の integrations に入れる。astro build の最後に動く）。
 *
 * ページのスクリプトは import を段ごとにたどるので、深いページでは往復が段の数だけ続く。
 * 全部の JS を HTML の時点で知らせれば、往復は 1 回で済む。遅い回線で 250 ms ほど短くなる。
 *
 * Vite の build.modulePreload を使わないのは、効果がないため。それは Vite が HTML を作るときと動的 import の読み込みにだけ作用する。
 * Astro は <script type="module"> を自分で HTML へ書くので、build.modulePreload を変えても HTML は変わらない。
 *
 * - 足すのは静的 import（`import … from "./x.js"`・`export … from "./x.js"`・`import "./x.js"`）の先だけ。動的 import は足さない
 * - ページのスクリプト自身は、script タグが読み込むので足さない
 * - すでに modulepreload があるものは足さない（二度打っても同じ結果になる）
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

/** 静的 import の行き先（`./` で始まるもの）。動的 import の `import("./x.js")` は、括弧が入るので合わない */
const STATIC_IMPORT = /(?<![\w$.])(?:import|export)\s*(?:[^'"();]*?\bfrom\s*)?["'](\.\/[^"']+)["']/g;
const MODULE_SCRIPT = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/g;
const PRELOADED = /<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+)"/g;

/** JS のコードが静的 import で読む先（コードのあるフォルダからの相対パス） */
export function staticImports(code: string): string[] {
  return [...code.matchAll(STATIC_IMPORT)].map((m) => m[1] as string);
}

/**
 * entries（ページのスクリプトの URL のパス）から静的 import をたどって届く JS の URL のパス。entries 自身は含めない。
 * 幅優先の出現順で、重複はない。read は URL のパスからコードを返し、読めないものは null を返す（そのファイルは足さず、その先もたどらない）
 */
export function preloadPaths(entries: readonly string[], read: (path: string) => string | null): string[] {
  const seen = new Set(entries);
  const out: string[] = [];
  const queue = [...entries];
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i] as string;
    const code = read(from);
    if (code === null) continue;
    for (const rel of staticImports(code)) {
      const to = new URL(rel, `http://x${from}`).pathname;
      if (seen.has(to) || read(to) === null) continue;
      seen.add(to);
      out.push(to);
      queue.push(to);
    }
  }
  return out;
}

/** HTML の </head> の前へ、スクリプトの静的 import の先の modulepreload を足す。足すものがなければそのまま返す */
export function addModulePreloads(html: string, read: (path: string) => string | null): string {
  const entries = [...html.matchAll(MODULE_SCRIPT)].map((m) => m[1] as string);
  const have = new Set([...html.matchAll(PRELOADED)].map((m) => m[1] as string));
  const links = preloadPaths(entries, read)
    .filter((p) => !have.has(p))
    .map((p) => `<link rel="modulepreload" href="${p}">`);
  if (links.length === 0 || !html.includes('</head>')) return html;
  return html.replace('</head>', () => `${links.join('')}</head>`);
}

/** dir の下の .html（相対パスの昇順） */
function listHtml(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listHtml(dir, r));
    else if (e.name.endsWith('.html')) out.push(r);
  }
  return out.sort();
}

export function modulePreload(): AstroIntegration {
  let base = '/';
  return {
    name: 'module-preload',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base;
      },
      'astro:build:done': ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        /** URL のパス（`/tools/_astro/x.js`）から、dist の中のコード */
        const read = (path: string): string | null => {
          if (!path.startsWith(base)) return null;
          const file = join(root, path.slice(base.length));
          return existsSync(file) ? readFileSync(file, 'utf8') : null;
        };
        let pages = 0;
        for (const f of listHtml(root)) {
          const file = join(root, f);
          const before = readFileSync(file, 'utf8');
          const after = addModulePreloads(before, read);
          if (after === before) continue;
          writeFileSync(file, after);
          pages++;
        }
        logger.info(`${pages} 枚の HTML へ modulepreload を足しました`);
      },
    },
  };
}
