/** フォーカシングマスクのページの計算結果: マスクごとの読み値と、臨界焦点範囲・感度・HFD・格子の寸法 */

import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { LAMBDA } from './cond';
import { hfd } from './measure';
import { readAt } from './panels';
import { sig } from './params';
import { sgn } from './plot';
import { V } from './state';
import { DASH, rv, sg3 } from './text';

export function results(meas: number | null, Y: Float64Array | null, n: number, bf: number): void {
  const c = V.C,
    pitch = c.cam.pitch,
    r = readAt(V.dz),
    /* 1 µm のピントのずれあたりの読み値の変化（収差による一定のずれを除く） */
    g = (readAt(100)[0] ?? 0) / 100 - (readAt(0)[0] ?? 0) / 100,
    h0 = V.ref?.hfd ?? 0,
    hfdNow =
      c.kind === 'none' && Y ? hfd(Y, n) * pitch : Math.sqrt(h0 * h0 + (Math.abs(V.dz) / (c.N * Math.SQRT2)) ** 2);
  let mt = '',
    mv = '',
    ms = '',
    et = '',
    ev = '',
    es = '',
    miniE = '',
    miniX = '';
  const where = (z: number) =>
    Math.abs(z) <= c.cfz
      ? '臨界焦点範囲の中。ピントは合っています'
      : z > 0
        ? `臨界焦点範囲の外。センサが焦点より奥にあります。${Math.round(Math.abs(z))} µm 手前へ送ってください`
        : `臨界焦点範囲の外。センサが焦点より手前にあります。${Math.round(Math.abs(z))} µm 奥へ送ってください`;
  switch (c.kind) {
    case 'bahtinov': {
      const est = meas != null && g ? meas / g : null;
      mt = 'ピントのずれ（光条から推定）';
      mv = est == null ? DASH : rv(sgn(est), 'µm');
      ms =
        est != null
          ? where(est)
          : c.obj || c.src === 'image'
            ? '光源が星のときだけ測ります'
            : '光条が像の外へ出ていて測れません';
      et = '中央の光条のずれ e';
      ev = meas == null ? DASH : rv(sg3(meas / pitch), 'px');
      es = meas == null ? '' : `${sg3(meas)} µm（幾何光学の予測 ${sg3(r[0])} µm）`;
      miniE = meas == null ? DASH : `${sg3(meas / pitch)} px`;
      miniX = est == null ? DASH : `${sgn(est)} µm`;
      break;
    }
    case 'tri':
      mt = '3 組の光条のずれ（幾何光学）';
      mv = rv(r.map((v) => sg3(v)).join(' / '), 'µm');
      ms = `3 組の差 ${(Math.max(...r) - Math.min(...r)).toFixed(2)} µm。光軸が合っていればそろいます`;
      et = '光条のずれ（扇 1）';
      ev = rv(sg3(r[0] / pitch), 'px');
      es = `${sg3(r[0])} µm`;
      miniE = `${sg3(r[0] / pitch)} px`;
      break;
    case 'carey':
      mt = '2 つの X の間隔（幾何光学）';
      mv = rv(sg3(r[0]), 'µm');
      ms = '2 つの X が重なるとピントが合います';
      et = '2 つの X の間隔';
      ev = rv(sg3(r[0] / pitch), 'px');
      es = `${sg3(r[0])} µm`;
      miniE = `${sg3(r[0] / pitch)} px`;
      break;
    case 'hartmann':
    case 'scheiner':
      mt = '穴の像の間隔（幾何光学）';
      mv = rv(sig(r[0], 3, true), 'µm');
      ms = c.kind === 'scheiner' ? '2 つの像の並びは手前と奥で同じ' : '三角形の向きは手前と奥で逆';
      et = '穴の像の間隔';
      ev = rv(sig(r[0] / pitch, 3, true), 'px');
      es = `${sig(r[0], 3, true)} µm`;
      miniE = `${sig(r[0] / pitch, 3, true)} px`;
      break;
    default:
      mt = '星像の大きさ HFD';
      mv = rv(sig(hfdNow, 3, true), 'µm');
      ms = 'マスクなしではピントの手前と奥を区別できません';
      et = '星像の大きさ HFD';
      ev = rv(sig(hfdNow / pitch, 3, true), 'px');
      es = `${sig(hfdNow, 3, true)} µm`;
  }
  txt('#o-mt', mt);
  html('#o-mv', mv);
  txt('#o-ms', ms);
  txt('#o-et', et);
  html('#o-ev', ev);
  txt('#o-es', es);
  html('#o-cfz', rv(`±${sig(c.cfz, 3, true)}`, 'µm'));
  txt('#o-st', '感度');
  if (g) {
    html('#o-sv', rv(sig(Math.abs(pitch / g), 3, true), 'µm/px'));
    txt('#o-ss', '読み値 1 画素あたりのピントのずれ');
  } else {
    html('#o-sv', DASH);
    txt('#o-ss', 'マスクなしでは読み値がありません');
  }
  html('#o-hfd', rv(sig(hfdNow, 3, true), 'µm'));
  const grating = c.kind === 'bahtinov' || c.kind === 'tri' || c.kind === 'carey',
    B = bf;
  if (grating) {
    html('#o-ord', rv(sig(LAMBDA * B, 3, true), 'µm'));
    txt('#o-ords', `λ × バーティノフ係数（${sig((LAMBDA * B) / pitch, 3)} px）`);
    html('#o-per', rv(sig(c.f / B, 3, true), 'mm'));
    txt('#o-pers', `f ÷ ${sig(B, 3)}（口径に ${Math.round(c.D / (c.f / B))} 本）`);
  } else {
    html('#o-ord', DASH);
    txt('#o-ords', '格子がありません');
    html('#o-per', DASH);
    txt('#o-pers', '格子がありません');
  }
  txt('#mZ', `${sgn(V.dz)} µm`);
  txt('#mE', miniE || DASH);
  txt('#mX', miniX || DASH);
  $('#mXl').hidden = c.kind !== 'bahtinov';
  $('#mEl').hidden = !r.length;
}
