/**
 * 図の部品の絵: 斜め上から見た立体のリレー・スイッチ・押しボタンと、回路図の記号に厚みを付けた接点・ランプ・電池・コイル。
 * 光は上から。輪郭線を付けず、面ごとに明るさを変えて塗る。しくみの図のリレー（relay-side.ts）も同じ材質の色を使う
 */
import { dd, f1, isoAt, type Pt, type Vec3 } from '@lib/gfx/iso';
import { esc } from '@lib/ui/dom';
import type { Input } from './circuits';

/** 面の 3 色: 上・+X（左手前）・+Y（右手前） */
type Mat = readonly [string, string, string];
export const FE: Mat = ['#dbe1e5', '#a9b2b9', '#808a92'],
  BR: Mat = ['#f0d489', '#cfa64a', '#9b7629'],
  AG: Mat = ['#ffffff', '#d5dce0', '#a3adb4'],
  BK: Mat = ['#5b646b', '#434b51', '#2f363b'],
  BOB: Mat = ['#f5f0e2', '#ded7c3', '#bdb59e'],
  /** コイルの銅線: 明るい所・中間・暗い所。CU1 は電流の通っている間 */
  CU: Mat = ['#c98552', '#a8653a', '#7c4522'],
  CU1: Mat = ['#ffa15c', '#ee7a34', '#c04e12'];
const PL: Mat = ['#eceae2', '#cfccc1', '#aeaa9d'],
  WELL: Mat = ['#2a3035', '#22282c', '#1a1f23'],
  KEY: Mat = ['#7b858c', '#5d666d', '#454d53'],
  KEY1: Mat = ['#ffa066', '#ee7434', '#c4541b'];

/** 塗りの段。色は #rrggbb か #rrggbbaa */
type Stops = readonly (readonly [number, string])[];
const stops = (s: Stops): string => s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');
/** 線形の塗り。既定は左から右、v なら上から下 */
export const lin = (id: string, s: Stops, v = false): string =>
  `<linearGradient id="${id}"${v ? ' x2="0" y2="1"' : ''}>${stops(s)}</linearGradient>`;
/** ランプの光のにじみ */
export const halo = (id: string): string =>
  `<radialGradient id="${id}">${stops([
    [0, '#ff9a4880'],
    [0.45, '#ff8a3c40'],
    [1, '#ff8a3c00'],
  ])}</radialGradient>`;
/** 巻き線の塗り。左の面と右の面で明るさを分ける */
const wound = (id: string, [hi, mid, lo]: Mat): string =>
  lin(id, [
    [0, mid],
    [0.5, hi],
    [0.5, mid],
    [1, lo],
  ]);
/** 回路の図で使う塗り */
export const DEFS = wound('ry-cu', CU) + wound('ry-cu1', CU1) + halo('ry-halo');

/* ---------- 立体の部品 ---------- */
type I = ReturnType<typeof isoAt>;
/** 面 1 枚。同じ色の細い線で、面どうしの継ぎ目を埋める */
const face = (fill: string, ps: readonly Pt[]): string =>
  `<path fill="${fill}" stroke="${fill}" stroke-width=".5" stroke-linejoin="round" d="${dd(ps)}"/>`;
/**
 * Y–Z 面の凸な形（反時計回り: 右へ Y、上へ Z）を X の x0 から x1 まで伸ばした立体。
 * 手前を向く縁の面と、手前の端の面だけを描く
 */
const ext = (I: I, m: Mat, x0: number, x1: number, prof: readonly Pt[]): string => {
  let s = '';
  prof.forEach((p, i) => {
    const q = prof[(i + 1) % prof.length],
      ny = q[1] - p[1],
      nz = p[0] - q[0];
    if (ny + nz <= 1e-6) return;
    s += face(nz >= ny ? m[0] : m[2], [I.pt(x0, ...p), I.pt(x1, ...p), I.pt(x1, ...q), I.pt(x0, ...q)]);
  });
  return (
    s +
    face(
      m[1],
      prof.map((p) => I.pt(x1, ...p)),
    )
  );
};
const box = (I: I, m: Mat, a: Vec3, b: Vec3): string =>
  ext(I, m, a[0], b[0], [
    [a[1], a[2]],
    [b[1], a[2]],
    [b[1], b[2]],
    [a[1], b[2]],
  ]);
