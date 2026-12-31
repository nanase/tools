/** 再生位置の見出しと、起きていることの 1〜2 文 */

import { V_RESET } from './sensor';
import {
  at,
  type Byte,
  byteAt,
  correct,
  expected,
  isSign,
  mixed,
  type Name,
  type Rec,
  slotAt,
  target,
  waiting,
} from './sim';

export const degrees = (t: number): string => `${t < 0 ? '−' : ''}${Math.abs(t).toFixed(1)}`;
/** 途中の温度。小数点以下が 2 桁以上あればそのまま */
export const partialText = (v: number): string => (Number.isInteger(v * 10) ? v.toFixed(1) : String(v));
export const weightText = (w: number): string => (isSign(w) ? '符号' : w >= 1 ? String(w) : `1/${1 / w}`);

const MEANING: Partial<Record<Name, string>> = {
  'Skip ROM': '全センサが対象',
  'Match ROM': 'センサを 1 台指定',
  'Convert T': '温度の測定を開始',
  'Read Scratchpad': '測定結果の読み出し',
};
/** 波形の見出し。i は slotAt の値 */
export function heading(r: Rec, i: number): string {
  if (i < 0) return '通信開始前';
  const s = r.slots[i],
    b: Byte = byteAt(r, i);
  if (b.n === 1) return b.name;
  let name: string = b.side === 's' ? b.name.replace('）', 'バイト）') : b.name;
  if (b.name === 'ROM コード') {
    const first = r.bytes.findIndex((x) => x.name === b.name);
    name += ` ${s.byte - first + 1} バイト目`;
  } else if (MEANING[b.name]) name += `（${MEANING[b.name]}）`;
  return `${name}の ${s.j + 1} ビット目`;
}

export interface Line {
  text: string;
  /** 色: 正しく読み取れた・読み違い */
  tone?: 'ok' | 'bad';
}
const bad = (text: string): Line => ({ text, tone: 'bad' });

export function say(r: Rec, t: number): Line {
  const { c } = r,
    k = target(c),
    who = c.n === 2 ? `センサ ${k + 1} ` : 'センサ';
  if (t >= r.dur) {
    const got = `${degrees(r.temp)} °C`;
    if (correct(r)) return { text: `${who}から ${got} を読み取りました。`, tone: 'ok' };
    /* 命令を受信できないセンサは何も送らない。電圧の上昇も遅いので、マイコンはどのビットも 0 と読む */
    if (r.slots.some((s) => s.kind === 'read' && s.sent[k] === null))
      return bad(
        `${mixed(c) ? 'センサ' : who}が応答せず、電圧の上昇も遅いため、${got} になりました。ケーブルを短くしてください。`,
      );
    if (mixed(c) && r.slots.every((s, i) => s.kind !== 'read' || s.bit === expected(r, i)))
      return bad(`2 台が同時に送信したため、${got} になりました。「読み取るセンサ」で 1 台を選んでください。`);
    return bad(`電圧が十分に上がる前に読み取ったため、${got} になりました。ケーブルを短くしてください。`);
  }
  const i = slotAt(r, t);
  if (i < 0)
    return { text: 'データ線はプルアップ抵抗で High になっています。センサもこの線の電力で動きます（寄生電源）。' };
  return trouble(r, i, t) ?? normal(r, i);
}

/** 長いケーブルで、通信が手順のとおりに進まないとき */
function trouble(r: Rec, i: number, t: number): Line | null {
  const s = r.slots[i],
    all = r.vc.map((_, k) => k),
    /* 通信の相手。どのセンサか決まる前は全部 */
    to = mixed(r.c) || i < r.second ? all : [target(r.c)],
    who = r.c.n === 1 ? 'センサ' : to.length > 1 ? 'センサ' : `センサ ${to[0] + 1} `;
  if (s.kind === 'reset')
    return s.bit ? bad('電圧の上昇が遅く、プレゼンスパルスがマイコンの読み取りに間に合いません。') : null;
  if (s.kind === 'convert')
    return to.every((k) => r.measured[k])
      ? null
      : bad(`${who}は Convert T を正しく受信できず、温度を測定していません。`);
  if (all.some((k) => at(r.vc[k], t) < V_RESET))
    return bad('コンデンサを十分に充電できず、電圧が 1.8 V を下回りました。電圧が戻るとセンサは再起動します。');
  if (s.kind === 'read') {
    if (to.some((k) => s.sent[k] === null))
      return bad(`${who}は命令を正しく受信できず、温度を送信していません。電圧の上昇も遅く、0 と読み取ります。`);
    return s.bit === expected(r, i)
      ? null
      : bad('電圧の上昇が遅く、マイコンが読み取るときに High まで上がっていません。1 が 0 になります。');
  }
  if (all.some((k) => presenceIn(r, i, k)))
    return bad('Low が長く続いたため、センサがリセットパルスと判断し、プレゼンスパルスを送信しています。');
  if (to.every((k) => s.took[k] === s.bit)) return null;
  if (to.some((k) => s.took[k] !== null && s.took[k] !== s.bit))
    return bad('電圧の上昇が遅く、センサが読み取るときに High まで上がっていません。1 が 0 になります。');
  if (to.every((k) => waiting(r, k, s.t)))
    return bad(`${who}は命令を正しく受信できず、次のリセットパルスを待っています。`);
  return bad(`直前のビットの後に電圧が High まで上がらず、${who}はこのビットを受信できません。`);
}
/** 書き込みのビットの間に、センサ k が Low を出力するか */
function presenceIn(r: Rec, i: number, k: number): boolean {
  const s = r.slots[i];
  for (let q = s.t; q < s.end; q++) if (at(r.low, q) & (1 << k)) return true;
  return false;
}

function normal(r: Rec, i: number): Line {
  const s = r.slots[i];
  if (s.kind === 'reset')
    return { text: 'マイコンがリセットパルス（480 µs の Low）を送ると、センサがプレゼンスパルスで応答します。' };
  if (s.kind === 'convert')
    return {
      text: '測定中はセンサの消費電流が増えるため、マイコンがデータ線を 5 V に直接接続します（強いプルアップ）。',
    };
  if (s.kind === 'write')
    return {
      text: s.bit
        ? 'マイコンが 1 を送信します。6 µs だけ Low にするので、センサが読み取るときは High です。'
        : 'マイコンが 0 を送信します。60 µs の間 Low にするので、センサが読み取るときも Low です。',
    };
  const both = mixed(r.c);
  if (both && s.sent[0] !== s.sent[1]) {
    const zero = s.sent.indexOf(0) + 1;
    return bad(
      `センサ ${zero} が 0 を送信してデータ線を Low にするため、センサ ${3 - zero} が送信した 1 は読み取れません。`,
    );
  }
  const who = both ? '2 台とも ' : r.c.n === 2 ? `センサ ${target(r.c) + 1} が ` : 'センサが ';
  return {
    text: s.bit
      ? `${who}1 を送信します。マイコンが Low にするのは 6 µs だけで、その後データ線は High に戻ります。`
      : `${who}0 を送信します。マイコンが Low にした後も、センサがデータ線を Low に保ちます。`,
  };
}
