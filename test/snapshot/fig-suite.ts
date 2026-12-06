/**
 * 図（fig.ts）の描画の固定。fig-1〜4.test.ts がツールを分け合って並列に動かす。Canvas 2D の呼び出しを記録し、場面ごとに件数とハッシュを残す。
 * 場面は test/snapshot/figs/<ツール>.ts に書く。ここでは DOM の偽物を置いて、場面を順に動かす。
 *
 * 落ちたときは SNAPSHOT_DUMP=<フォルダ> を付けて 2 回走らせ（変更の前後）、できた .log を diff する
 */
import { afterAll, describe, expect, it } from 'vitest';
import { dumpLog, installDom, log, logSummary, pin, resetLog, type Scenes, show, snapPath, unpin } from './support';

const loaders = import.meta.glob<{ default: () => Scenes }>('./figs/*.ts');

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
        const scenes = (await load()).default();
        const parts: string[] = [];
        for (const [name, run] of Object.entries(scenes)) {
          resetLog();
          pin();
          const ret = run();
          dumpLog(`${tool}-${name}`);
          if ((tool === 'wire-heating' && name === 'line-melt') || (tool === 'bifurcation' && name === 'quartic'))
            console.log(
              log()
                .lines.map((l, k) => `DUMP|${tool}|${name}|${k}|${l}`)
                .join('\n'),
            );
          const extra = ret === undefined ? '' : `\nreturn ${show(ret)}`;
          parts.push(`## ${name}\n${logSummary(log().lines)}${extra}\n`);
        }
        await expect(parts.join('\n')).toMatchFileSnapshot(snapPath('fig', tool));
      });
    });
  });
}
