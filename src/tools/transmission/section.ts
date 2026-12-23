/**
 * 変速機のページの図: 展開図。斜め右から見た立体で描き、遠心クラッチと多板クラッチは手前の半分、
 * 変速の歯車は手前の外側の 4 分の 1 を切って中を見せる
 */

import { nowS, perfNow } from '@lib/num/clock';
import { shoePt, shoeSw } from './cut';
import {
  type Colors,
  cfLabel,
  drawHL,
  fitBox,
  fmt,
  mpLabel,
  rotMark,
  type St,
  stName,
  subOf,
  TAU,
  text,
  type View,
} from './fig';
import { clamp, DOG_OFF, type Snap, SPEC } from './model';
import {
  at3,
  bore,
  cutRect,
  disc,
  gear3,
  gearSec,
  K,
  lit,
  mats,
  mixRgb,
  motion,
  quarter,
  type Rgb,
  rod,
  shaft3,
  vgrad,
  wall,
} from './solid';

/* 軸に沿って部品を並べる（右がクラッチ側で、車体の右） */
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

const H = Math.PI / 2;
/** 噛み合う相手の角（どちらも手前を 0、下を +90° とする角）。up は相手が上の軸のとき */
const meshed = (phi: number, z1: number, z2: number, up = false): number =>
  up ? -(z1 / z2) * (phi + H) + H + Math.PI / z2 : -(z1 / z2) * (phi - H) - H + Math.PI / z2;
/** ギア g のドグの穴の中心の、歯車の角からのずれ。計算でドグが入る範囲（ドグの間隔の 0〜0.2）の真ん中に置く */
const slotOff = (g: number) => (0.1 - DOG_OFF[g]) * H;
/**
 * ドグの穴の角。歯車と一緒に回し、噛み合いの前後で跳ばないようにする。
 * 位置が合わないまま入った（停車中・待ちの上限）ときだけ、噛み合っている間はドグ（dog）に合わせる
 */
const slotPh = (dog: number, slot: number, on: boolean): number => {
  const d = (dog - slot) / H;
  return on && Math.abs(d - Math.round(d)) > 0.11 ? dog : slot;
};