/** 水平な円の、画面での横と縦の半径 */
const round = (I: I, r: number): Pt => [Math.sqrt(1.5) * r * I.s, Math.SQRT1_2 * r * I.s];
/** 立てた円柱。side は側面、top は上の面の属性 */
const cyl = (I: I, x: number, y: number, r: number, z0: number, z1: number, side: string, top: string): string => {
  const [px, yb] = I.pt(x, y, z0),
    yt = I.pt(x, y, z1)[1],
    [w, h] = round(I, r);
  return `<path ${side} d="M${f1(px - w)} ${f1(yt)}V${f1(yb)}A${f1(w)} ${f1(h)} 0 0 0 ${f1(px + w)} ${f1(yb)}V${f1(yt)}Z"/><ellipse ${top} cx="${f1(px)}" cy="${f1(yt)}" rx="${f1(w)}" ry="${f1(h)}"/>`;
};
const fill = (c: string): string => `fill="${c}"`;

/* ---------- リレー ---------- */
/** リレーの絵の原点（床の奥の角）と大きさ。net.ts の RELAY_BOX に収める */
const RI = isoAt(31, 62, 55);
/** コイルの中心（X・Y） */
const KX = 0.3,
  KY = 0.56;
/** 接極子の支点（Y・Z）と復帰の角度 [rad] */
const HY = 0.86,
  HZ = 0.83,
  OPEN = 0.2;
/** 接極子と板ばね、その先の両面の接点（x は 0 復帰・1 動作） */
export const armature = (x: number): string => {
  const a = (1 - x) * OPEN,
    c = Math.cos(a),
    sn = Math.sin(a);
  /* 支点より左（Y が小さい側）が上がる向きに回す */
  const R = (y: number, z: number): Pt => [HY + (y - HY) * c + (z - HZ) * sn, HZ - (y - HY) * sn + (z - HZ) * c];
  const bar = (m: Mat, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): string =>
    ext(RI, m, x0, x1, [R(y0, z0), R(y1, z0), R(y1, z1), R(y0, z1)]);
  return (
    bar(AG, 0.23, 0.37, 0.05, 0.14, 0.765, 0.81) +
    bar(BR, 0.23, 0.37, 0.04, 0.46, 0.81, 0.83) +
    bar(AG, 0.23, 0.37, 0.05, 0.14, 0.83, 0.87) +
    bar(FE, 0.12, 0.48, 0.38, 0.95, 0.81, 0.865)
  );
};
/** 接極子より奥と下にある部品 */
const inside = (): string => {
  const [cx] = RI.pt(KX, KY),
    [w, h] = round(RI, 0.175);
  let turns = '';
  for (let k = 0; k < 8; k++) {
    const y = RI.pt(KX, KY, 0.27 + k * 0.046)[1];
    turns += `M${f1(cx - w)} ${f1(y)}A${f1(w)} ${f1(h)} 0 0 0 ${f1(cx + w)} ${f1(y)}`;
  }
  const spr: string[] = [];
  for (let k = 0; k < 10; k++) {
    const [u, v] = RI.pt(0.32, 0.95, 0.8 - k * 0.034);
    spr.push(`${f1(u + (k % 2 ? 2.4 : -2.4))} ${f1(v)}`);
  }
  return (
    box(RI, BK, [0, 0, 0], [0.6, 1, 0.12]) +
    /* 復帰の側（奥）と動作の側の端子 */
    box(RI, BR, [0.23, 0.01, 0.12], [0.37, 0.035, 1.085]) +
    box(RI, BR, [0.23, 0.17, 0.12], [0.37, 0.2, 0.7]) +
    box(RI, BR, [0.23, 0.05, 0.7], [0.37, 0.2, 0.725]) +
    box(RI, AG, [0.23, 0.05, 0.725], [0.37, 0.14, 0.765]) +
    /* 継鉄の底・コイル・鉄心・継鉄の柱・戻しばねとその爪 */
    box(RI, FE, [0.12, 0.4, 0.12], [0.48, 0.9, 0.17]) +
    cyl(RI, KX, KY, 0.21, 0.17, 0.21, fill(BOB[1]), fill(BOB[0])) +
    cyl(RI, KX, KY, 0.175, 0.21, 0.64, 'class="rl-cu"', 'class="rl-cu"') +
    `<path d="${turns}" class="rl-turn"/>` +
    cyl(RI, KX, KY, 0.21, 0.63, 0.67, fill(BOB[1]), fill(BOB[0])) +
    cyl(RI, KX, KY, 0.1, 0.67, 0.81, fill(FE[1]), fill(FE[0])) +
    box(RI, FE, [0.2, 0.84, 0.17], [0.4, 0.9, 0.81]) +
    box(RI, FE, [0.26, 0.9, 0.46], [0.38, 0.98, 0.49]) +
    `<path d="M${spr.join('L')}" class="rl-spr"/>`
  );
};
/** 復帰の側の端子の腕。接極子の先の上にかぶさる */
const over = (): string =>
  box(RI, AG, [0.23, 0.05, 1.025], [0.37, 0.14, 1.06]) + box(RI, BR, [0.23, 0.01, 1.06], [0.37, 0.15, 1.085]);
