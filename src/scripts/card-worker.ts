/** カードの図柄の読み直し用の Worker（card-motion.ts が、図柄の import() に失敗したときだけ作る） */
import { LOAD } from './card-arts';

/** 依頼: key の図柄の時刻 t の絵。返事: 絵と 1 周。読めなければ key だけ */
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
