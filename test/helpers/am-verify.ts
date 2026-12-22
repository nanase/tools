/** AM ラジオの場面ごとの確かめの値（試作の ?verify の 1 行）。測るので重い。テストだけが使う */
import { measure } from '../../src/tools/am-radio/measure';
import { SCENES, sceneSetup } from '../../src/tools/am-radio/scenes';
import { solve } from '../../src/tools/am-radio/setup';

/** 場面の確かめの値。数は小数 1 桁に丸める */
export interface VerifyRow {
  scene: string;
  hour: number;
  /** 電界強度 [dBµV/m] */
  E: number;
  /** CNR（cnAll）[dB] */
  cnr: number;
  /** 空間波が聞こえるか（A 局の空間波か、入れた混信の局の空間波が、雑音より 3 dB 以上強い） */
  sky: boolean;
  /** 入れた混信の局の数 */
  intf: number;
  /** 揺らぎの時刻 0 で測った SINAD [dB]。同期検波がロックしていなければ null */
  sinad: number | null;
}

/** i 番目の場面の確かめの値を返す */
export function verifyRow(i: number): VerifyRow {
  const st = sceneSetup(i),
    r = solve(st),
    ms = measure(r.params, { t0: 0 }),
    { info, nEff } = r;
  return {
    scene: SCENES[i].name,
    hour: st.hour,
    E: +info.E.toFixed(1),
    cnr: +r.est.cnAll.toFixed(1),
    sky:
      (info.Es >= nEff + 3 && info.Es >= info.Eg - 14) ||
      info.intf.some((x, k) => (k ? st.c.on : st.b.on) && x.Es >= nEff + 3 && x.Es > x.Eg),
    intf: (st.b.on ? 1 : 0) + (st.c.on ? 1 : 0),
    sinad: ms.sinad === null ? null : +ms.sinad.toFixed(1),
  };
}
