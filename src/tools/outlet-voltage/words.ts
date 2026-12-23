/** メニューの項目・状態を言う 1 句・棒を置ける所の名前・数値の書き方 */
import type { PickItem } from '@lib/ui/pick-menu';
import { APPLIANCE, type Circuit, type Fault, MIS_ROOM, ROOMS, type RoomIndex, type Terminal } from './circuit';
import type { Grade, SystemKey } from './supply';

export const volts = (v: number): string => `${Math.round(v)} V`;
export const amps = (a: number): string =>
  a >= 100
    ? `${Math.round(a)} A`
    : a >= 1
      ? `${a.toFixed(1)} A`
      : `${a >= 0.01 ? Math.round(a * 1000) : (a * 1000).toFixed(1)} mA`;

export const GRADE: Readonly<Record<Grade, string>> = { ok: '正常', over: '過電圧', under: '電圧不足' };
/** 波形の縦線に添える名前 */
export const EVENT: Readonly<Record<Fault, string>> = {
  none: '元どおり',
  cut: '中性線が切れた',
  mis: 'つなぎ間違い',
  leak: '漏電',
};

export function terminalName(c: Circuit, t: Terminal): string {
  if (t === 'ground') return '大地';
  if (t === 'case') return 'ストーブの外箱';
  if (t[0] === 't') return `変圧器の ${t.slice(1)}`;
  const r = c.rooms[Number(t[1]) as RoomIndex];
  return `${APPLIANCE[r.appliance]}の${t[2] === 'L' ? '活線' : r.back === 'N' ? '中性線' : 'もう 1 本'}の穴`;
}

/** 図の中の「場面」のメニュー */
export const PLACES: readonly PickItem<SystemKey>[] = [
  { v: 'jp', name: '日本の家', note: '単相 3 線式 100/200 V・アースは大地へ' },
  { v: 'v', name: '日本の店・工場', note: '三相 4 線式 100/200 V・アースは大地へ' },
  { v: 'us', name: 'アメリカ', note: '単相 3 線式 120/240 V・アースは中性線へ' },
  { v: 'eu', name: 'ヨーロッパ', note: '三相 4 線式 230/400 V・アースは中性線へ' },
];
/** 図の中の「もしも」のメニュー */
export const FAULTS: readonly PickItem<Fault>[] = [
  { v: 'none', name: 'なし', note: 'ふだんの配線' },
  { v: 'cut', name: '中性線が切れる', note: '電柱から家までの間で断線' },
  { v: 'mis', name: 'つなぎ間違い', note: '電球のコンセントの中性線側を L2 に接続' },
  { v: 'leak', name: '漏電', note: 'ストーブの中の活線が外箱に接触' },
];
const nameOf = <V extends string>(items: readonly PickItem<V>[], v: V): string =>
  items.find((o) => o.v === v)?.name ?? '';
/** 選んでいる場面と「もしも」の名前 */
export const situation = ({ system, fault }: Circuit): string =>
  nameOf(PLACES, system) + (fault === 'none' ? '' : `・${nameOf(FAULTS, fault)}`);

/** 切れた物の名前 */
export const TRIPPED: Readonly<Record<Exclude<Circuit['tripped'], ''>, string>> = {
  elb: '漏電遮断器',
  mcb: 'ブレーカ',
  guard: '中性線欠相保護',
};

/** 人の体を通る電流の感じ方。IEC 60479 の区分を大まかにまとめた */
const feeling = (a: number): string =>
  a < 0.0005 ? '感じない' : a < 0.01 ? 'ぴりっと感じることがある' : a < 0.03 ? '手が離せなくなる' : '命に関わる';

/** 活線どうしの間の電圧の書き方。ヨーロッパの 400 V は、√3 × 230 V を丸めた呼び方 */
const lineVolts = (c: Circuit): string => `${c.system === 'eu' ? '約 ' : ''}${c.supply.line} V`;
const appliances = (c: Circuit, is: (i: RoomIndex) => boolean): string[] =>
  ROOMS.filter(is).map((i) => APPLIANCE[c.rooms[i].appliance]);

function cut(c: Circuit): string {
  if (c.tripped) return '過電圧を見つけて 1 秒以内に遮断';
  const fed = (i: RoomIndex) => c.rooms[i].back === 'N',
    used = appliances(c, (i) => fed(i) && c.works(i)),
    rest = appliances(c, (i) => fed(i) && !c.works(i)),
    broken = appliances(c, (i) => c.broken[i]),
    /* アースを中性線につなぐ方式では、家電の外箱にも電圧が出る。中性線に電流を流す家電がなければ出ない */
    hazard = !c.supply.toGround && c.earth && used.length ? '。外箱にも電圧' : '';
  if (broken.length) return `${broken.join('と')}が故障。中性線を直すまで、交換しても故障のおそれ${hazard}`;
  if (!used.length) return '中性線を使う家電がすべて切れていて、電圧の片寄りなし';
  if (used.length === 1)
    return `${used[0]}に電流が流れず、${rest.join('と')}のコンセントに${spaced(lineVolts(c))}${hazard}`;
  return used.length === 3
    ? `中性線の電圧がずれ、消費電力の小さい電球とテレビが過電圧${hazard}`
    : `${used.join('と')}で${spaced(lineVolts(c))} を分け合い、${used.includes('電球') ? '電球' : 'テレビ'}が過電圧${hazard}`;
}
const spaced = (s: string): string => (/^\d/.test(s) ? ` ${s}` : s);

function mis(c: Circuit): string {
  if (c.broken[MIS_ROOM]) return '電球が故障。つなぎ直すまで、交換しても再び故障';
  return c.guard && c.supply.toGround
    ? '電球に 200 V。分電盤では 100 V のままで、中性線欠相保護は遮断せず'
    : `中性線でなく L2 につながり、電球に${spaced(lineVolts(c))}`;
}
function leak(c: Circuit): string {
  const { leak: q, elb, earth } = c;
  if (c.tripped === 'mcb') return 'アースから中性線へ大きな電流が流れ、すぐに遮断';
  if (c.tripped) {
    if (!earth) return '人を通った電流を見つけ、0.1 秒以内に遮断';
    return `アースへ漏れた電流を見つけ、${c.touch ? '0.1 秒以内' : '人が触れる前'}に遮断`;
  }
  if (c.touch)
    return `人に ${amps(q.body)}、${feeling(q.body)}大きさ${c.wet ? '。洗面所やお風呂場で起こりやすい状態' : elb && !earth ? '。30 mA 未満で遮断せず' : ''}`;
  return earth
    ? `電流が ${amps(q.amps)} と小さくブレーカは遮断せず、外箱に ${volts(q.volts)}`
    : `見た目は変わらないまま、外箱に ${volts(q.volts)}`;
}
const normal = (c: Circuit): string =>
  `中性線と${c.system === 'v' ? ' L1・L2 ' : '活線'}の間が ${c.supply.nominal} V、活線どうしの間が${spaced(lineVolts(c))}`;

/** 今の状態を短く言う 1 句 */
export const brief = (c: Circuit): string => ({ none: normal, cut, mis, leak })[c.fault](c);