export function drawSection(cv: HTMLCanvasElement, f: Snap, prev: Snap | null, C: Colors, o: View = {}): void {
  const c = fitBox(cv, [-62, -74, 190, 178], 4, cv.clientWidth < 600 ? 1 : 1.2),
    { ctx, X, Y, s, sx, hR } = c,
    M = mats(C),
    now = nowS(),
    bl = o.blur !== false,
    small = cv.clientWidth < 600;
  const dA = (k: keyof Snap['ang']) => (prev ? f.ang[k] - prev.ang[k] : 0);
  const p = SPEC.p,
    eps = 0.25,
    PW = o.path !== false,
    pw = (st: St): St => (st === 'pow' && !PW ? 'spin' : st);
  const cfOn = Math.abs(f.Tcf) > eps,
    owOn = f.Tow < -0.05,
    drumPow = cfOn || owOn || Math.abs(f.Tmp) > eps,
    mpOn = Math.abs(f.Tmp) > eps,
    path = f.gear > 0 && mpOn ? PATH_OF[f.gear] : [];
  const spinE = f.rpm > 5,
    spinD = f.drpm > 5,
    spinM = Math.abs(f.mrpm) > 5,
    spinC = f.crpm > 2,
    engPow = f.Te > 0.3 && drumPow,
    inPow = mpOn && f.gear > 0;
  const eSt = pw(spinE ? (engPow ? 'pow' : 'spin') : 'stop'),
    mSt = pw(inPow ? 'pow' : spinM ? 'spin' : 'stop'),
    cSt = pw(inPow ? 'pow' : spinC ? 'spin' : 'stop'),
    pSt = pw(drumPow && spinD ? (mpOn ? 'pow' : 'spin') : spinD ? 'spin' : 'stop'),
    dSt = pw(spinD ? (drumPow ? 'pow' : 'spin') : 'stop'),
    shSt = pw(cfOn ? 'pow' : spinE ? 'spin' : 'stop'),
    coSt = pw(spinD ? (mpOn ? 'pow' : 'spin') : 'stop'),
    spSt = pw(spinC ? (path.length ? 'pow' : 'spin') : 'stop');
  /* エンジンは主役ではないので、背景へ寄せた色にする */
  const faint = (col: Rgb): Rgb => mixRgb(col, M.bg, 0.52),
    engCol = mixRgb(M[eSt], M.bg, eSt === 'stop' ? 0.52 : 0.38);
  /** 左の部品から順に描く（右の部品が手前になる） */
  const objs: { x: number; d: () => void }[] = [];
  const add = (x: number, d: () => void) => objs.push({ x, d });

  /* ===== クランクの軸の列 ===== */
  const phE = -f.ang.e,
    dE = -dA('e');
  add(-3, () => shaft3(c, -2, 1, ROW.e, 4, phE, dE, M[eSt], now, bl));
  add(0, () => {
    rod(c, 0, 20, ROW.e, 38, engCol, 0.82);
    disc(c, 20, ROW.e, 32, 12);
    ctx.fillStyle = lit(engCol, 0.62);
    ctx.fill();
    motion(
      ctx,
      phE,
      dE,
      TAU / 6,
      now,
      bl,
      (ph) => {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = ph + (k * TAU) / 6;
          ctx.moveTo(...at3(c, 20, ROW.e, 12, a - 0.22));
          ctx.lineTo(...at3(c, 20, ROW.e, 32.5, a - 0.09));
          ctx.lineTo(...at3(c, 20, ROW.e, 32.5, a + 0.09));
          ctx.lineTo(...at3(c, 20, ROW.e, 12, a + 0.22));
          ctx.closePath();
        }
        ctx.fillStyle = lit(engCol, 0.82);
        ctx.fill();
      },
      () => {},
    );

    hR('発電機のロータ', subOf(spinE ? 'spin' : 'stop', f.rpm), 0, -38, 20, 38);
  });
  add(20, () => shaft3(c, 20, 50, ROW.e, 4, phE, dE, M[eSt], now, bl));
  const rodL = 44,
    pinOf = (th: number) => -12 * Math.cos(th),
    pisOf = (th: number) => pinOf(th) - Math.sqrt(rodL * rodL - (12 * Math.sin(th)) ** 2);
  const web = (x0: number, x1: number) => {
    rod(c, x0, x1, ROW.e, 24, engCol, 0.82);

    /* つり合いおもりの反対側の肉抜き */
    motion(
      ctx,
      phE,
      dE,
      TAU,
      now,
      bl,
      (ph) => {
        ctx.beginPath();
        for (const da of [-0.62, 0.62]) {
          const q = at3(c, x1, ROW.e, 15, ph - H + da);
          ctx.moveTo(q[0] + K * 4.6 * sx, q[1]);
          ctx.ellipse(q[0], q[1], K * 4.6 * sx, 4.6 * s, 0, 0, TAU);
        }
        ctx.fillStyle = lit(engCol, 0.5);
        ctx.fill();
      },
      () => {},
    );
  };
  add(50, () => {
    /* シリンダーの奥の半分と切り口 */
    const cyl = faint(M.stop),
      g = ctx.createLinearGradient(X(55), 0, X(81), 0);
    g.addColorStop(0, lit(cyl, 0.5));
    g.addColorStop(0.55, lit(cyl, 0.78));
    g.addColorStop(1, lit(cyl, 0.6));
    ctx.fillStyle = g;
    ctx.fillRect(X(55), Y(-72), sx * 26, s * 44);
    cutRect(c, 52, -72, 55, -28, cyl);
    cutRect(c, 81, -72, 84, -28, cyl);
    hR('シリンダー', '', 53, -72, 83, -28);
    web(50, 60);
    motion(
      ctx,
      f.ang.e,
      dA('e'),
      TAU,
      now,
      bl,
      (th) => {
        const py = pinOf(th),
          pz = 12 * Math.sin(-th),
          ox = -K * pz;
        const st = faint(M.spin);
        wall({ ...c, X: (x) => X(x + ox) }, 60, 76, py, 4.5);
        ctx.fillStyle = vgrad(c, py, 4.5, engCol, (t) => 0.95 - 0.35 * Math.sin(t));
        ctx.fill();
        const yy = pisOf(th);
        ctx.beginPath();
        ctx.moveTo(X(65 + ox), Y(py));
        ctx.lineTo(X(66), Y(yy));
        ctx.lineTo(X(70), Y(yy));
        ctx.lineTo(X(71 + ox), Y(py));
        ctx.fillStyle = lit(engCol, 0.92);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(X(68 + ox), Y(py), sx * 4, s * 7, 0, 0, TAU);
        ctx.fillStyle = lit(engCol, 0.92);
        ctx.fill();
        /* ピストン */
        const pg = ctx.createLinearGradient(X(56), 0, X(80), 0),
          pc = PW && engPow ? engCol : st;
        pg.addColorStop(0, lit(pc, 0.72));
        pg.addColorStop(0.35, lit(pc, 1.12));
        pg.addColorStop(1, lit(pc, 0.58));
        ctx.fillStyle = pg;
        ctx.fillRect(X(56), Y(yy - 8), sx * 24, s * 14);

        ctx.fillStyle = lit(pc, 0.45);
        for (const q of [-5.6, -3.4]) ctx.fillRect(X(56), Y(yy + q), sx * 24, Math.max(1, s * 0.7));
      },
      () => {
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = lit(engCol, 0.8);
        ctx.fillRect(X(56), Y(-64), sx * 24, s * 38);
        ctx.globalAlpha = 1;
      },
    );
  });
  add(76, () => {
    web(76, 86);
    hR('クランクウェブ', subOf(eSt, f.rpm), 50, -24, 86, 24);
    hR('クランク軸', subOf(eSt, f.rpm), -2, -3, 176, 3);
    hR('ピストン', '燃焼の圧力を受ける', 56, pisOf(f.ang.e) - 8, 80, pisOf(f.ang.e) + 6);
    hR('コンロッド', 'ピストンとクランクをつなぐ', 65, pisOf(f.ang.e), 71, pinOf(f.ang.e));
  });
  add(86, () => shaft3(c, 86, 113, ROW.e, 4, phE, dE, M[eSt], now, bl));
  const ph19 = -f.ang.d,
    d19 = -dA('d');
  add(113, () => {
    gear3(c, 113, 123, ROW.e, 16.6, 19, ph19, d19, M[pSt], now, bl, { hub: 13 });
    hR('プライマリドライブギア 19T', subOf(pSt, f.drpm), 113, -18, 123, 18);
  });
  const cf = cfLabel(f);
  add(123, () => {
    /* 遠心クラッチ: ドラムとボスは手前の半分を切る */
    const dc = M[dSt];
    bore(c, 123, 149, ROW.e, 11, dc);
    shaft3(c, 123, 148, ROW.e, 4, phE, dE, M[eSt], now, bl);
    for (const sg of [-1, 1]) cutRect(c, 123, sg > 0 ? 10.6 : -13.4, 148, sg > 0 ? 13.4 : -10.6, dc);
    disc(c, 149, ROW.e, 47.5, 4, true);
    ctx.fillStyle = lit(dc, 0.52);
    ctx.fill();
    bore(c, 149, 176, ROW.e, 47, dc);
    /* 奥の内側の縦の筋（ドラムの回転） */
    motion(
      ctx,
      -f.ang.d,
      -dA('d'),
      TAU / 12,
      now,
      bl,
      (ph) => {
        ctx.beginPath();
        for (let k = 0; k < 12; k++) {
          const a = ph + (k * TAU) / 12;
          if (Math.cos(a) > -0.05) continue;
          ctx.moveTo(...at3(c, 149, ROW.e, 47, a));
          ctx.lineTo(...at3(c, 175.6, ROW.e, 47, a));
        }
        ctx.strokeStyle = lit(dc, 0.34);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      },
      () => {},
    );
    disc(c, 176, ROW.e, 49.4, 46.8, true);
    ctx.fillStyle = lit(dc, 0.9);
    ctx.fill();
    for (const sg of [-1, 1]) cutRect(c, 146.6, sg > 0 ? 46.8 : -49.4, 176, sg > 0 ? 49.4 : -46.8, dc);
    cutRect(c, 146.6, -49.4, 149, -10.6, dc);
    cutRect(c, 146.6, 10.6, 149, 49.4, dc);
    hR('遠心クラッチのドラム', subOf(dSt, f.drpm), 146, -50, 177, -45);
    hR('遠心クラッチのドラム', subOf(dSt, f.drpm), 146, 45, 177, 50);
    hR('遠心クラッチのドラム', subOf(dSt, f.drpm), 145, -45, 150, 45);
    shaft3(c, 149, 154, ROW.e, 4, phE, dE, M[eSt], now, bl);
    /* ワンウェイクラッチのローラー */
    for (const sg of [-1, 1]) {
      const q: Rgb = owOn && PW ? M.pow : M.spin;
      ctx.beginPath();
      ctx.arc(X(151.6), Y(sg * 15), s * 2.6, 0, TAU);
      ctx.fillStyle = vgrad(c, sg * 15, 2.6, q, (t) => 1.1 - 0.4 * Math.sin(t));
      ctx.fill();

      hR('ワンウェイクラッチ', owOn ? '伝達・ドラムがクランクを回す' : '空転', 148, sg * 15 - 3, 154, sg * 15 + 3);
    }
    /* シュー: 奥の半分だけ。軸を右から見た平面の点 (u, v) を画面へ置く */
    const sw = shoeSw(f.rpm),
      sc = M[shSt],
      N = 14,
      P = (x: number, u: number, v: number): [number, number] => [X(x + K * Math.max(0, u)), Y(v)];
    /* 切り口の外の半径。切れているときは拡大図と同じくドラムから離し、つながるとドラムの内側まで動かす */
    const ro = 41.8 + 4.7 * clamp((f.rpm - 1500) / 500, 0, 1);
    const shoe = (ph: number) => {
      for (let k = 0; k < 3; k++) {
        const t0 = ph + (k * TAU) / 3,
          arc = (r: number) => Array.from({ length: N + 1 }, (_, i) => shoePt(t0, sw, r, (i / N) * 1.55)),
          out = arc(46.3),
          mid = arc(44.4),
          inn = arc(38.6);
        /* 内側の面 */
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          if (inn[i][0] <= 0 && inn[i + 1][0] <= 0) continue;
          ctx.moveTo(...P(154, ...inn[i]));
          ctx.lineTo(...P(166, ...inn[i]));
          ctx.lineTo(...P(166, ...inn[i + 1]));
          ctx.lineTo(...P(154, ...inn[i + 1]));
          ctx.closePath();
        }
        ctx.fillStyle = vgrad(c, 0, 40, sc, (t) => 0.62 + 0.24 * Math.sin(t));
        ctx.fill();
        const band = (a: [number, number][], b: [number, number][], col: string) => {
          ctx.beginPath();
          for (const q of a) ctx.lineTo(...P(166, ...q));
          for (const q of [...b].reverse()) ctx.lineTo(...P(166, ...q));
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();
        };
        band(mid, inn, lit(sc, 0.92));
        band(out, mid, lit(M.fric, 0.95));
      }
    };
    motion(ctx, f.ang.e, dA('e'), TAU / 3, now, bl, shoe, () => {
      ctx.globalAlpha = 0.55;
      bore(c, 154, 166, ROW.e, ro - 7.5, sc);
      disc(c, 166, ROW.e, ro - 1.8, ro - 7.5, true);
      ctx.fillStyle = lit(sc, 0.85);
      ctx.fill();
      disc(c, 166, ROW.e, ro, ro - 1.8, true);
      ctx.fillStyle = lit(M.fric, 0.95);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    /* 切り口は回っても上下に置いたままにして、力の線がいつもシューを通るようにする */
    for (const sg of [-1, 1]) {
      cutRect(c, 154, sg > 0 ? ro - 7.5 : -ro + 1.8, 166, sg > 0 ? ro - 1.8 : -ro + 7.5, sc);
      cutRect(c, 154, sg > 0 ? ro - 1.8 : -ro, 166, sg > 0 ? ro : -ro + 1.8, M.fric, 1.05);
    }
    for (const sg of [-1, 1])
      hR('クラッチシュー', `${cf}・遠心力で外へ開く`, 154, sg > 0 ? ro - 7 : -ro, 166, sg > 0 ? ro : -ro + 7);
    /* ドライブプレート: クランク軸に固定した、穴が 3 つの円板 */
    shaft3(c, 154, 167, ROW.e, 4, phE, dE, M[eSt], now, bl);
    disc(c, 171, ROW.e, 25, 0, true);
    ctx.fillStyle = lit(M[eSt], 0.82);
    ctx.fill();
    motion(
      ctx,
      f.ang.e,
      dA('e'),
      TAU / 3,
      now,
      bl,
      (ph) => {
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = ph + (k * TAU) / 3;
          if (Math.cos(a) < 0.08) continue;
          const q = P(171, 17 * Math.cos(a), 17 * Math.sin(a));
          ctx.moveTo(q[0] + K * 4 * sx, q[1]);
          ctx.ellipse(q[0], q[1], K * 4 * sx, 4 * s, 0, 0, TAU);
        }
        ctx.fillStyle = lit(M[eSt], 0.42);
        ctx.fill();
      },
      () => {},
    );
    cutRect(c, 167, -25, 171, 25, M[eSt], 1.05);
    hR('ドライブプレート', `クランクと一体・${fmt(f.rpm)} rpm`, 167, -25, 172, 25);
    rod(c, 171, 174, ROW.e, 8, M[eSt], 0.9);
    shaft3(c, 174, 178, ROW.e, 4, phE, dE, M[eSt], now, bl);
    if (cf === '接触（滑走）')
      for (const sg of [-1, 1]) {
        const y0 = sg * 44.5,
          y1 = sg * 51;
        ctx.save();
        ctx.beginPath();
        ctx.rect(X(152), Y(Math.min(y0, y1)), sx * 16, s * Math.abs(y1 - y0));
        ctx.clip();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = C.slip;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = C.slip;
        ctx.lineWidth = 2.4;
        for (let x = 146; x < 170; x += 2.6) {
          ctx.beginPath();
          ctx.moveTo(X(x), Y(y1));
          ctx.lineTo(X(x + 6), Y(y0));
          ctx.stroke();
        }
        ctx.restore();
      }
  });

  /* ===== 多板クラッチ ===== */
  const ph65 = meshed(ph19, 19, 65),
    d65 = (-d19 * 19) / 65;
  add(112, () => {
    gear3(c, 112, 124, ROW.m, 56.9, 65, ph65, d65, M[coSt], now, bl, { hub: 14, rim: 49, de: 2.4 });
    hR('クラッチアウター 65T', subOf(coSt, f.drpm / p), 112, ROW.m - 58, 124, ROW.m + 58);
    const co = M[coSt],
      /* 離れた押し板が遠心クラッチのドラムに触れない幅 */
      gap = (1 - f.eng) * 0.35,
      push = (1 - f.eng) * 1.8;
    /* かごの奥の半分。指の間のすき間が回る */
    bore(c, 124, 141, ROW.m, 44, co);
    motion(
      ctx,
      ph65,
      d65,
      TAU / 10,
      now,
      bl,
      (ph) => {
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = ph + (k * TAU) / 10;
          if (Math.cos(a - 0.1) > -0.05 || Math.cos(a + 0.1) > -0.05) continue;
          ctx.moveTo(...at3(c, 127, ROW.m, 44, a - 0.1));
          ctx.lineTo(...at3(c, 141, ROW.m, 44, a - 0.1));
          ctx.lineTo(...at3(c, 141, ROW.m, 44, a + 0.1));
          ctx.lineTo(...at3(c, 127, ROW.m, 44, a + 0.1));
          ctx.closePath();
        }
        ctx.fillStyle = lit(co, 0.28);
        ctx.fill();
      },
      () => {},
    );
    rod(c, 124, 140, ROW.m, 18, M[mSt], 0.8);
    for (let i = 0; i < 7; i++) {
      const x = 126 + i * 2 + i * gap,
        fr = i % 2 === 0,
        col: Rgb = mpOn && PW ? mixRgb(M.pow, fr ? M.fric : M.spin, 0.28) : fr ? M.fric : M.spin,
        [r1, r0] = fr ? [43, 24] : [39, 18.5],
        w = fr ? 1.5 : 1.1;
      disc(c, x + w / 2, ROW.m, r1, r0, true);
      ctx.fillStyle = lit(col, fr ? 0.72 : 0.6);
      ctx.fill();
      for (const sg of [-1, 1])
        cutRect(
          c,
          x - w / 2,
          ROW.m + (sg > 0 ? r0 : -r1),
          x + w / 2,
          ROW.m + (sg > 0 ? r1 : -r0),
          col,
          fr ? 1.05 : 1.15,
        );
    }
    hR('多板クラッチ', `${mpLabel(f)}・摩擦板 4 枚とクラッチ板 3 枚`, 125, ROW.m - 44, 140, ROW.m + 44);
    for (const sg of [-1, 1])
      cutRect(c, 124, ROW.m + (sg > 0 ? 43.4 : -45.4), 141, ROW.m + (sg > 0 ? 45.4 : -43.4), co);
    const pp = 141 + 6 * gap + push;
    disc(c, 141, ROW.m, 45.4, 43.2, true);
    ctx.fillStyle = lit(co, 0.9);
    ctx.fill();
    /* プレッシャープレート */
    shaft3(c, 140, pp, ROW.m, 4, f.ang.m, dA('m'), M[mSt], now, bl);
    const pc = M[mSt === 'stop' ? 'stop' : 'spin'];
    disc(c, pp + 1, ROW.m, 40, 5, true);
    ctx.fillStyle = lit(pc, 0.78);
    ctx.fill();
    disc(c, pp + 1, ROW.m, 33, 24, true);
    ctx.fillStyle = lit(pc, 0.62);
    ctx.fill();
    cutRect(c, pp - 1, ROW.m - 40, pp + 1, ROW.m + 40, pc);
    hR('プレッシャープレート', 'ばねで板を押しつける', pp - 1.5, ROW.m - 40, pp + 1.5, ROW.m + 40);
    rod(c, pp + 1, pp + 8, ROW.m, 6, f.eng < 0.99 ? M.pin : pc, 0.92);
    hR(
      'クラッチリフター',
      f.eng < 0.99 ? 'ペダルで押して板を離す' : 'ペダルを踏むと押す',
      pp + 2,
      ROW.m - 6,
      pp + 8,
      ROW.m + 6,
    );
  });

  /* ===== 変速機 ===== */
  const fo: Record<string, number> = { M2: -f.fm * 5, C3: -f.fc * 5 };
  const am = f.ang.m,
    ac = -f.ang.c,
    dm = dA('m'),
    dc = -dA('c');
  const angOf: Record<string, number> = {
    M1: am,
    M2: am,
    M3: meshed(ac, 23, 20, true),
    M4: meshed(ac, 24, 26, true),
    C1: meshed(am, 14, 35),
    C2: meshed(am, 20, 31),
    C3: ac,
    C4: ac,
  };
  const dOf: Record<string, number> = {
    M1: dm,
    M2: dm,
    M3: dA('M3'),
    M4: dA('M4'),
    C1: -dA('C1'),
    C2: -dA('C2'),
    C3: dc,
    C4: dc,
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
  const late: (() => void)[] = [],
    secs: (() => void)[] = [],
    dogSecs: (() => void)[] = [];
  const bearing = (x0: number, x1: number, y: number, r: number, ph: number, d: number, st: St) => {
    const cs = M.stop;
    rod(c, x0, x1, y, r, cs, 0.84);
    disc(c, x1, y, r - 1.6);
    ctx.fillStyle = lit(cs, 0.36);
    ctx.fill();
    const rb = (r - 1.6 + 5) / 2,
      q = (r - 1.6 - 5) / 2.3;
    motion(
      ctx,
      ph * 0.4,
      d * 0.4,
      TAU / 8,
      now,
      bl,
      (a) => {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const b = at3(c, x1, y, rb, a + (k * TAU) / 8);
          ctx.moveTo(b[0] + q * K * 1.6 * sx, b[1]);
          ctx.ellipse(b[0], b[1], q * K * 1.6 * sx, q * s, 0, 0, TAU);
        }
        ctx.fillStyle = lit(M.spin, 1);
        ctx.fill();
      },
      () => {},
    );
    disc(c, x1, y, 5.4);
    ctx.fillStyle = lit(M[st], 0.7);
    ctx.fill();
  };
  add(23, () => bearing(24, 30, ROW.m, 11, am, dm, mSt));
  add(96, () => bearing(96, 103, ROW.m, 13, am, dm, mSt));
  add(20, () => bearing(20, 27, ROW.c, 12, ac, dc, cSt));
  add(90, () => bearing(90, 95, ROW.c, 11, ac, dc, cSt));
  hR('メインシャフト', subOf(mSt, f.mrpm), 24, ROW.m - 3, 150, ROW.m + 3);
  hR('カウンターシャフト', subOf(cSt, f.crpm), 4, ROW.c - 3, 95, ROW.c + 3);
  const rows: [number, GearDef[], string, St, number, number][] = [
    [ROW.m, MAIN, 'メインシャフト', mSt, am, dm],
    [ROW.c, CNT, 'カウンターシャフト', cSt, ac, dc],
  ];
  for (const [row, list, sh, sSt, sPh, sD] of rows) {
    /* 歯車と歯車の間の軸 */
    const cuts = list.map((g) => [g.x[0] + (fo[g.k] ?? 0), g.x[1] + (fo[g.k] ?? 0)]);
    if (row === ROW.m) cuts.unshift([24, 30]);
    else cuts.unshift([10, 13], [20, 27]);
    cuts.push(row === ROW.m ? [96, 103] : [90, 95]);
    if (row === ROW.m) cuts.push([112, 124]);
    cuts.forEach(([, a], i) => {
      const b = cuts[i + 1]?.[0] ?? (row === ROW.c ? 98 : a);
      if (b > a) add(a, () => shaft3(c, a, b, row, 4, sPh, sD, M[sSt], now, bl));
    });
    if (row === ROW.c) add(3, () => shaft3(c, 4, 10, row, 4, sPh, sD, M[sSt], now, bl));
    for (const g of list) {
      const off = fo[g.k] ?? 0,
        x0 = g.x[0] + off,
        x1 = g.x[1] + off,
        st = pw(path.includes(g.k) ? 'pow' : Math.abs(rpmOf[g.k]) > 2 ? 'spin' : 'stop'),
        col = M[st],
        ph = angOf[g.k],
        d = dOf[g.k];
      const slideR = row === ROW.m ? 9.8 : 13.35;
      const slots =
        g.k === 'M4'
          ? slotPh(am, f.ang.M4 + slotOff(4), f.gear === 4)
          : g.k === 'C2'
            ? slotPh(ac, -f.ang.C2 - slotOff(2), f.gear === 2)
            : null;
      /* スライドする歯車のドグ。軸の奥を通るもの（near = false）と手前を通るものに分け、間に軸を描く */
      const dogs = (xa: number, xb: number, near: boolean) => {
        const w = 0.27,
          ri = slideR - 2.6,
          rq = slideR + 2.6;
        motion(
          ctx,
          ph,
          d,
          TAU / 4,
          now,
          bl,
          (q) => {
            const ks = [0, 1, 2, 3]
              .map((k) => q + (k * TAU) / 4)
              .filter((a) => Math.cos(a) >= 0 === near)
              .sort((a, b) => Math.cos(a) - Math.cos(b));
            for (const a of ks) {
              if (Math.cos(a) > -0.2) {
                ctx.beginPath();
                ctx.moveTo(...at3(c, xa, row, rq, a - w));
                ctx.lineTo(...at3(c, xb, row, rq, a - w));
                ctx.lineTo(...at3(c, xb, row, rq, a + w));
                ctx.lineTo(...at3(c, xa, row, rq, a + w));
                ctx.fillStyle = lit(col, 0.95 - 0.35 * Math.sin(a));
                ctx.fill();
              }
              const fl = a + (Math.sin(a) > 0 ? -w : w);
              ctx.beginPath();
              ctx.moveTo(...at3(c, xa, row, ri, fl));
              ctx.lineTo(...at3(c, xb, row, ri, fl));
              ctx.lineTo(...at3(c, xb, row, rq, fl));
              ctx.lineTo(...at3(c, xa, row, rq, fl));
              ctx.fillStyle = lit(col, 0.5);
              ctx.fill();
              ctx.beginPath();
              for (let i = 0; i <= 3; i++) ctx.lineTo(...at3(c, xb, row, rq, a - w + (i * 2 * w) / 3));
              for (let i = 3; i >= 0; i--) ctx.lineTo(...at3(c, xb, row, ri, a - w + (i * 2 * w) / 3));
              ctx.fillStyle = lit(col, 1.08);
              ctx.fill();
            }
          },
          () => {
            ctx.globalAlpha = 0.25;
            if (near) wall(c, xa, xb, row, rq);
            else disc(c, xb, row, rq, ri);
            ctx.fillStyle = lit(col, near ? 0.7 : 0.9);
            ctx.fill();
            ctx.globalAlpha = 1;
          },
        );
      };
      /* 切る側は、もう一方の軸と噛み合わない外側 */
      const out = row === ROW.c ? 1 : -1;
      const lf = list[list.indexOf(g) - 1];
      /** 切った側を除いて描く。x は部品の右の面の位置 */
      const kept = (x: number, draw: () => void) => {
        ctx.save();
        quarter(c, x, row, out);
        draw();
        ctx.restore();
      };
      const left = Math.max(x0 - 4, lf?.x[1] ?? x0);
      /* 奥のドグは軸より先、手前のドグは軸のあとに描く。左隣の右の面から始まる軸は、その面の位置で描いている */
      const slide = g.kind === 'slide',
        leftOn = slide && x0 > left;
      if (leftOn) add((lf?.x[1] ?? left) - 0.001, () => kept(x0, () => dogs(left, x0, false)));
      if (slide) add(x1, () => kept(x1 + 4, () => dogs(x1, x1 + 4, true)));
      add(x0, () => {
        if (leftOn) kept(x0, () => dogs(left, x0, true));
        ctx.save();
        quarter(c, x1, row, out);
        gear3(c, x0, x1, row, g.r, g.z, ph, d, col, now, bl, {
          on: lf && [lf.x[1] + (fo[lf.k] ?? 0), lf.r + 1.7],
          slots,
          slotR: slideR,
          hub: g.kind === 'free' ? 6.6 : 7.5,
          holes: g.kind === 'slide' || g.r < 16 ? 0 : 6,
        });
        /* 空転する歯車は、軸との間のブッシュを輪で見せる */
        if (g.kind === 'free') {
          disc(c, x1 + 0.1, row, 5.4, 4);
          ctx.fillStyle = lit(M.fric, 1);
          ctx.fill();
        }
        ctx.restore();
        if (slide) kept(x1 + 4, () => dogs(x1, x1 + 4, false));
        secs.push(() => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(X(x0), out < 0 ? 0 : Y(row), sx * (x1 - x0), out < 0 ? Y(row) : c.H - Y(row));
          ctx.clip();
          shaft3(c, x0 - 2, x1 + 2, row, 4, sPh, sD, M[sSt], now, bl);
          ctx.restore();
          gearSec(c, x0, x1, row, out, col, {
            b: 4,
            hub: g.kind === 'free' ? 6.6 : 7.5,
            rim: g.r - 2.2 - Math.max(2.2, g.r * 0.1),
            ra: g.r + 1.7,
            win: g.kind === 'free' ? slideR : undefined,
            open: f.wait !== g.g,
            bush: g.kind === 'free' ? M.fric : undefined,
          });
        });
        /* 切り口のドグと相手の窓は、回っていても切った面に置く。どの歯車が軸とつながったかを追えるようにするため */
        if (g.kind === 'slide')
          dogSecs.push(() => {
            for (const [a, b] of [
              [x0 - 4, x0 + 1.1],
              [x1 - 1.1, x1 + 4],
            ]) {
              const y = Y(row + out * slideR - 2.2);
              ctx.fillStyle = lit(col, 1.3);
              ctx.fillRect(X(a), y, sx * (b - a), s * 4.4);
              ctx.strokeStyle = lit(col, 0.3);
              ctx.lineWidth = 1;
              ctx.strokeRect(X(a), y, sx * (b - a), s * 4.4);
            }
          });
        hR(
          `${sh}の ${g.g} 速ギア ${g.z}T`,
          `${KIND[g.kind]}・${stName(st)}・${fmt(Math.abs(rpmOf[g.k]))} rpm`,
          x0,
          row - g.r - 1.6,
          x1,
          row + g.r + 1.6,
        );
      });
      if (g.kind === 'slide') {
        const dn = row === ROW.c ? 1 : -1,
          xm = (x0 + x1) / 2,
          e = row + dn * (g.r + 1.2);
        late.push(() => {
          /* シフトフォーク: 溝に入る 2 本の爪・腕・ドラムの溝に入るピン */
          const box = (a0: number, a1: number, b0: number, b1: number, q: number) => {
            const y0 = Math.min(b0, b1),
              y1 = Math.max(b0, b1);
            ctx.fillStyle = lit(M.pin, 0.62);
            ctx.beginPath();
            ctx.moveTo(X(a1 - K * q), Y(y0));
            ctx.lineTo(X(a1 + K * q), Y(y0));
            ctx.lineTo(X(a1 + K * q), Y(y1));
            ctx.lineTo(X(a1 - K * q), Y(y1));
            ctx.fill();
            ctx.fillStyle = lit(M.pin, 0.95);
            ctx.fillRect(X(a0 - K * q), Y(y0), sx * (a1 - a0), s * (y1 - y0));
          };
          box(xm - 3.6, xm - 1.6, e - dn * 2.4, e + dn * 4, 3);
          box(xm + 1.6, xm + 3.6, e - dn * 2.4, e + dn * 4, 3);
          box(xm - 3.6, xm + 3.6, e + dn * 3, e + dn * 5.6, 3);
          box(xm - 1.1, xm + 1.1, e + dn * 5.6, e + dn * 10, 1.4);
          ctx.beginPath();
          ctx.arc(X(xm), Y(e + dn * 11), s * 2.5, 0, TAU);
          ctx.fillStyle = vgrad(c, e + dn * 11, 2.5, M.pin, (t) => 1.05 - 0.3 * Math.sin(t));
          ctx.fill();
          hR(
            `シフトフォーク（${g.k} 用）`,
            'ドラムの溝に沿って動く',
            xm - 4,
            dn < 0 ? e - 14 : e - 2,
            xm + 4,
            dn < 0 ? e + 2 : e + 14,
          );
        });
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
              ctx.globalAlpha = 0.45;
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
      if (o.labels !== false) {
        const dn = row === ROW.m ? -1 : 1,
          fork = g.kind === 'slide' ? 13 : 0;
        late.push(() =>
          /* 狭い画面では、寄ってきた隣の歯数から離す */
          text(ctx, `${g.z}`, X((x0 + x1) / 2) - (small ? off * 0.9 : 0), Y(row + dn * (g.r + 2 + fork)) + dn * 8, {
            size: 11,
            col: C.ink3,
            align: 'center',
            C,
            mono: true,
          }),
        );
      }
    }
  }
  const hits14 = () => {
    hR('ドライブスプロケット 14T', subOf(spSt, f.crpm), 8, ROW.c - 30, 15, ROW.c + 30);
    hR('チェーン', `428・108 リンク・${(f.v * 3.6).toFixed(1)} km/h`, -10, ROW.c - 33, 8, ROW.c + 33);
  };
  /* ===== スプロケット 14T とチェーン。チェーンは手前（車体の後ろ）へ伸びる ===== */
  add(8, () => {
    const col = M[spSt],
      rp = 28.5,
      ph = -f.ang.c,
      pa = TAU / 14;
    gear3(c, 10, 13, ROW.c, rp, 14, ph, -dA('c'), col, now, bl, { ad: 2.4, de: 4, holes: 5, hub: 8, rim: 21 });
    /* 奥の半周に巻いたチェーンと、手前へ伸びる上下の直線。右側の板とピンを描く */

    const L = 82,
      xr = 14.4;
    disc(c, xr, ROW.c, rp + 2, rp - 2, true);
    ctx.fillStyle = lit(col, 0.98);
    ctx.fill();
    for (const sg of [-1, 1]) {
      const y = ROW.c + sg * rp;
      const g = ctx.createLinearGradient(X(xr - K * L), 0, X(xr - K * L * 0.55), 0),
        [cr, cg, cb] = col;
      g.addColorStop(0, `rgb(${cr | 0} ${cg | 0} ${cb | 0} / 0)`);
      g.addColorStop(1, lit(col, 0.98));
      ctx.fillStyle = g;
      ctx.fillRect(X(xr - K * L), Y(y - 2), sx * K * L, s * 4);
    }
    motion(
      ctx,
      ph,
      -dA('c'),
      pa * 2,
      now,
      bl,
      (q) => {
        ctx.beginPath();
        const dot = (x: number, y: number) => {
          ctx.moveTo(x + 0.9 * sx * 0.6, y);
          ctx.ellipse(x, y, 0.9 * sx * 0.6, s * 1.05, 0, 0, TAU);
        };
        for (let k = 0; k < 14; k++) {
          const a = q + (k + 0.5) * pa;
          if (Math.cos(a) < 0) dot(...at3(c, xr, ROW.c, rp, a));
        }
        const st = (((q / pa) % 1) + 1) % 1;
        for (const sg of [-1, 1])
          for (let i = -1; i < 8; i++) {
            const z = (i + sg * st) * 12.7 + 6;
            if (z >= 0 && z <= L * 0.8) dot(X(xr - K * z), Y(ROW.c + sg * rp));
          }
        ctx.fillStyle = lit(col, 0.36);
        ctx.fill();
      },
      () => {},
    );
    hits14();
  });

  objs.sort((a, b) => a.x - b.x);
  for (const q of objs) q.d();

  for (const d of secs) d();
  for (const d of dogSecs) d();
  for (const d of late) d();

  /* ===== 流れの点線 ===== */
  if (o.flow !== false && f.gear > 0 && mpOn) {
    const mesh = MESH_OF[f.gear],
      mg = MAIN.find((g) => g.k === mesh[0]) ?? MAIN[0],
      xm = (mg.x[0] + mg.x[1]) / 2 + (fo[mg.k] ?? 0);
    /* クランク → シュー → ドラム → ボス → 19T → 65T → かご → 板 → メインシャフト。エンジンブレーキはワンウェイクラッチを通る。
       どちらも力を伝えていない間（切断のまま惰性で回るとき）は、ドラムのボスから先だけを描く */
    const crank: [number, number][] = owOn
      ? [
          [68, -56],
          [68, 0],
          [151.6, 0],
          [151.6, 12],
        ]
      : cfOn
        ? [
            [68, -56],
            [68, 0],
            [160, 0],
            [160, 48.1],
            [147.8, 48.1],
            [147.8, 12],
          ]
        : [[147.8, 12]];
    const pts: [number, number][] = [
      ...crank,
      [118, 12],
      [118, ROW.m - 44.4],
      [133, ROW.m - 44.4],
      [133, ROW.m],
      [xm, ROW.m],
      [xm, ROW.c],
      [11, ROW.c],
      [small ? -3 : -12, ROW.c],
    ];
    const seq = f.Tmp < 0 ? [...pts].reverse() : pts,
      line = PW ? '#fff3ef' : C.ink,
      edge = PW ? (M.dark ? '#5c1a12' : '#6d1a12') : C.halo;
    const trace = () => {
      ctx.beginPath();
      seq.forEach(([x, y], i) => {
        if (i) ctx.lineTo(X(x), Y(y));
        else ctx.moveTo(X(x), Y(y));
      });
    };
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -((perfNow() / 40) % 14);
    trace();
    ctx.strokeStyle = edge;
    ctx.lineWidth = small ? 4 : 5.4;
    ctx.stroke();
    ctx.strokeStyle = line;
    ctx.lineWidth = small ? 2 : 2.6;
    ctx.stroke();
    ctx.restore();
    const head = (hx: number, hy: number, an: number, sz: number) => {
      ctx.beginPath();
      ctx.moveTo(hx + sz * 0.45 * Math.cos(an), hy + sz * 0.45 * Math.sin(an));
      ctx.lineTo(hx - sz * Math.cos(an - 0.5), hy - sz * Math.sin(an - 0.5));
      ctx.lineTo(hx - sz * Math.cos(an + 0.5), hy - sz * Math.sin(an + 0.5));
      ctx.closePath();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fillStyle = line;
      ctx.fill();
    };
    for (let i = 1; i < seq.length; i++) {
      const [ax, ay] = seq[i - 1],
        [bx, by] = seq[i],
        end = i === seq.length - 1,
        L = Math.hypot(X(bx) - X(ax), Y(by) - Y(ay));
      if (L < 40 && !end) continue;
      const an = Math.atan2(Y(by) - Y(ay), X(bx) - X(ax));
      head(end ? X(bx) : (X(ax) + X(bx)) / 2, end ? Y(by) : (Y(ay) + Y(by)) / 2, an, small ? 8 : end ? 13 : 11);
    }
  }
  if (o.labels !== false) {
    text(ctx, '↓ エンジンの力', X(small ? 49 : 87), Y(-64), {
      size: 13,
      w: 700,
      C,
      align: small ? 'right' : 'left',
      col: PW && engPow ? C.pow : C.ink,
    });
    const lab = (y: number, name: string, rpm: number, k: 'e' | 'm' | 'c') => {
      /* 狭い画面では、カウンターシャフトの名前が力の矢印に重ならないよう 2 行にする */
      if (small && k === 'c') {
        text(ctx, 'カウンター', X(-60), Y(y) - 21, { size: 12, col: C.ink3, C });
        text(ctx, 'シャフト', X(-60), Y(y) - 8, { size: 12, col: C.ink3, C });
      } else text(ctx, name, X(-60), Y(y) - 10, { size: 12, col: C.ink3, C });
      const num = fmt(rpm);
      text(ctx, num, X(-60), Y(y) + 8, { size: 15, w: 700, mono: true, C });
      ctx.font = `700 15px ${C.mono}`;
      text(ctx, 'rpm', X(-60) + ctx.measureText(num).width + 4, Y(y) + 9, { size: 11, col: C.ink3, C, mono: true });
      const sg = k === 'm' ? 1 : -1;
      rotMark(ctx, C, X(-60) + 11, Y(y) + 32, sg * f.ang[k], sg * dA(k), bl);
    };
    /* 狭い画面では、はずみ車の左上のすき間へ上げる */
    lab(ROW.e - (small ? 48 : 18), 'クランク', f.rpm, 'e');
    lab(ROW.m - 4, 'メインシャフト', f.mrpm, 'm');
    lab(ROW.c + 6, 'カウンターシャフト', f.crpm, 'c');
    const wide = X(190) - 2;
    ctx.font = `500 12px ${C.sans}`;
    const half = ctx.measureText('遠心クラッチ').width / 2;
    text(ctx, '遠心クラッチ', Math.min(X(164), wide - half), Y(small ? -57 : -54), {
      size: 12,
      col: C.ink2,
      align: 'center',
      C,
    });
    text(ctx, '多板クラッチ', Math.min(X(158), wide - half), Y(ROW.m + (small ? 56 : 53)), {
      size: 12,
      col: C.ink2,
      align: 'center',
      C,
    });
    text(ctx, '19', X(116), Y(-24), { size: 11, col: C.ink3, align: 'center', C, mono: true });
    text(ctx, '65', X(118), Y(ROW.m + 63), { size: 11, col: C.ink3, align: 'center', C, mono: true });
    text(ctx, '14', X(11.5), Y(ROW.c + 38), { size: 11, col: C.ink3, align: 'center', C, mono: true });
    text(ctx, '← 後輪へ', X(small ? 2 : 4), Y(small ? ROW.c + 38 : ROW.c - 39) + (small ? 15 : 0), {
      size: 12,
      col: C.ink3,
      align: 'center',
      C,
    });
  }
  drawHL(cv, ctx, o.hl, C);
}
