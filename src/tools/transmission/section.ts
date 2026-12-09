/** 変速機のページの図: 展開図（軸に沿って部品を並べた断面） */

import { perfNow } from '@lib/num/clock';
import {
  type Colors,
  cfLabel,
  drawHL,
  type Fit,
  faceLines,
  fitBox,
  fmt,
  mpLabel,
  rotMark,
  type St,
  spun,
  stName,
  style,
  subOf,
  TAU,
  text,
  type View,
} from './fig';
import { clamp, type Snap, SPEC } from './model';

/* ============ 展開図: 軸に沿って部品を並べる（右がクラッチ側で、車体の右） ============ */
/* 側面図で時計回りの軸（クランク・カウンターシャフト）は面が上へ流れ、反時計回りのメインシャフトは下へ流れる */
const ROW = { e: 0, m: 73.5, c: 123.5 };
type Kind = 'free' | 'slide' | 'fix';
interface GearDef {
  k: string;
  g: number;
  x: [number, number];
  z: number;
  r: number;
  kind: Kind;
}
const MAIN: GearDef[] = [
  { k: 'M4', g: 4, x: [32, 41], z: 26, r: 26.0, kind: 'free' },
  { k: 'M2', g: 2, x: [47, 56], z: 20, r: 19.6, kind: 'slide' },
  { k: 'M3', g: 3, x: [62, 71], z: 20, r: 23.3, kind: 'free' },
  { k: 'M1', g: 1, x: [77, 86], z: 14, r: 14.3, kind: 'fix' },
];
const CNT: GearDef[] = [
  { k: 'C4', g: 4, x: [32, 41], z: 24, r: 24.0, kind: 'fix' },
  { k: 'C2', g: 2, x: [47, 56], z: 31, r: 30.4, kind: 'free' },
  { k: 'C3', g: 3, x: [62, 71], z: 23, r: 26.7, kind: 'slide' },
  { k: 'C1', g: 1, x: [77, 86], z: 35, r: 35.7, kind: 'free' },
];
const KIND: Record<Kind, string> = { free: '空転するギア', slide: 'スライドするギア', fix: '軸に固定のギア' };
const PATH_OF: Record<number, string[]> = {
  1: ['M1', 'C1', 'C3'],
  2: ['M2', 'C2', 'C3'],
  3: ['M2', 'M3', 'C3'],
  4: ['M2', 'M4', 'C4'],
};
const MESH_OF: Record<number, [string, string]> = {
  1: ['M1', 'C1'],
  2: ['M2', 'C2'],
  3: ['M3', 'C3'],
  4: ['M4', 'C4'],
};

