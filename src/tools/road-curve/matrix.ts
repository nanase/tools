/** 4 行 4 列の行列（列ごとに並べる） */
export type Mat = Float32Array<ArrayBuffer>;
export function mul(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
/** 位置と、z 軸まわりの向き yaw・y 軸まわりの回転 roll（車輪の回転や、車体の前後の傾き） */
export function place(x: number, y: number, z: number, yaw = 0, roll = 0): Mat {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  return new Float32Array([c * cr, s * cr, -sr, 0, -s, c, 0, 0, c * sr, s * sr, cr, 0, x, y, z, 1]);
}
/** x 軸のまわりの傾き */
export function lean(a: number): Mat {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}