/** 透明なケース。手前の 3 面と、手前の角の稜線 */
const shell = (): string => {
  const p = RI.pt,
    X = 0.58,
    Y = 0.98,
    a = 0.02,
    z = 0.12,
    Z = 1.12;
  return (
    RI.qX('rl-g1', X, a, Y, z, Z) +
    RI.qY('rl-g2', Y, a, X, z, Z) +
    RI.top('rl-g3', a, a, X, Y, Z) +
    `<path class="rl-gv" d="M${p(X, Y, z).map(f1).join(' ')}L${p(X, Y, Z).map(f1).join(' ')}"/>` +
    `<path class="rl-ge" d="M${[p(X, a, Z), p(X, Y, Z), p(a, Y, Z)].map((q) => q.map(f1).join(' ')).join('L')}"/>`
  );
};
/** リレー。原点は左上、大きさは net.ts の RELAY_BOX。接極子は復帰の位置で、動かすのは poseRelay */
export const relay = (x: number, y: number, id: string): string =>
  `<g class="mr" data-mr="${id}" transform="translate(${x} ${y})">${RI.top('rl-sh', 0, 0.1, 0.6, 1.12)}${inside()}<g class="marm" data-x="0.000">${armature(0)}</g>${over()}${shell()}</g>`;
/** 接極子の位置（0 復帰・1 動作）をリレーの絵に反映する。止まっている間は描き直さない */
export function poseRelay(g: Element, x: number): void {
  const a = g.querySelector<SVGGElement>('.marm'),
    v = x.toFixed(3);
  if (!a || a.dataset.x === v) return;
  a.dataset.x = v;
  a.innerHTML = armature(x);
}

/* ---------- 入力 ---------- */
const SI = isoAt(25, 26, 40);
/** スイッチのつまみ。奥（0）か手前（1）へ倒れる */
const rocker = (m: Mat, on: boolean): string =>
  ext(SI, m, 0.16, 0.56, [
    [0.1, 0.3],
    [0.62, 0.3],
    [0.62, on ? 0.33 : 0.46],
    [0.36, 0.37],
    [0.1, on ? 0.46 : 0.33],
  ]);
/** スイッチと、下の名前と値のラベル。長い名前のラベルは左へ広げる（右はリレーへの線がある）。透明な四角は押せる広さ */
export const toggle = (q: Input): string => {
  const [x, xn, xv] = q.lb.length > 1 ? [-11, 8, 37] : [1, 14, 36];
  return (
    `<rect x="${Math.min(x, -2)}" y="0" width="${54 - Math.min(x, -2)}" height="106" class="hitc"/>${box(SI, PL, [0, 0, 0], [0.72, 0.72, 0.28])}${SI.top('rl-well', 0.12, 0.06, 0.6, 0.66, 0.285)}` +
    `<g class="rl-key0">${rocker(KEY, false)}</g><g class="rl-key1">${rocker(KEY1, true)}</g>` +
    `<rect x="${x}" y="68" width="${49 - x}" height="26" rx="4" class="keyb"/><text x="${xn}" y="86" class="kn" text-anchor="middle">${esc(q.lb)}</text><text x="${xv}" y="86" class="kvv" text-anchor="middle" data-kv="${q.id}">0</text>`
  );
};
/** スイッチからリレーのコイルへの線 */
export const cable = (id: string): string => `<path d="M37 47L54 56.8V76.8L59 79.6" class="w kw" data-kw="${id}"/>`;