function gearSide(
  c: Fit,
  x0: number,
  x1: number,
  cy: number,
  r: number,
  z: number,
  phi: number,
  dphi: number,
  st: St,
  C: Colors,
  blur: boolean | undefined,
): void {
  const { ctx, X, Y, s, sx } = c,
    ad = 1.6,
    sty = style(C, st);
  ctx.fillStyle = sty.f;
  ctx.strokeStyle = sty.s;
  ctx.lineWidth = sty.w;
  ctx.beginPath();
  ctx.rect(X(x0), Y(cy - r - ad), sx * (x1 - x0), s * 2 * (r + ad));
  ctx.fill();
  ctx.stroke();
  const pitch = TAU / z;
  ctx.strokeStyle = st === 'pow' ? C.pow : C.ink3;
  ctx.lineWidth = 1;
  const lines = (ph: number) => {
    for (let k = 0; k < z; k++) {
      const a = ph + k * pitch;
      if (Math.sin(a) <= 0) continue;
      const y = cy - (r + ad * 0.4) * Math.cos(a);
      ctx.beginPath();
      ctx.moveTo(X(x0) + 1, Y(y));
      ctx.lineTo(X(x1) - 1, Y(y));
      ctx.stroke();
    }
  };
  spun(
    ctx,
    phi,
    dphi,
    pitch,
    lines,
    () => {
      ctx.globalAlpha = 0.4;
      for (let y = cy - r; y <= cy + r; y += 2.2) {
        ctx.beginPath();
        ctx.moveTo(X(x0) + 1, Y(y));
        ctx.lineTo(X(x1) - 1, Y(y));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
    blur !== false,
  );
}
export function drawSection(cv: HTMLCanvasElement, f: Snap, prev: Snap | null, C: Colors, o: View = {}): void {
  const c = fitBox(cv, [-62, -76, 184, 174], 4, cv.clientWidth < 600 ? 1 : 1.2),
    { ctx, X, Y, s, sx, hR } = c;
  const dA = (k: keyof Snap['ang']) => (prev ? f.ang[k] - prev.ang[k] : 0);
  const p = SPEC.p,
    eps = 0.25,
    PW = o.path !== false;
  const pw = (st: St): St => (st === 'pow' && !PW ? 'spin' : st);
  const cfOn = f.Tcf > eps,
    owOn = f.Tow < -0.05,
    drumPow = cfOn || owOn || Math.abs(f.Tmp) > eps;
  const mpOn = Math.abs(f.Tmp) > eps,
    path = f.gear > 0 && mpOn ? PATH_OF[f.gear] : [];
  const spinE = f.rpm > 5,
    spinD = f.drpm > 5,
    spinM = Math.abs(f.mrpm) > 5,
    spinC = f.crpm > 2;
  const engPow = f.Te > 0.3 && drumPow;
  /* 軸 */
  ctx.lineCap = 'round';
  const shaft = (x0: number, x1: number, y: number, on: boolean, pwr: boolean) => {
    ctx.strokeStyle = pwr && PW ? C.pow : on ? C.ink2 : C.line2;
    ctx.lineWidth = s * 5;
    ctx.beginPath();
    ctx.moveTo(X(x0), Y(y));
    ctx.lineTo(X(x1), Y(y));
    ctx.stroke();
  };
  const inPow = mpOn && f.gear > 0;
  shaft(-2, 176, ROW.e, spinE, engPow);
  shaft(24, 150, ROW.m, spinM, inPow);
  hR('メインシャフト', subOf(pw(inPow ? 'pow' : spinM ? 'spin' : 'stop'), f.mrpm), 24, ROW.m - 3, 150, ROW.m + 3);
  shaft(4, 92, ROW.c, spinC, inPow);
  hR('カウンターシャフト', subOf(pw(inPow ? 'pow' : spinC ? 'spin' : 'stop'), f.crpm), 4, ROW.c - 3, 92, ROW.c + 3);
  /* エンジン: シリンダー・ピストン・コンロッド・クランク・発電機 */
  const eSt = pw(spinE ? (engPow ? 'pow' : 'spin') : 'stop'),
    es = style(C, eSt);
  const rod = 44,
    pinOf = (th: number) => -12 * Math.cos(th),
    pisOf = (th: number) => pinOf(th) - Math.sqrt(rod * rod - (12 * Math.sin(th)) ** 2);
  /* エンジンはこのページの主役ではないので薄く描く。ピストンとコンロッドはクランクウェブより奥 */
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = C.line2;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(X(55), Y(-68));
  ctx.lineTo(X(55), Y(-30));
  ctx.moveTo(X(81), Y(-68));
  ctx.lineTo(X(81), Y(-30));
  ctx.stroke();
  hR('シリンダー', '', 53, -68, 83, -30);
  /* ピストン・コンロッド・クランクピン: 1 コマで回った角の分だけ残像を重ねる */
  const piston = (th: number) => {
    const pinY = pinOf(th),
      pisY = pisOf(th);
    ctx.fillStyle = es.f;
    ctx.strokeStyle = es.s;
    ctx.lineWidth = es.w;
    ctx.beginPath();
    ctx.rect(X(56), Y(pisY - 8), sx * 24, s * 14);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = es.s;
    ctx.lineWidth = s * 3;
    ctx.beginPath();
    ctx.moveTo(X(68), Y(pisY));
    ctx.lineTo(X(68), Y(pinY));
    ctx.stroke();
    ctx.fillStyle = C.ink3;
    ctx.beginPath();
    ctx.rect(X(60), Y(pinY - 4), sx * 16, s * 8);
    ctx.fill();
  };
  spun(
    ctx,
    f.ang.e,
    dA('e'),
    TAU,
    piston,
    () => {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = es.s;
      ctx.beginPath();
      ctx.rect(X(56), Y(-64), sx * 24, s * 38);
      ctx.fill();
      ctx.fillStyle = C.ink3;
      ctx.beginPath();
      ctx.rect(X(60), Y(-16), sx * 16, s * 32);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = es.s;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(X(56), Y(-64), sx * 24, s * 38);
      ctx.stroke();
    },
    o.blur !== false,
  );
  ctx.fillStyle = es.f;
  ctx.strokeStyle = es.s;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(X(0), Y(-44), sx * 20, s * 88);
  ctx.fill();
  ctx.stroke();
  hR('発電機のロータ', subOf(spinE ? 'spin' : 'stop', f.rpm), 0, -44, 20, 44);
  ctx.beginPath();
  ctx.rect(X(50), Y(-24), sx * 10, s * 48);
  ctx.rect(X(76), Y(-24), sx * 10, s * 48);
  ctx.fill();
  ctx.stroke();
  hR('クランクウェブ', subOf(eSt, f.rpm), 50, -24, 86, 24);
  /* 発電機のロータとクランクウェブの面の模様（回っているのが分かるように） */
  const bl = o.blur !== false;
  faceLines(c, 0, 20, 0, 40, 8, -f.ang.e, -dA('e'), es.s, bl);
  faceLines(c, 50, 60, 0, 20, 4, -f.ang.e, -dA('e'), es.s, bl);
  faceLines(c, 76, 86, 0, 20, 4, -f.ang.e, -dA('e'), es.s, bl);
  ctx.restore();
  hR('クランク軸', subOf(pw(engPow ? 'pow' : spinE ? 'spin' : 'stop'), f.rpm), -2, -3, 176, 3);
  {
    const th = f.ang.e;
    hR('ピストン', '燃焼の圧力を受ける', 56, pisOf(th) - 8, 80, pisOf(th) + 6);
    hR('コンロッド', 'ピストンとクランクをつなぐ', 65, pisOf(th), 71, pinOf(th));
  }
  /* 力の入口の札 */
  if (o.labels !== false) {
    text(ctx, '↓ エンジンの力', X(84), Y(-62), { size: 13, w: 700, C, col: PW && engPow ? C.pow : C.ink });
  }
  /* 1 次減速 19T と遠心クラッチ */
  const pSt = pw(drumPow && spinD ? (mpOn ? 'pow' : 'spin') : spinD ? 'spin' : 'stop');
  gearSide(c, 113, 123, ROW.e, 16.6, 19, -f.ang.d, -dA('d'), pSt, C, o.blur);
  hR('プライマリドライブギア 19T', subOf(pSt, f.drpm), 113, -18, 123, 18);
  const dSt = pw(spinD ? (drumPow ? 'pow' : 'spin') : 'stop'),
    ds = style(C, dSt);
  ctx.strokeStyle = ds.s;
  ctx.lineWidth = s * 2.4;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(X(176), Y(-48));
  ctx.lineTo(X(148), Y(-48));
  ctx.lineTo(X(148), Y(48));
  ctx.lineTo(X(176), Y(48));
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(X(124), Y(-12));
  ctx.lineTo(X(148), Y(-12));
  ctx.moveTo(X(124), Y(12));
  ctx.lineTo(X(148), Y(12));
  ctx.stroke();
  hR('遠心クラッチのドラム', subOf(dSt, f.drpm), 146, -50, 177, -45);
  hR('遠心クラッチのドラム', subOf(dSt, f.drpm), 146, 45, 177, 50);
  hR('遠心クラッチのドラム', subOf(dSt, f.drpm), 145, -45, 150, 45);
  const open = clamp((f.rpm - 1500) / 500, 0, 1),
    ro = 41.5 + 4.6 * open;
  const cfl = cfLabel(f),
    shSt = pw(cfOn ? 'pow' : spinE ? 'spin' : 'stop'),
    ss = style(C, shSt);
  for (const sg of [-1, 1]) {
    ctx.fillStyle = ss.f;
    ctx.strokeStyle = ss.s;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.rect(X(154), Y(sg > 0 ? ro - 7 : -ro), sx * 12, s * 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.fric;
    ctx.beginPath();
    ctx.rect(X(154), Y(sg > 0 ? ro - 1.6 : -ro), sx * 12, s * 1.6);
    ctx.fill();
    hR('クラッチシュー', `${cfl}・遠心力で外へ開く`, 154, sg > 0 ? ro - 7 : -ro, 166, sg > 0 ? ro : -ro + 7);
    if (cfl === '接触（滑走）') {
      const y0 = sg * 44.5,
        y1 = sg * 51;
      ctx.save();
      ctx.beginPath();
      ctx.rect(X(152), Y(Math.min(y0, y1)), sx * 16, s * Math.abs(y1 - y0));
      ctx.clip();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = C.slip;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = C.slip;
      ctx.lineWidth = 2;
      for (let x = 146; x < 170; x += 2.6) {
        ctx.beginPath();
        ctx.moveTo(X(x), Y(y1));
        ctx.lineTo(X(x + 6), Y(y0));
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.fillStyle = style(C, eSt).f;
  ctx.strokeStyle = style(C, eSt).s;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(X(167), Y(-40), sx * 5, s * 80);
  ctx.fill();
  ctx.stroke();
  faceLines(c, 167, 172, 0, 36, 6, -f.ang.e, -dA('e'), style(C, eSt).s, o.blur !== false);
  hR('ドライブプレート', `クランクと一体・${fmt(f.rpm)} rpm`, 167, -40, 172, 40);
  for (const sg of [-1, 1]) {
    const on = owOn && PW;
    ctx.fillStyle = on ? C.pow : C.surface;
    ctx.strokeStyle = on ? C.pow : C.ink3;
    ctx.beginPath();
    ctx.arc(X(151), Y(sg * 15), s * 2.4, 0, TAU);
    ctx.fill();
    ctx.stroke();
    hR('ワンウェイクラッチ', owOn ? '伝達・ドラムがクランクを回す' : '空転', 148, sg * 15 - 3, 154, sg * 15 + 3);
  }
  /* クラッチアウター 65T・多板クラッチ */
  const coSt = pw(spinD ? (mpOn ? 'pow' : 'spin') : 'stop');
  gearSide(c, 112, 124, ROW.m, 56.9, 65, f.ang.d / p, dA('d') / p, coSt, C, o.blur);
  hR('クラッチアウター 65T', subOf(coSt, f.drpm / p), 112, ROW.m - 58, 124, ROW.m + 58);
  const cs = style(C, coSt);
  ctx.strokeStyle = cs.s;
  ctx.lineWidth = s * 1.6;
  ctx.beginPath();
  ctx.moveTo(X(124), Y(ROW.m - 44));
  ctx.lineTo(X(141), Y(ROW.m - 44));
  ctx.moveTo(X(124), Y(ROW.m + 44));
  ctx.lineTo(X(141), Y(ROW.m + 44));
  ctx.stroke();
  const gap = (1 - f.eng) * 0.7,
    push = (1 - f.eng) * 4,
    mpl = mpLabel(f);
  for (let i = 0; i < 7; i++) {
    const x = 126 + i * 2 + i * gap,
      fr = i % 2 === 0;
    ctx.strokeStyle = mpOn && PW ? C.pow : fr ? C.fric : C.ink3;
    ctx.lineWidth = s * (fr ? 1.5 : 1.1);
    for (const sg of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(x), Y(ROW.m + sg * (fr ? 43 : 20)));
      ctx.lineTo(X(x), Y(ROW.m + sg * (fr ? 24 : 39)));
      ctx.stroke();
    }
  }
  hR('多板クラッチ', `${mpl}・摩擦板 4 枚とクラッチ板 3 枚`, 125, ROW.m - 44, 140, ROW.m + 44);
  const pp = 141 + 6 * gap + push;
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = s * 2;
  ctx.beginPath();
  ctx.moveTo(X(pp), Y(ROW.m - 40));
  ctx.lineTo(X(pp), Y(ROW.m + 40));
  ctx.stroke();
  hR('プレッシャープレート', 'ばねで板を押しつける', pp - 1.5, ROW.m - 40, pp + 1.5, ROW.m + 40);
  ctx.fillStyle = f.eng < 0.99 ? C.ink : C.line2;
  ctx.beginPath();
  ctx.rect(X(pp + 2), Y(ROW.m - 6), sx * 6, s * 12);
  ctx.fill();
  hR(
    'クラッチリフター',
    f.eng < 0.99 ? 'ペダルで押して板を離す' : 'ペダルを踏むと押す',
    pp + 2,
    ROW.m - 6,
    pp + 8,
    ROW.m + 6,
  );
  /* 変速機 */
  const fo: Record<string, number> = { M2: -f.fm * 5, C3: -f.fc * 5 };
  const angOf: Record<string, number> = {
    M1: f.ang.m,
    M2: f.ang.m,
    M3: f.ang.M3,
    M4: f.ang.M4,
    C1: f.ang.C1,
    C2: f.ang.C2,
    C3: f.ang.c,
    C4: f.ang.c,
  };
  const dOf: Record<string, number> = {
    M1: dA('m'),
    M2: dA('m'),
    M3: dA('M3'),
    M4: dA('M4'),
    C1: dA('C1'),
    C2: dA('C2'),
    C3: dA('c'),
    C4: dA('c'),
  };
  const rpmOf: Record<string, number> = {
    M1: f.mrpm,
    M2: f.mrpm,
    M3: (f.crpm * 23) / 20,
    M4: (f.crpm * 24) / 26,
    C1: (f.mrpm * 14) / 35,
    C2: (f.mrpm * 20) / 31,
    C3: f.crpm,
    C4: f.crpm,
  };
  const rows: [number, GearDef[], string][] = [
    [ROW.m, MAIN, 'メインシャフト'],
    [ROW.c, CNT, 'カウンターシャフト'],
  ];
  /** 歯車をすべて描いた後に重ねる絵（空転する歯車の穴の塗りに隠れないように） */
  const late: (() => void)[] = [];
  /* スライドする歯車を先に描く。噛み合ったドグは相手の歯車の中に入るので、相手の歯車に隠れる */
  for (const [row, list, sh] of rows)
    for (const g of [...list].sort((a, b) => +(a.kind !== 'slide') - +(b.kind !== 'slide'))) {
      const off = fo[g.k] ?? 0,
        x0 = g.x[0] + off,
        x1 = g.x[1] + off;
      const st = pw(path.includes(g.k) ? 'pow' : Math.abs(rpmOf[g.k]) > 2 ? 'spin' : 'stop');
      const sgn = row === ROW.m ? 1 : -1;
      gearSide(c, x0, x1, row, g.r, g.z, angOf[g.k] * sgn, dOf[g.k] * sgn, st, C, o.blur);
      hR(
        `${sh}の ${g.g} 速ギア ${g.z}T`,
        `${KIND[g.kind]}・${stName(st)}・${fmt(Math.abs(rpmOf[g.k]))} rpm`,
        x0,
        row - g.r - 1.6,
        x1,
        row + g.r + 1.6,
      );
      if (g.kind === 'free') {
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = C.ink3;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(X(x0 + 1), Y(row - 5.5), sx * (x1 - x0 - 2), s * 11);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (g.kind === 'slide') {
        const ds = style(C, st);
        ctx.fillStyle = ds.f;
        ctx.strokeStyle = ds.s;
        ctx.lineWidth = 1;
        for (const sg of [-1, 1])
          for (const yy of [-0.5, 0.5]) {
            const xd = sg < 0 ? x0 - 4 : x1;
            ctx.beginPath();
            ctx.rect(X(xd), Y(row + yy * g.r - 2.5), sx * 4, s * 5);
            ctx.fill();
            ctx.stroke();
          }
        ctx.strokeStyle = C.ink2;
        ctx.lineWidth = s * 2.2;
        ctx.lineCap = 'round';
        const xm = (x0 + x1) / 2,
          top = row - g.r - 4;
        ctx.beginPath();
        ctx.moveTo(X(xm - 3), Y(top + 2));
        ctx.lineTo(X(xm - 3), Y(top - 2));
        ctx.lineTo(X(xm + 3), Y(top - 2));
        ctx.lineTo(X(xm + 3), Y(top + 2));
        ctx.moveTo(X(xm), Y(top - 2));
        ctx.lineTo(X(xm), Y(top - 9));
        ctx.stroke();
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.arc(X(xm), Y(top - 10), s * 2, 0, TAU);
        ctx.fill();
        hR(`シフトフォーク（${g.k} 用）`, 'ドラムの溝に沿って動く', xm - 4, top - 13, xm + 4, top + 2);
        /* ドグが相手の面に当たって滑っている間（噛み合う前）は、ドグの先に滑走の斜線を出す */
        const side =
          g.k === 'C3' ? (f.wait === 1 ? 1 : f.wait === 2 ? -1 : 0) : f.wait === 3 ? 1 : f.wait === 4 ? -1 : 0;
        if (side) {
          const xa = side > 0 ? x1 + 2 : x0 - 6;
          late.push(() => {
            ctx.save();
            ctx.strokeStyle = C.slip;
            ctx.lineWidth = 2;
            for (const yy of [-0.5, 0.5]) {
              const yc = row + yy * g.r;
              ctx.beginPath();
              ctx.rect(X(xa), Y(yc - 4.5), sx * 6, s * 9);
              ctx.save();
              ctx.clip();
              ctx.globalAlpha = 0.3;
              ctx.fillStyle = C.slip;
              ctx.fill();
              ctx.globalAlpha = 1;
              for (let k = -2; k < 5; k++) {
                ctx.beginPath();
                ctx.moveTo(X(xa + k * 2.4), Y(yc + 4.5));
                ctx.lineTo(X(xa + k * 2.4 + 5), Y(yc - 4.5));
                ctx.stroke();
              }
              ctx.restore();
            }
            ctx.restore();
          });
        }
      }
      if (o.labels !== false)
        text(
          ctx,
          `${g.z}`,
          X((x0 + x1) / 2),
          Y(row + (row === ROW.m ? -g.r - 2 : g.r + 2)) + (row === ROW.m ? -8 : 8),
          {
            size: 11,
            col: C.ink3,
            align: 'center',
            C,
            mono: true,
          },
        );
    }
  for (const d of late) d();
  /* スプロケット 14T とチェーン */
  const spSt = pw(spinC ? (path.length ? 'pow' : 'spin') : 'stop');
  gearSide(c, 8, 15, ROW.c, 28.5, 14, -f.ang.c, -dA('c'), spSt, C, o.blur);
  hR('ドライブスプロケット 14T', subOf(spSt, f.crpm), 8, ROW.c - 30, 15, ROW.c + 30);
  const ch = (((f.ang.ch * 1000) % 12.7) + 12.7) % 12.7;
  ctx.strokeStyle = spSt === 'pow' ? C.pow : C.ink3;
  ctx.lineWidth = s * 1.6;
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(X(-6), Y(ROW.c + sg * 30));
    ctx.lineTo(X(8), Y(ROW.c + sg * 30));
    ctx.stroke();
  }
  hR('チェーン', `428・108 リンク・${(f.v * 3.6).toFixed(1)} km/h`, -8, ROW.c - 33, 8, ROW.c + 33);
  ctx.fillStyle = spSt === 'pow' ? C.pow : C.ink3;
  for (let k = -2; k < 2; k++) {
    const x = 6 - ch - k * 12.7 - 12.7;
    if (x < -8 || x > 8) continue;
    ctx.beginPath();
    ctx.arc(X(x), Y(ROW.c - 30), s * 1.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(-x - 2), Y(ROW.c + 30), s * 1.6, 0, TAU);
    ctx.fill();
  }
  /* 流れの点線 */
  if (o.flow !== false && f.gear > 0 && mpOn) {
    const mesh = MESH_OF[f.gear],
      mg = MAIN.find((g) => g.k === mesh[0]) ?? MAIN[0];
    const xm = (mg.x[0] + mg.x[1]) / 2 + (fo[mg.k] ?? 0);
    const pts: [number, number][] = [
      [68, -56],
      [68, 0],
      [170, 0],
      [118, 0],
      [118, ROW.m],
      [134, ROW.m],
      [xm, ROW.m],
      [xm, ROW.c],
      [11, ROW.c],
      [-10, ROW.c],
    ];
    const seq = f.Tmp < 0 ? [...pts].reverse() : pts;
    ctx.save();
    ctx.strokeStyle = PW ? C.pow : C.ink;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -((perfNow() / 40) % 13);
    ctx.beginPath();
    seq.forEach(([x, y], i) => {
      if (i) ctx.lineTo(X(x), Y(y));
      else ctx.moveTo(X(x), Y(y));
    });
    ctx.stroke();
    ctx.restore();
    const head = (hx: number, hy: number, an: number, sz: number) => {
      ctx.beginPath();
      ctx.moveTo(hx + sz * 0.35 * Math.cos(an), hy + sz * 0.35 * Math.sin(an));
      ctx.lineTo(hx - sz * Math.cos(an - 0.42), hy - sz * Math.sin(an - 0.42));
      ctx.lineTo(hx - sz * 0.55 * Math.cos(an), hy - sz * 0.55 * Math.sin(an));
      ctx.lineTo(hx - sz * Math.cos(an + 0.42), hy - sz * Math.sin(an + 0.42));
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = PW ? C.pow : C.ink;
    for (let i = 1; i < seq.length; i++) {
      const [ax, ay] = seq[i - 1],
        [bx, by] = seq[i],
        last = i === seq.length - 1,
        L = Math.hypot(X(bx) - X(ax), Y(by) - Y(ay));
      if (L < 40 && !last) continue;
      const an = Math.atan2(Y(by) - Y(ay), X(bx) - X(ax));
      head(last ? X(bx) : (X(ax) + X(bx)) / 2, last ? Y(by) : (Y(ay) + Y(by)) / 2, an, last ? 17 : 13);
    }
  }
  if (o.labels !== false) {
    const lab = (y: number, name: string, rpm: number, k: 'e' | 'm' | 'c') => {
      text(ctx, name, X(-60), Y(y) - 10, { size: 12, col: C.ink3, C });
      const num = fmt(rpm);
      text(ctx, num, X(-60), Y(y) + 8, { size: 15, w: 700, mono: true, C });
      ctx.font = `700 15px ${C.mono}`;
      text(ctx, 'rpm', X(-60) + ctx.measureText(num).width + 4, Y(y) + 9, { size: 11, col: C.ink3, C, mono: true });
      /* 印は側面図と同じ向きに回す。クランクとカウンターシャフトは時計回りで、メインシャフトは反時計回りになる */
      const sg = k === 'm' ? 1 : -1;
      rotMark(ctx, C, X(-60) + 11, Y(y) + 32, sg * f.ang[k], sg * dA(k), o.blur !== false);
    };
    lab(ROW.e - 18, 'クランク', f.rpm, 'e');
    lab(ROW.m - 4, 'メインシャフト', f.mrpm, 'm');
    lab(ROW.c + 6, 'カウンターシャフト', f.crpm, 'c');
    text(ctx, '遠心クラッチ', X(162), Y(-52), { size: 12, col: C.ink2, align: 'center', C });
    text(ctx, '多板クラッチ', X(133), Y(ROW.m + 52), { size: 12, col: C.ink2, align: 'center', C });
    text(ctx, '19', X(118), Y(-20), { size: 11, col: C.ink3, align: 'center', C, mono: true });
    text(ctx, '65', X(118), Y(ROW.m + 62), { size: 11, col: C.ink3, align: 'center', C, mono: true });
    text(ctx, '14', X(11.5), Y(ROW.c + 37), { size: 11, col: C.ink3, align: 'center', C, mono: true });
    text(ctx, '← 後輪へ', X(11.5), Y(ROW.c - 38), { size: 12, col: C.ink3, align: 'center', C });
  }
  drawHL(cv, ctx, o.hl, C);
}
