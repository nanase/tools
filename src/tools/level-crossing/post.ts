/** 警報機・非常ボタン・障害物検知装置・特殊信号発光機の形 */
import { chain, R, T, TAU, type V3 } from './math';
import { GLOW, METAL, Mesh } from './mesh';
import { BLK, striped, YEL } from './striped';

const STEEL = '#8b9398',
  DARK = '#33383b',
  RED = '#e0241b';

/* ---------- 警報機 ---------- */
export const LAMP_Z = 2.32,
  LAMP_X = 0.33,
  ARROW_Z = 1.78,
  BUTTON_Z = 1.2,
  CROSS_Z = 3.12,
  HORN_Z = 3.72;
/** 警報機。原点は柱の根元で、近づく人（-y）に向く */
export function post(): Mesh {
  const m = new Mesh();
  m.rod([0, 0, -0.1], [0, 0, 0.14], 0.2, '#b3b0a6', 14, 0.18, true);
  striped(m, [0, 0, 0.14], [0, 0, 2.54], 0.057, 0.057, 0.4);
  m.rod([0, 0, 2.54], [0, 0, 3.6], 0.05, STEEL, 10, 0.045, true);
  /* 踏切警標 */
  for (const s of [-1, 1])
    m.in(chain(T(0, -0.075 - (s > 0 ? 0.012 : 0), CROSS_Z), R([0, 1, 0], s * 0.62)), () => {
      const L = 0.72,
        h = 0.078;
      for (let i = 0; i < 6; i++) {
        const a = -L + (i * L) / 3;
        m.box(a, a + L / 3, -0.012, 0.012, -h, h, i % 2 === (s > 0 ? 0 : 1) ? BLK : YEL);
      }
    });
  m.box(-0.06, 0.06, -0.07, 0.06, CROSS_Z - 0.06, CROSS_Z + 0.06, STEEL);
  /* 警報灯の台と笠。表と裏に付く */
  m.box(-LAMP_X - 0.02, LAMP_X + 0.02, -0.03, 0.03, LAMP_Z - 0.03, LAMP_Z + 0.03, DARK);
  for (const s of [-1, 1])
    for (const f of [-1, 1]) {
      m.rod([s * LAMP_X, f * 0.02, LAMP_Z], [s * LAMP_X, f * 0.1, LAMP_Z], 0.2, BLK, 22, 0.2, true);
      m.rod([s * LAMP_X, f * 0.1, LAMP_Z], [s * LAMP_X, f * 0.13, LAMP_Z], 0.125, DARK, 18, 0.12);
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.02 + (i / 9) * 0.96),
          b = Math.PI * (0.02 + ((i + 1) / 9) * 0.96),
          r = 0.135,
          p = (q: number, y: number): V3 => [s * LAMP_X + r * Math.cos(q), f * y, LAMP_Z + r * Math.sin(q)];
        m.quad(p(a, 0.1), p(b, 0.1), p(b, 0.3), p(a, 0.3), BLK);
      }
    }
  /* 列車進行方向指示器 */
  for (const f of [-1, 1])
    m.box(-0.36, 0.36, Math.min(f * 0.06, f * 0.17), Math.max(f * 0.06, f * 0.17), ARROW_Z - 0.17, ARROW_Z + 0.17, BLK);
  m.box(-0.38, 0.38, -0.2, -0.17, ARROW_Z + 0.17, ARROW_Z + 0.19, BLK);
  /* スピーカ */
  m.as(METAL, () => {
    m.rod([0, 0.02, HORN_Z], [0, -0.12, HORN_Z], 0.07, '#b5bab8', 14, 0.09, true);
    m.rod([0, -0.12, HORN_Z], [0, -0.34, HORN_Z], 0.09, '#c4c9c7', 18, 0.2);
    m.rod([0, 0.02, HORN_Z], [0, 0.3, HORN_Z], 0.09, '#c4c9c7', 18, 0.2);
  });
  m.rod([0, -0.33, HORN_Z], [0, -0.335, HORN_Z], 0.185, '#3b4042', 18, 0.185, true);
  /* 非常ボタン */
  m.as(METAL, () => {
    m.box(-0.14, 0.14, -0.17, -0.05, BUTTON_Z - 0.2, BUTTON_Z + 0.2, '#d9331f');
    m.box(-0.16, 0.16, -0.19, -0.05, BUTTON_Z + 0.2, BUTTON_Z + 0.225, '#a92617');
  });
  m.box(-0.125, 0.125, -0.176, -0.17, BUTTON_Z + 0.075, BUTTON_Z + 0.165, '#f3efe2');
  GLYPHS.forEach((g, i) => {
    for (const l of g.split(' ')) {
      const v = l.split(',').map(Number),
        at = (k: number): V3 => [-0.113 + i * 0.0462 + v[k] * 0.0041, -0.1775, BUTTON_Z + 0.141 - v[k + 1] * 0.0041];
      for (let k = 0; k + 3 < v.length; k += 2) m.beam(at(k), at(k + 2), 0.0048, 0.003, '#c3271b');
    }
  });
  m.rod([0, -0.17, BUTTON_Z - 0.055], [0, -0.185, BUTTON_Z - 0.055], 0.085, '#f3efe2', 20, 0.085, true);
  return m;
}
/** 「非常ボタン」の字。10×10 のます目の折れ線 */
const GLYPHS = [
  '3.8,.5,3.8,6,2.4,9.6 6.2,.5,6.2,9.6 .8,2.2,3.8,2.2 .8,4.4,3.8,4.4 .5,6.8,3.8,6.5 6.2,2.2,9.2,2.2 6.2,4.4,9.2,4.4 6.2,6.7,9.6,6.7',
  '5,0,5,2.2 2.3,.4,3,1.9 7.7,.4,7,1.9 .8,3.9,.8,2.4,9.2,2.4,9,3.9 3,3.9,7,3.9,7,5.4,3,5.4,3,3.9 1.8,9.2,1.8,6.7,8.2,6.7,8.2,9,7.2,9 5,5.4,5,10',
  '.8,3,9,3 5,.8,5,9.2,4,8.6 2.6,5,1,8 7.2,5,8.8,8 7.4,.2,8,1.7 9,0,9.7,1.4',
  '3.8,.8,1,5 3.2,2.4,8.6,2.4,7.4,6,3,9.6 3.4,5,6.9,7',
  '1.4,1.8,4,3.4 1.2,9,5,7.6,9,2.6',
];
/** 押すボタン */
export function knob(): Mesh {
  const m = new Mesh();
  m.as(METAL, () => m.rod([0, -0.18, BUTTON_Z - 0.055], [0, -0.215, BUTTON_Z - 0.055], 0.055, RED, 18, 0.05, true));
  return m;
}
/** 警報灯の赤いレンズ。s は左（-1）か右（1） */
export function lens(s: number): Mesh {
  const m = new Mesh();
  m.as(GLOW, () => {
    for (const f of [-1, 1]) m.ball([s * LAMP_X, f * 0.105, LAMP_Z], 0.108, '#6a1410', 16, 8, [1, 0.2, 1]);
  });
  return m;
}
/** 方向の矢印。s = 1 は +x の向き。表と裏の両方に出す */
export function arrow(s: number): Mesh {
  const m = new Mesh(),
    c = '#4a120e';
  m.as(GLOW, () => {
    for (const f of [-1, 1]) {
      const y = f * 0.176,
        x = s * 0.17,
        z = ARROW_Z,
        q = (a: V3, b: V3, d: V3, e: V3): void => {
          m.quad(a, b, d, e, c);
          m.quad(e, d, b, a, c);
        };
      q(
        [x - 0.12 * s, y, z - 0.028],
        [x + 0.03 * s, y, z - 0.028],
        [x + 0.03 * s, y, z + 0.028],
        [x - 0.12 * s, y, z + 0.028],
      );
      for (const g of [m.tri.bind(m)]) {
        g([x + 0.02 * s, y, z - 0.095], [x + 0.14 * s, y, z], [x + 0.02 * s, y, z + 0.095], c);
        g([x + 0.02 * s, y, z + 0.095], [x + 0.14 * s, y, z], [x + 0.02 * s, y, z - 0.095], c);
      }
    }
  });
  return m;
}
/** 障害物検知装置の柱。原点は根元 */
export const EYE_Z = 0.72;
export function eye(): Mesh {
  const m = new Mesh();
  m.rod([0, 0, -0.2], [0, 0, 0.5], 0.05, '#a4aaa8', 10);
  m.as(METAL, () => m.box(-0.11, 0.11, -0.11, 0.11, 0.5, 0.92, '#d5d8d3', '#b5bab6'));
  for (const s of [-1, 1]) {
    m.box(s * 0.111 - 0.004, s * 0.111 + 0.004, -0.06, 0.06, EYE_Z - 0.09, EYE_Z + 0.09, '#1c2023');
    m.box(-0.06, 0.06, s * 0.111 - 0.004, s * 0.111 + 0.004, EYE_Z - 0.09, EYE_Z + 0.09, '#1c2023');
  }
  return m;
}
/** 特殊信号発光機。原点は柱の根元で、近づく列車（-x）に向く。灯は 5 つ */
export const FLASH_Z = 3.5;
export const flashAt = (i: number): V3 => {
  const a = Math.PI / 2 + (i / 5) * TAU;
  return [-0.14, 0.23 * Math.cos(a), FLASH_Z + 0.23 * Math.sin(a)];
};
export function flasher(): Mesh {
  const m = new Mesh(),
    r = 0.42;
  m.rod([0, 0, -0.2], [0, 0, FLASH_Z + 0.2], 0.06, '#9aa19f', 10, 0.055, true);
  const p = Array.from({ length: 5 }, (_, i): [number, number] => {
    const a = Math.PI / 2 + (i / 5) * TAU;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  m.in(chain(T(-0.05, 0, FLASH_Z), new Float32Array([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1])), () =>
    m.prism(p, -0.07, 0.03, BLK),
  );
  for (let i = 0; i < 5; i++) {
    const [x, y, z] = flashAt(i);
    m.rod([x + 0.03, y, z], [x - 0.09, y, z], 0.088, DARK, 14, 0.088);
  }
  for (let i = 0; i < 7; i++) m.box(-0.0, 0.16, -0.17, 0.17, 0.5 + i * 0.38, 0.52 + i * 0.38, '#8f9795');
  return m;
}
export function flashLamp(i: number): Mesh {
  const m = new Mesh();
  m.as(GLOW, () => m.ball(flashAt(i), 0.074, '#5e1410', 12, 7, [0.45, 1, 1]));
  return m;
}
