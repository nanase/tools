/** 今の位置で起きていることの一言（配線図の下に出す）。w は色分け（s 受信側、x 失敗） */
import { show } from './format';
import { rxAt, type Sim } from './sim';

export interface Say {
  t: string;
  w: 's' | 'x' | null;
}
export function say(s: Sim, pt: number): Say {
  const r = rxAt(s, pt);
  if (!r) return { t: '待機中の線は High', w: null };
  const q = r.reads.findLast((x) => x.t <= pt);
  if (!q) return { t: 'Low への変化を検出 → 受信側の時計を開始', w: 's' };
  switch (q.k) {
    case 'start':
      return { t: 'スタートビットの真ん中で Low を確認', w: 's' };
    case 'data':
      return { t: `${q.i + 1} ビット目の真ん中で読み取り → ${q.v}`, w: 's' };
    case 'par':
      return r.pe ? { t: 'パリティが合わない → パリティエラー', w: 'x' } : { t: 'パリティの一致を確認', w: 's' };
    case 'stop': {
      const got = `「${show(r.byte)}」`;
      if (r.fe) return { t: 'ストップビットの位置が Low → フレーミングエラー', w: 'x' };
      if (r.ok) return { t: `${got}を受信`, w: 's' };
      if (r.pe) return { t: `パリティエラーのまま${got}を受信`, w: 'x' };
      return r.src
        ? { t: `「${show(r.src.byte)}」を${got}と読み違い`, w: 'x' }
        : { t: `スタートビットを取り違えて${got}を受信`, w: 'x' };
    }
  }
}
