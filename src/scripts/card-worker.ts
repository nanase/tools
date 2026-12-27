/**
 * カードの図柄の読み直し用の Worker（card-motion.ts が、図柄の import() に失敗したときだけ作る）。
 * 図柄の式は関数でページへ渡せないので、時刻ごとの絵を頼まれて返す。コマごとに頼むので、lib/ui/worker-ask.ts の
 * 1 回で捨てる形ではなく、作ったら使い続ける
 */
import { LOAD } from './card-arts';

/** 依頼: key の図柄の時刻 t の描画。応答: 絵と 1 周の長さ。読み込めなければ key だけ */
export interface CardAsk {
  key: string;
  t: number;
}
export interface CardReply {
  key: string;
  svg?: string;
  loop?: number;
}

self.onmessage = async (e: MessageEvent<CardAsk>) => {
  const { key, t } = e.data;
  try {
    const a = await LOAD[key]();
    self.postMessage({ key, svg: a.art(t), loop: a.loop } satisfies CardReply);
  } catch {
    self.postMessage({ key } satisfies CardReply);
  }
};
