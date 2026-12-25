import { P, pl, r1, TAU } from '../draw';

/* 手ぶれ補正: 揺れて傾くカメラ。青い補正レンズが上下に動き、光はいつもセンサーの真ん中に集まる */
export const loop = 4;
/** 先頭のレンズ・補正レンズ・センサーの位置と、光の軸の高さ */
const F = 34,
  I = 56,
  S = 101,
  CY = 25,
  /** いちばん大きな傾き [°] */
  SWING = 9;
/** 手の揺れ −1〜1 */
const shake = (t: number): number => {
  const a = (TAU * t) / loop;
  return 0.6 * Math.sin(2 * a + 2.1) + 0.28 * Math.sin(5 * a + 0.3) + 0.14 * Math.sin(8 * a);
};
const lens = (x: number, h: number, w: number): string => `M${x} ${-h}Q${x - w} 0 ${x} ${h}Q${x + w} 0 ${x} ${-h}Z`;
/** カメラの輪郭。左が鏡筒、右がボディで、上にファインダーの山とシャッターのボタンがある */
const CAMERA = 'M77 -13H26V13H77V14.5H113V-15H107V-17.5H102V-15H99L96.5 -20H86L83 -15H77Z';

export function art(t: number): string {
  const deg = SWING * shake(t),
    k = Math.tan((deg * Math.PI) / 180),
    /** 補正しないときに光の集まる高さと、それを戻すレンズの動き */
    miss = -(S - F) * k,
    dy = r1(-miss * 0.36);
  /* 景色から来る光の向きは、カメラが傾いても変わらない */
  const ray = (y: number): [number, number][] => [
    [-16, y + (F + 16) * k],
    [F, y],
    [I, y + ((miss - y) * (I - F)) / (S - F)],
    [S, 0],
  ];
  const [up, down] = [ray(-8), ray(8)],
    moved = ` transform="translate(0 ${dy})"`;
  const camera =
    P('hd', CAMERA) +
    `<g opacity=".16">${P('fc', CAMERA)}</g>` +
    P('fa', `${pl([...up, ...[...down].reverse()])}Z`, ' opacity=".25"') +
    P('b', lens(F, 10.5, 7), ' opacity=".6"') +
    P('a', pl(up) + pl(down)) +
    P('fb', lens(I, 9, 8), ` opacity=".55"${moved}`) +
    P('b', lens(I, 9, 8), moved) +
    P('c w', CAMERA) +
    P('c w', `M${S + 2} -10V10`);
  return (
    P('c d t', CAMERA, ` transform="translate(0 ${CY})" opacity=".7"`) +
    `<g transform="translate(0 ${CY}) rotate(${r1(deg)} 70 0)">${camera}</g>`
  );
}