const PI = isoAt(34, 44, 52);
const BTN: Record<NonNullable<Input['col']>, Mat> = {
  g: ['#5cc07a', '#3aa35a', '#257a40'],
  r: ['#e6766c', '#cb4b42', '#9a332c'],
  b: ['#6a9edb', '#3f76bd', '#2b568e'],
};
/** 押しボタン。離した姿（0）と、低く沈んだ姿（1）を重ねる */
export const button = (q: Input): string => {
  const m = BTN[q.col ?? 'g'];
  return (
    `<circle cx="34" cy="38" r="30" class="hitc"/>${cyl(PI, 0, 0, 0.46, 0, 0.12, fill('#8b949a'), 'class="pring"')}${cyl(PI, 0, 0, 0.36, 0.12, 0.125, fill(WELL[1]), fill(WELL[0]))}` +
    [0.42, 0.26]
      .map((z, k) => `<g class="rl-key${k}">${cyl(PI, 0, 0, 0.34, 0.12, z, fill(m[1]), fill(m[0]))}</g>`)
      .join('')
  );
};

/* ---------- 回路図の記号。下に暗い面をずらして重ね、厚みを付ける ---------- */
/** 接点の端子。軸（ax）は黄銅、触れる相手は銀 */
export const terminal = (x: number, y: number, ax: boolean, r = 4.6): string =>
  `<circle cx="${x}" cy="${f1(y + r * 0.48)}" r="${r}" class="${ax ? 'rl-ta2' : 'rl-tc2'}"/><circle cx="${x}" cy="${y}" r="${r}" class="${ax ? 'rl-ta' : 'rl-tc'}"/>`;
/** 刃。軸が原点、右向き、長さ len */
export const blade = (len: number): string =>
  `<line x1="0" y1="1.9" x2="${len}" y2="1.9" class="rl-bl2"/><line x1="0" y1="0" x2="${len}" y2="0" class="rl-bl"/>`;
/** ランプ（丸に ×）。r は口金の半径 */
export const lamp = (x: number, y: number, r = 14.5, cls = ''): string => {
  const q = r * 0.786,
    k = r * 0.552,
    [l, t, rt, b] = [x - k, y - k, x + k, y + k].map(f1);
  return (
    `<g class="lamp${cls}"><circle cx="${x}" cy="${y}" r="${f1(r * 2.34)}" class="rl-halo"/><circle cx="${x}" cy="${f1(y + r * 0.21)}" r="${r}" class="rl-rim2"/><circle cx="${x}" cy="${y}" r="${r}" class="rl-rim"/>` +
    `<circle cx="${x}" cy="${y}" r="${f1(q)}" class="lc"/><path d="M${x} ${f1(y - q)}A${f1(q)} ${f1(q)} 0 0 0 ${x} ${f1(y + q)}Z" class="rl-gls"/><path d="M${l} ${t}L${rt} ${b}M${rt} ${t}L${l} ${b}" class="lx"/></g>`
  );
};
/** 電池（長い板が +） */
export const battery = (x: number, y: number): string =>
  `<path d="M${x + 2} ${y - 13}V${y + 17}" class="rl-bp2"/><path d="M${x} ${y - 15}V${y + 15}" class="bp"/><path d="M${x + 12} ${y - 6}V${y + 10}" class="rl-bp2 bs"/><path d="M${x + 10} ${y - 8}V${y + 8}" class="bp bs"/><text x="${x - 5}" y="${y + 32}" class="pm" text-anchor="middle">+</text>`;
/** コイルの記号。x は負荷の左端 */
export const coil = (x: number, y: number, name: string): string =>
  `<rect x="${x + 13}" y="${y - 7}" width="30" height="20" rx="2" class="rl-coil2"/><rect x="${x + 13}" y="${y - 10}" width="30" height="20" rx="2" class="coil"/><text x="${x + 28}" y="${y + 4.5}" class="cname" text-anchor="middle">${name}</text>`;
