/** 今の位置で起きていることの一言（配線図の下に出す）。w は色分け（m マスタ、s スレーブ、x 失敗） */
import { hex } from '@lib/bus/format';
import {
  DEVS,
  type Level,
  lagOf,
  missed,
  orderMattersAt,
  resultOf,
  type Sim,
  sameReadEdge,
  sampleRising,
  valAt,
} from './bus';

export interface Say {
  t: string;
  w: 'm' | 's' | 'x' | null;
}
const lv = (v: Level) => (v === 'z' ? 'Z' : v === 'x' ? 'X' : String(v));

export function say(s: Sim, pt: number): Say {
  const dn = s.chain ? 'LED 1' : DEVS[s.sel[0]].name,
    cs = s.chain ? 'CS' : `CS${s.sel[0] + 1}`;
  if (pt < s.tCs) return { t: '待機 ― CS は High、MISO はどの機器も出力なし', w: null };
  if (pt >= s.tUp)
    return s.chain
      ? { t: 'CS ↑ 終了 ― 押し込まれたバイトで LED が点灯', w: null }
      : { t: `${cs} ↑ 終了 ― ${dn}は MISO から離れる`, w: null };
  if (!s.chain && s.c.both)
    return { t: `CS${s.sel[0] + 1} と CS${s.sel[1] + 1} が両方 Low ― 2 台が MISO に同時に出力`, w: 'x' };
  let last = null;
  for (const e of s.edges) if (e.t <= pt) last = e;
  if (!last) return { t: s.chain ? 'CS ↓ ― 3 台をまとめて選択' : `${cs} ↓ ― ${dn}を選択`, w: 'm' };
  const arr = last.rise ? '↑' : '↓';
  if (last.rise !== sampleRising(s.c.mode)) {
    const mo = valAt(s.lines.mosi, pt).v,
      mi = valAt(s.lines.miso, pt).v;
    return { t: `SCK ${arr} 次のビットを出力 ― MOSI ${lv(mo)}・MISO ${lv(mi)}`, w: 'm' };
  }
  const ms = s.samples.find((x) => x.i === 0 && x.e === last),
    listen = s.chain ? 1 : s.sel[0] + 1,
    ss = s.samples.find((x) => x.i === listen && x.e === last);
  /* 理由は結果の欄と同じ判定で決める。z と idle の読み取りは、最初のビットがマスタへまだ届いていない */
  const res = resultOf(s),
    unsent = ms?.b.why === 'z' || ms?.b.why === 'idle',
    mBad = !!ms && (unsent || missed(ms.b));
  /* バイトの終わりのエッジでは、受け取った 2 つの値を並べる */
  const bitNo = Math.floor(last.j / 2) + 1,
    n = bitNo / 8 - 1,
    a = s.devs[0].got[n],
    b = s.devs[listen].got[n],
    swap =
      bitNo % 8 === 0 && a !== undefined && b !== undefined
        ? `${n + 1} バイト目の交換 ― マスタ ${hex(a)}・${dn} ${hex(b)}`
        : undefined;
  /* ビットの順も理由のときは、このエッジの遅れより先に順を挙げる。遅れは前後のエッジで挙がる */
  if (swap && res.endsWith('order') && orderMattersAt(s, n)) return { t: `${swap}（順が逆）`, w: 'x' };
  if (res.startsWith('late-hop') && (mBad || s.samples.some((x) => x.e === last && x.i > 1 && missed(x.b))))
    return { t: `SCK ${arr} 読み取り ― MISO も LED 間の受け渡しも遅れで間に合わない`, w: 'x' };
  /* モードも理由のとき、最初の読み取りは遅れが無くても機器の最初のビットより前なので、モードを挙げる */
  const first = ms === s.samples.find((x) => x.i === 0),
    modeLate = res.startsWith('mode-late');
  if (res.includes('late') && mBad && !(modeLate && first)) {
    const lag = lagOf(s);
    const why = unsent
      ? 'MISO の遅れで、最初のビットがまだ届かない'
      : ms?.b.why === 'race'
        ? 'MISO の遅れで読み取りと重なり、値は不定'
        : `MISO の遅れが${lag > 1 ? ` ${lag - 1} クロック` : '半周期'}を超え、${lag} つ前のビット`;
    return { t: `SCK ${arr} 読み取り ― ${why}`, w: 'x' };
  }
  /* 読むエッジが機器と逆なら、機器は読むのと同じエッジで MISO を変える。理由はエッジで、遅れの大小は関わらない
     （res は読むエッジの向きを持たないので、ここで直接見る）。
     機器が最初のビットを出す前の読み取りは、下で機器の側から挙げる。バイトの終わりは交換の一言（失敗の色）に任せる */
  if (!sameReadEdge(s) && !s.modeOk && !swap && mBad && ms?.b.why !== 'idle')
    return { t: `SCK ${arr} 読み取り ― ${dn}と読むエッジが逆で、MISO が変わるエッジを読む`, w: 'x' };
  if (ms?.b.why === 'idle' || (modeLate && first && unsent))
    return { t: `SCK ${arr} 読み取り ― ${dn}は最初のビットをまだ出していない`, w: 'x' };
  if (swap) return { t: swap, w: s.errM || s.errS ? 'x' : 's' };
  const mv = ms ? (ms.b.why ? '?' : ms.b.v) : '–',
    sv = ss ? ss.b.v : '–';
  return { t: `SCK ${arr} 読み取り ― ${dn}が MOSI ${sv}、マスタが MISO ${mv}`, w: 's' };
}
