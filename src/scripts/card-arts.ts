/**
 * ブラウザでカードの図柄のファイルを読む表（scripts/card-motion.ts が使う）。
 * 図柄は lib/cards/arts/<キー>.ts にあり、キーはファイル名から取る。ツールの本体を使う図柄は tools/<id>/card-<キー>.ts に置く（今はない）
 */
import type { ArtModule } from '@lib/cards/draw';

/** 図柄のキー（data-art）から、その図柄のファイルを読み込む関数 */
export const LOAD: Record<string, () => Promise<ArtModule>> = Object.fromEntries(
  Object.entries(import.meta.glob<ArtModule>(['@lib/cards/arts/*.ts', '../tools/*/card-*.ts'])).map(([p, f]) => [
    p.replace(/^.*\/(card-)?|\.ts$/g, ''),
    f,
  ]),
);
