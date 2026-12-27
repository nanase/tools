/** 映像の左上に出す、今の段階の短い文 */
import { OPEN, START } from './dims';
import type { Sim } from './sim';

/** 遮断かんが下り始めるまでの、検知と警報の段階の終わり */
const SENSE = 3.4,
  WARN = 8.4;
/** since は「もしも」の今の段階に入ってからの時間。戻り値は [文, 添える数値] */
export function say(sim: Sim, xray: boolean, since: number): readonly [string, string] {
  const eta = sim.eta(),
    left = eta === null ? '' : `列車まで ${Math.max(0, Math.ceil(eta))} 秒`;
  if (sim.story === 'escape') return [escaping(sim), sim.step >= 2 && sim.step < 5 ? left : ''];
  if (sim.story)
    return [
      stopping(sim, since),
      sim.step === 4 && sim.trains[0] ? `時速 ${Math.round(sim.trains[0].v * 3.6)} km` : '',
    ];
  return xray ? inside(sim, eta, left) : usual(sim, eta, left);
}
function usual({ alarm, th }: Sim, eta: number | null, left: string): readonly [string, string] {
  if (alarm < 0) return [th < OPEN ? '遮断かんが上がります' : '通行できます', ''];
  if (eta === null) return ['列車が通過しています', ''];
  return [alarm < WARN ? '警報が鳴り始めました' : th > 0 ? '遮断かんが下ります' : '遮断が終わりました', left];
}
function inside(sim: Sim, eta: number | null, left: string): readonly [string, string] {
  const { alarm, th } = sim;
  if (!sim.power) return ['電源が切れると、自分の重さで下りる', ''];
  if (alarm < 0) {
    if (th < OPEN) return ['モータが逆に回り、遮断かんを上げる', ''];
    return [sim.trains.some((q) => q.s < -START) ? '列車が警報開始点へ近づく' : '列車を待っています', ''];
  }
  if (alarm < SENSE) return ['車軸が左右のレールを電気でつなぐ', left];
  if (alarm < WARN) return ['検知の信号で器具箱が警報機を動かす', left];
  if (th > 0) return ['モータが歯車を回し、遮断かんを下ろす', left];
  return eta === null ? ['最後尾が抜けると、警報が止まる', ''] : ['ブレーキが遮断かんを水平に保つ', left];
}
function escaping({ step, th, bend }: Sim): string {
  if (step < 1) return '';
  if (step === 1) return '前の車が進まず、踏切の中で停止';
  if (step === 2) return th < OPEN ? '遮断かんが下りる' : '警報が鳴り始める';
  if (step === 3) return bend[1] > 0.04 ? '遮断かんの根元が曲がり、車が通れる' : '遮断かんを車でゆっくり押す';
  return step === 4 ? '車が踏切の外へ出る' : '列車が通過し、遮断かんが上がる';
}
function stopping(sim: Sim, since: number): string {
  const { step, cut } = sim;
  if (step < 1) return '';
  if (step === 1) return '踏切の中で車が動かなくなる';
  if (step === 2) return '車を残し、急いで外へ出る';
  if (step === 3) return since > 2.8 ? '特殊信号発光機が赤く光る' : '非常ボタンを押す';
  if (step === 4) return cut ? '列車が踏切の手前で止まる' : '運転士が赤い光を見てブレーキ';
  if (step === 5) return `踏切の ${sim.stopAt} m 手前で停止`;
  if (step === 6) return (sim.hero?.s ?? 0) > 3.2 ? '遮断かんを持ち上げ、車を外へ押す' : '係員が列車の停止を確かめる';
  if (step === 8) return '列車が通り、遮断かんが上がる';
  if (cut <= 2) return '列車が警笛を鳴らして動き出す';
  if (cut === 3) return '列車がゆっくり踏切へ近づく';
  return (sim.trains[0]?.s ?? 0) > -6 ? '列車が踏切を通る' : '踏切の手前で、もう一度警笛を鳴らす';
}
