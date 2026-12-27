/** 6 つの段の名前と説明 */
import { NR, type Opt, peak, type Run } from './model';

/** 段の名前と、波形の横の幅 */
export const STAGES = [
  { name: 'コンセント', span: '20 ms' },
  { name: '整流', span: '20 ms' },
  { name: '平滑', span: '20 ms' },
  { name: 'スイッチング', span: '46 µs' },
  { name: '変圧', span: '46 µs' },
  { name: '出力', span: '20 ms' },
] as const;
/** 出力の電圧がこれを下回ると足りず、上回ると高すぎるとみなす [V]（USB の 5 V の ±5 % と +10 %） */
export const LOW = 4.75,
  HIGH = 5.5;

/** 平滑コンデンサがないときの、スイッチの周期で見る波形の補足 */
const AT_PEAK = '波形はコンセントの電圧が山のときのものです。';

function output(o: Opt, r: Run): string {
  if (!o.fb) return '自動調整がないとコンセントの電圧や機器が使う電流によって出力電圧が変わります。';
  if (o.cap) return 'もう一度整流と平滑をして 5 V の直流にします。電圧はスイッチのオン時間で自動調整します。';
  return r.outMin < LOW
    ? '波の谷で電気が足りなくなり、5 V を保てません。'
    : '機器が使う電流が少ないので、波の谷の間も出力コンデンサの電気で 5 V を保てます。';
}
/** 段 i の説明 */
export function lineOf(i: number, o: Opt, r: Run): string {
  switch (i) {
    case 0:
      return `プラスとマイナスが 1 秒に 50 回入れ替わる交流です。最大値は ${Math.round(peak(o.vac))} V です。${o.vac} V は、同じ熱を出す直流の電圧に直した実効値です。`;
    case 1:
      return '4 本のダイオードでマイナス側の波をプラス側に折り返します。';
    case 2:
      return o.cap
        ? '平滑コンデンサにためた電気で波の谷を埋めて直流に近づけます。'
        : '平滑コンデンサがないと波の谷がそのまま残ります。';
    case 3:
      return `スイッチが 1 秒に 6 万 5 千回、トランスへの電流をオン・オフします。${o.cap ? 'オフの間はトランスの電圧が逆向きになります。' : AT_PEAK}`;
    case 4:
      return `オンの間にトランスへためたエネルギーを、オフの間に 5 V 側へ渡します。${o.cap ? `5 V 側のコイルは巻数が ${NR} 分の 1 で、電圧も低くなります。` : AT_PEAK}`;
    default:
      return output(o, r);
  }
}
/** 最も長い説明。高さを先に取るのに使う */
export const LONGEST =
  'プラスとマイナスが 1 秒に 50 回入れ替わる交流です。最大値は 999 V です。999 V は、同じ熱を出す直流の電圧に直した実効値です。';
