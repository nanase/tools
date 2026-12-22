import { mod, P, pl, r1 } from '../draw';

export const loop = 3;

/* 目の高さ 3 m、道の真ん中から見た眺め。z m 先の地面の点を画面に移す */
const HY = 15,
  F = 59,
  EYE = 3,
  RUN = 40,
  Y1 = 45,
  px = (X: number, z: number): number => 60 + (X * F) / z,
  gy = (z: number): number => HY + (EYE * F) / z;
const PX = 7 / 3,
  ZN = (EYE * F) / (Y1 - HY);
/** 道の両側の木の位置 [m]。20 m ごとにくり返す */
const TREE = 20,
  TX = 8.2,
  TW = 2.6,
  TH = 5.8;
const ridge = (x: number): number => HY - 3 - 2.6 * Math.sin(x * 0.075 + 0.5) - 1.6 * Math.sin(x * 0.19);

/** 画素の中心の 1 点だけを読む（最近傍）。a 線・r 縁石・k 木・g 道・m 山 */
const sample = (x: number, y: number, go: number): string => {
  for (let k = 0; k < 4; k++) {
    const z = TREE * (k + 1) - mod(go, TREE) + 1;
    if (z < 7) continue;
    const X = ((x - 60) * z) / F + TX,
      h = EYE - ((y - HY) * z) / F;
    if (h > 0 && h < TH && Math.abs(X) < (h < 1.3 ? 0.45 : (TW * (TH - h)) / (TH - 1.3))) return 'k';
  }
  if (y <= HY) return y > ridge(x) ? 'm' : '';
  const z = (EYE * F) / (y - HY),
    X = Math.abs(((x - 60) * z) / F),
    w = z + go;
  if (X > 1.05 && X < 1.45) return mod(w, 10) < 5 ? 'a' : 'g';
  if (X > 3.2 && X < 3.7) return 'a';
  if (X >= 3.7 && X < 4.4) return mod(w, 5) < 2.5 ? 'r' : 'g';
  return X < 3.7 ? 'g' : '';
};
const quad = (Xa: number, Xb: number, z0: number, z1: number): string =>
  `${pl([
    [px(Xa, z0), gy(z0)],
    [px(Xb, z0), gy(z0)],
    [px(Xb, z1), gy(z1)],
    [px(Xa, z1), gy(z1)],
  ])}Z`;

/* テクスチャのフィルタ: 真ん中の境目の左は 1 画素に 1 点だけを読む道路で、遠くの破線と縁石が崩れてちらつく。
   右はならして読む道路で、遠くの縞は平均の濃さに溶ける */
export function art(t: number): string {
  const u = mod(t, loop),
    /* 左だけを 1 秒 12 コマに区切る */
    go = (RUN * Math.floor(u * 12 + 1e-9)) / (12 * loop) + 5,
    gr = (RUN * u) / loop + 5,
    run: Record<string, string> = { a: '', r: '', k: '', g: '', m: '' };
  for (let j = 0; j < 18; j++) {
    const y = 3 + j * PX;
    let c0 = '',
      i0 = 0;
    for (let i = 0; i <= 24; i++) {
      const c = i < 24 ? sample(4 + (i + 0.5) * PX, y + PX / 2, go) : '';
      if (c === c0) continue;
      if (c0) run[c0] += `M${r1(4 + i0 * PX)} ${r1(y)}H${r1(4 + i * PX)}v${PX}H${r1(4 + i0 * PX)}Z`;
      c0 = c;
      i0 = i;
    }
  }
  let s =
    P('fc', run.g, ' style="opacity:.32"') +
    P('fc', run.m, ' style="opacity:.22"') +
    P('fr', run.r, ' opacity=".75"') +
    P('fa', run.a) +
    P('fb', run.k, ' opacity=".6"');
  /* 右半分。FAR より先の縞は平均の濃さの 1 枚にする */
  const FAR = 34,
    far = 500;
  let dash = '',
    kerb = '',
    hill = `M60 ${HY}`;
  for (let k = 0; k < 6; k++) {
    const a = k * 10 - mod(gr, 10);
    if (a + 5 > ZN && a < FAR) dash += quad(1.05, 1.45, Math.max(ZN, a), Math.min(FAR, a + 5));
  }
  for (let k = 0; k < 9; k++) {
    const a = k * 5 - mod(gr, 5);
    if (a + 2.5 > ZN && a < FAR) kerb += quad(3.7, 4.4, Math.max(ZN, a), Math.min(FAR, a + 2.5));
  }
  for (let x = 60; x <= 116; x += 4) hill += `L${x} ${r1(ridge(x))}`;
  let r =
    P('fc', `${hill}V${HY}Z`, ' style="opacity:.22"') +
    P('fc', quad(0, 4.4, ZN, far), ' style="opacity:.32"') +
    P('fr', quad(3.7, 4.4, FAR, far), ' opacity=".4"') +
    P('fr', kerb, ' opacity=".75"') +
    P('fa', quad(1.05, 1.45, FAR, far), ' opacity=".5"') +
    P('fa', dash + quad(3.2, 3.7, ZN, far));
  let tree = '';
  for (let k = 3; k >= 0; k--) {
    const z = TREE * (k + 1) - mod(gr, TREE) + 1;
    if (z < 7) continue;
    const f = F / z,
      cx = px(TX, z),
      top = HY - (TH - EYE) * f,
      mid = HY + (EYE - 1.3) * f;
    tree += `M${r1(cx)} ${r1(top)}L${r1(cx + TW * f)} ${r1(mid)}H${r1(cx + 0.35 * f)}V${r1(gy(z))}H${r1(cx - 0.35 * f)}V${r1(mid)}H${r1(cx - TW * f)}Z`;
  }
  r += P('fb', tree, ' opacity=".6"');
  s += `<svg x="60" y="3" width="56" height="42" viewBox="60 3 56 42">${r}</svg>`;
  return `${s}${P('hl', 'M60 3V45')}${P('c', 'M60 3V45M4 3H116V45H4Z')}`;
}
