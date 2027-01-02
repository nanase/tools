/**
 * 図（fig.ts）の描画の固定。fig-1〜4.test.ts がツールを分け合って並列に動かす。Canvas 2D の呼び出しを記録し、場面ごとに件数とハッシュを残す。
 * 場面は test/snapshot/figs/<ツール>.ts に書く。ここでは DOM の偽物を置いて、場面を順に動かす。
 *
 * 落ちたときは SNAPSHOT_DUMP=<フォルダ> を付けて 2 回走らせ（変更の前後）、できた .log を diff する
 */
import { afterAll, describe, it } from 'vitest';
import {
  dropSprites,
  dumpLog,
  installDom,
  log,
  logSummary,
  pin,
  resetLog,
  type Scenes,
  show,
  snapPath,
  unpin,
} from './support';
import { matchTolerant, type Tolerances } from './tolerant';

/** 場面と、場面ごとに広げる戻り値の許容（環境の差が育つ計算だけ。根拠は各ファイルに書く） */
const loaders = import.meta.glob<{ default: () => Scenes; tolerance?: Tolerances }>('./figs/*.ts');

/**
 * 描く値が環境で変わる場面。V8 の Math.sin・exp・tanh などは CPU（arm64 と x64）で、`x ** n`（n が 2 以外）は OS で最終桁が違う。
 * その差が、超越関数を使う写像のカオスの軌道（分岐図）や、溶ける境目のある反復計算（配線の発熱の line-melt）、
 * 刻みを進めて解く回路（トランジスタの blink・amp と FET の amp）で画素の位置まで広がる。
 * この場面は全体のハッシュを固定せず、呼び出しの数・手順・メソッドごとの回数と戻り値で固定する。
 * + と * だけの写像（logistic・tent・cubic・henon）はどの環境でも同じ軌道になるので、ハッシュで固定する
 */
const ENV_DEPENDENT: Record<string, string[]> = {
  bifurcation: ['sine', 'quartic', 'gauss', 'ricker', 'neuron'],
  fet: ['amp'],
  transistor: ['blink', 'amp'],
  'wire-heating': ['line-melt'],
};

/** 並べた順の shard 番目（0 始まり）から shards 個おきのツールを動かす */
export function figSuite(shard: number, shards: number): void {
  installDom();
  /* 時計の図は getHours() など地方時で描く。時刻の固定（pin）は UTC の 03:00 なので、地方時を日本にそろえる。
     process.env は forks のワーカー（vitest の既定）でだけ、ファイルごとに分かれる。threads にすると他のファイルへ漏れる */
  const tz = process.env.TZ;
  process.env.TZ = 'Asia/Tokyo';
  afterAll(() => {
    unpin();
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });
  describe('fig.ts の描画', () => {
    Object.entries(loaders).forEach(([path, load], i) => {
      if (i % shards !== shard) return;
      const tool = path.replace(/^.*\/|\.ts$/g, '');
      it(tool, async () => {
        const mod = await load(),
          scenes = mod.default();
        dropSprites();
        const parts: string[] = [];
        for (const [name, run] of Object.entries(scenes)) {
          resetLog();
          pin();
          const ret = run();
          dumpLog(`${tool}-${name}`);
          const extra = ret === undefined ? '' : `\nreturn ${show(ret)}`;
          parts.push(`## ${name}\n${logSummary(log().lines, ENV_DEPENDENT[tool]?.includes(name))}${extra}\n`);
        }
        await matchTolerant(parts.join('\n'), snapPath('fig', tool), mod.tolerance);
      });
    });
  });
}
