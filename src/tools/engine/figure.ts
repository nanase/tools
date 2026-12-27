/**
 * エンジンの図: 単気筒の断面と、吸気・排気の管、弁のリフトの図（モデルには依存しない）。
 * 断面は section.ts、吸気は intake.ts、マフラーは exhaust.ts が描き、このファイルは配置と名前を担当する。
 * 作るときに形を描き、update で動かす。
 * 向きは 2 通り: 縦置き（シリンダーを立てて描き、ヘッドを拡大した図を添える）と、実車の向き（前輪が左。シリンダーを
 * ほとんど水平まで前へ倒し、吸気は上、排気は下へ出す）。それぞれに広い画面と狭い画面の並べ方がある
 */

import type { EngineSpec } from '@lib/acoustics/engine/spec';
import { svgEl } from '@lib/ui/dom';
import { shots } from './afterimage';
import { Brush, type Cell } from './brush';
import type { CycleLog } from './cycle';
import { type PartLabel, sportsMuffler, stockMuffler } from './exhaust';
import {
  EngineGeometry,
  num as n,
  OFFSET,
  Polyline,
  type Pt,
  roundCorners,
  STEM_TIP,
  sampleAt,
  type ValveTrain,
} from './geometry';
import { drawInjector, INTAKE_D, Intake } from './intake';
import { plugOf } from './moving';
import { addHatch } from './paint';
import { Rotor } from './rotor';
import { EngineSection, type Mouth, type Placement, place } from './section';

/** モデルから受け取る、管の区間ごとの圧力の点の数 − 1 */
export const PIPE_N = 24;
/** 排気の太さの縮尺（断面 1 px/mm のときの px/m）と、エキゾーストパイプの太さ [mm] */
const PIPE_W = 960,
  EXHAUST_D = 20;

export type View = 'upright' | 'bike';
export interface FigState {
  /** サイクルの角度 [°]（0 が吸気の上死点、360 が燃焼の上死点）と、1 コマで進んだ角度 */
  phi: number;
  moved: number;
  /** 直前の 1 サイクルの筒内の様子 */
  cycle: CycleLog;
  /** スロットルの開き（0〜1） */
  throttle: number;
  /** エンジンが回っているか（止まっている間は、燃焼の光を出さない） */
  running: boolean;
  /** 吸気管（スロットルから弁まで）と、排気管の区間ごとの圧力の、大気との差 [kPa]（それぞれ PIPE_N + 1 点） */
  intake: readonly number[];
  exhaust: readonly (readonly number[])[];
  /** 後輪の角度と、1 コマで回った角度 [°] */
  wheel: number;
  wheelMoved: number;
  /** 時刻 [s] */
  clock: number;
}
const STROKES = ['吸気行程', '圧縮行程', '膨張行程', '排気行程'];

type Anchor = 'start' | 'middle' | 'end';
/** 文字の位置とそろえ方 */
type Spot = readonly [x: number, y: number, anchor: Anchor];

/** 並べ方。長さは px */
interface Layout {
  W: number;
  /** 上の端の y と、そこからの高さ */
  top: number;
  H: number;
  narrow: boolean;
  engine: Placement;
  /** 管の曲がりの大きさ */
  bend: number;
  /** 吸気管の、ポートの口からの折れ線 */
  intake(port: Mouth, s: number): Pt[];
  /** インジェクターの、吸気管に沿ったポートの口からの距離 [mm] と向き [°] */
  injector: readonly [along: number, angle: number];
  /** マフラーの長さの縮尺 [px/m] */
  stockK: number;
  sportsK: number;
  /** 出口の位置（y を省くと排気ポートの高さ）と、マフラーの向き [°] */
  outlet: readonly [x: number, y: number | null, angle: number];
  /** 排気ポートの口からマフラーの入口までの折れ線。dir はマフラーの向き */
  exhaust(port: Mouth, inlet: Pt, dir: Pt): Pt[];
  /** 名前の位置。管に沿って置くものは、管から決める */
  cleanerAt(box: Pt, mouth: Pt): Spot;
  /** スロットルとインジェクターの名前の、部品からのずれ */
  throttleBy: Pt;
  injectorBy: Pt;
  exhaustAt(line: Polyline): Spot;
  roadAt: Spot;
  /** 縦に置いたマフラーの、名前を並べる x と、マフラーの名前の位置 */
  column?: { x: number; muffler: Spot };
  /** 弁のリフトの図の、左右の端と軸の y */
  lift: readonly [x0: number, x1: number, y: number];
  /** 今の角度・行程・点火の行の左端 */
  stateAt: Pt;
  /** 圧力の色の凡例の左端と、スローの速さの右端 */
  keyAt: Pt;
  slowAt: Pt;
  /** 回転のマーク（クランクと後輪）の丸の中心 */
  crankAt: Pt;
  wheelAt: Pt;
  /** ヘッドの拡大図の範囲と縮尺 */
  detail?: { x: number; y: number; w: number; h: number; s: number };
}

const RAD = Math.PI / 180;
const polar = (deg: number): Pt => [Math.cos(deg * RAD), Math.sin(deg * RAD)];
const move = (p: Pt, d: Pt, k: number): Pt => [p[0] + d[0] * k, p[1] + d[1] * k];

/* 縦置きの吸気は、ポートからまっすぐ横へ */
const straight = ({ at, dir }: Mouth, s: number): Pt[] => [at, move(at, dir, 62 * s)];
/* 実車の吸気は、ヘッドの上から前へ曲がってエアクリーナーへ */
const forward = ({ at, dir }: Mouth, s: number): Pt[] => {
  const corner = move(at, dir, 34 * s);
  return [at, corner, move(corner, polar(200), 80 * s)];
};
/** 口からまっすぐ進んで、高さ y に着く点 */
const down = ({ at, dir }: Mouth, y: number): Pt => move(at, dir, (y - at[1]) / dir[1]);

const LAYOUTS: Record<View, { wide: Layout; narrow: Layout }> = {
  upright: {
    wide: {
      W: 960,
      top: 0,
      H: 396,
      narrow: false,
      engine: { cx: 262, cy: 318, s: 1.12 },
      bend: 24,
      intake: straight,
      injector: [10, -100],
      stockK: 610,
      sportsK: 340,
      outlet: [938, null, 0],
      exhaust: (port, inlet) => [port.at, inlet],
      cleanerAt: (box) => [box[0], box[1] + 20, 'middle'],
      throttleBy: [-13, 72],
      injectorBy: [0, -46],
      exhaustAt: (line) => [line.at(line.len / 2)[0], line.at(0)[1] - 18, 'middle'],
      roadAt: [938, 226, 'end'],
      lift: [690, 938, 326],
      stateAt: [690, 374],
      keyAt: [760, 20],
      slowAt: [740, 20],
      crankAt: [66, 280],
      wheelAt: [66, 330],
      detail: { x: 356, y: 172, w: 312, h: 212, s: 1.75 },
    },
    narrow: {
      W: 452,
      top: -22,
      H: 874,
      narrow: true,
      engine: { cx: 212, cy: 278, s: 0.96 },
      bend: 26,
      intake: straight,
      injector: [10, -100],
      stockK: 470,
      sportsK: 215,
      outlet: [334, 398, 90],
      exhaust: (port, inlet) => [port.at, [inlet[0], port.at[1]], inlet],
      cleanerAt: (box) => [12, box[1] + 22, 'start'],
      throttleBy: [-23, 64],
      injectorBy: [0, -56],
      exhaustAt: () => [440, 103, 'end'],
      roadAt: [440, 428, 'end'],
      column: { x: 370, muffler: [278, 356, 'end'] },
      lift: [20, 436, 800],
      stateAt: [20, 838],
      keyAt: [12, -3],
      slowAt: [440, -3],
      crankAt: [34, 252],
      wheelAt: [34, 306],
      detail: { x: 14, y: 450, w: 424, h: 270, s: 2.2 },
    },
  },
  bike: {
    wide: {
      W: 960,
      top: 0,
      H: 396,
      narrow: false,
      engine: { cx: 345, cy: 243, s: 0.98, rot: -80, mirror: true },
      bend: 28,
      intake: forward,
      injector: [27, -40],
      stockK: 700,
      sportsK: 340,
      outlet: [934, 318, -4],
      /* マフラーの手前で、マフラーの傾きに合わせる */
      exhaust: (port, inlet, dir) => {
        const before = move(inlet, dir, -44);
        return [port.at, down(port, before[1]), before, inlet];
      },
      cleanerAt: (_, mouth) => [mouth[0] + 46, mouth[1] + 8, 'start'],
      throttleBy: [34, -26],
      injectorBy: [22, 0],
      exhaustAt: (line) => [line.at(line.len / 2)[0], line.at(line.len / 2)[1] + 26, 'middle'],
      roadAt: [590, 166, 'start'],
      lift: [590, 938, 92],
      stateAt: [590, 142],
      keyAt: [760, 20],
      slowAt: [740, 20],
      crankAt: [500, 214],
      wheelAt: [500, 264],
    },
    narrow: {
      W: 452,
      top: -22,
      H: 619,
      narrow: true,
      engine: { cx: 306, cy: 232, s: 0.93, rot: -80, mirror: true },
      bend: 26,
      intake: forward,
      injector: [27, -40],
      stockK: 400,
      sportsK: 185,
      outlet: [440, 385, 0],
      exhaust: (port, inlet) => [port.at, down(port, inlet[1]), inlet],
      cleanerAt: (_, mouth) => [mouth[0] + 40, mouth[1] + 8, 'start'],
      throttleBy: [28, -24],
      injectorBy: [16, 0],
      exhaustAt: () => [100, 417, 'start'],
      roadAt: [440, 472, 'end'],
      lift: [20, 436, 545],
      stateAt: [20, 583],
      keyAt: [12, -3],
      slowAt: [440, -3],
      crankAt: [330, 50],
      wheelAt: [330, 104],
    },
  },
};

/** 図ごとに違う id（斜線の模様と切り抜き）を作る */
let made = 0;

export class EngineFigure {
  private sections: EngineSection[] = [];
  private intake!: Intake;
  private exhaust: Cell[] = [];
  /** 動く部品（ロッカーアームとローラー）を指す引き出し線 */
  private follow: ((phi: number) => void)[] = [];
  private throttleText!: SVGTextElement;
  private angleText!: SVGTextElement;
  private cursor!: SVGPathElement;
  private strokeText!: SVGTextElement;
  private lamp!: SVGCircleElement;
  private rangeText!: SVGTextElement;
  private slowText!: SVGTextElement;
  private crank!: Rotor;
  private wheel!: Rotor;
  private range = 50;
  private slow = '';
  private crankRpm = 0;
  /** 後輪の回転数 [rpm]。車体を走らせないときは null */
  private wheelRpm: number | null = 0;

  constructor(
    private readonly svg: SVGSVGElement,
    private spec: EngineSpec,
    private view: View,
    private narrow: boolean,
  ) {
    this.build();
  }
  /** エンジンかマフラーを替える */
  setSpec(spec: EngineSpec): void {
    this.spec = spec;
    this.build();
  }
  setView(view: View): void {
    if (view === this.view) return;
    this.view = view;
    this.build();
  }
  /** 狭い画面の並べ方にする */
  setNarrow(narrow: boolean): void {
    if (narrow === this.narrow) return;
    this.narrow = narrow;
    this.build();
  }
  /** 圧力の色が最も濃くなる、大気との差 [kPa] */
  setRange(kPa: number): void {
    this.range = kPa;
    this.rangeText.textContent = `±${kPa} kPa`;
  }
  /** スローの速さの表示。実際の速さのときは空にする */
  setSlow(text: string): void {
    this.slow = text;
    this.slowText.textContent = text;
  }
  /** クランクと後輪の回転数 [rpm]。車体を走らせないときは wheel を null にして、後輪のマークを隠す */
  setRpm(crank: number, wheel: number | null): void {
    this.crankRpm = crank;
    this.wheelRpm = wheel;
    this.crank.setRpm(crank);
    this.wheel.setRpm(wheel ?? 0);
    this.wheel.g.setAttribute('visibility', wheel === null ? 'hidden' : 'visible');
  }
  private get lay(): Layout {
    return LAYOUTS[this.view][this.narrow ? 'narrow' : 'wide'];
  }

  private build(): void {
    const { svg, lay } = this,
      { s } = lay.engine,
      id = `en${made++}`;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 ${lay.top} ${lay.W} ${lay.H}`);
    svg.classList.toggle('nar', lay.narrow);
    this.follow = [];
    const defs = svgEl('defs', {}, svg),
      hatch = addHatch(defs, `${id}-s`, s),
      flat = addHatch(defs, `${id}-p`, 1),
      wool = svgEl('pattern', { id: `${id}-w`, width: 11, height: 9, patternUnits: 'userSpaceOnUse' }, defs),
      geo = new EngineGeometry(this.spec);
    svgEl('path', { class: 'en-wool', d: 'M0 3q2.7-4 5.5 0t5.5 0M-2.7 7.5q2.7-4 5.5 0t5.5 0t5.5 0' }, wool);
    if (this.view === 'bike') this.drawGearbox(place(lay.engine, [-OFFSET, 0]), s);
    /* 管は、フランジがヘッドに隠れるよう断面の奥に描く。位置は断面のポートから決まる */
    const pipes = svgEl('g', {}, svg),
      section = new EngineSection(svg, geo, lay.engine, hatch, true, `${id}-g`);
    this.sections = [section];

    /* 吸気 */
    const inMouth = section.portMouth(-1),
      inLine = new Polyline(roundCorners(lay.intake(inMouth, s), lay.bend)),
      [along, angle] = lay.injector,
      tip = inLine.side(along * s, (INTAKE_D * s) / 2 - 3.5);
    const intake = new Intake(pipes, inLine, s, flat, `${id}-b`);
    this.intake = intake;
    drawInjector(pipes, tip, angle, s);
    this.text('エアクリーナー', lay.cleanerAt(intake.boxBottom, intake.mouth));
    const below = lay.throttleBy[1] > 0,
      name = move(intake.throttle, lay.throttleBy, 1);
    this.lead(intake.throttle, name);
    this.throttleText = this.text(
      'スロットル 0 %',
      below ? [name[0], name[1] + this.lineH + 1, 'middle'] : [name[0] + 4, name[1] + 3, 'start'],
    );
    const back = move(tip, polar(angle), 24 * s);
    this.lead(back, move(back, lay.injectorBy, 1), 'インジェクター', lay.injectorBy[0] > 0 ? 'start' : 'end');

    this.drawExhaust(pipes, section, flat, `${id}-w`);
    if (lay.detail) this.drawDetail(section, defs, id);
    this.drawLift(geo);
    this.drawState();
    /* 実車の向きは左が前なので、クランクも後輪も反時計回り */
    const turn = this.view === 'bike' ? -1 : 1;
    this.crank = new Rotor(svg, ...lay.crankAt, 'クランク', turn);
    this.wheel = new Rotor(svg, ...lay.wheelAt, '後輪', turn);
    this.setRpm(this.crankRpm, this.wheelRpm);
  }

  /** 凡例（圧力の色・スローの速さ）と、今の角度・行程・点火の行 */
  private drawState(): void {
    const { svg, lay } = this,
      em = lay.narrow ? 12 : 10,
      [kx, ky] = lay.keyAt,
      [sx, sy] = lay.stateAt;
    let x = kx;
    for (const [cls, name] of [
      ['en-gas', '大気圧より高い'],
      ['en-gas en-lo', '低い'],
    ]) {
      svgEl('rect', { class: cls, style: '--en-k:92%', x: n(x), y: ky - em + 1, width: em, height: em, rx: 2 }, svg);
      this.text(name, [x + em + 5, ky, 'start']);
      x += em * (name.length + 2.2);
    }
    this.rangeText = this.text(`±${this.range} kPa`, [x, ky, 'start']);
    this.slowText = this.text(this.slow, [...lay.slowAt, 'end']);
    this.angleText = svgEl<SVGTextElement>('text', { x: sx, y: sy }, svg);
    this.strokeText = this.text('', [sx + em * 10.6, sy, 'start']);
    const lampX = sx + em * 16.8;
    this.lamp = svgEl<SVGCircleElement>(
      'circle',
      { class: 'en-lamp', cx: n(lampX), cy: sy - em * 0.36, r: em * 0.38 },
      svg,
    );
    this.text('点火', [lampX + em * 0.9, sy, 'start']);
  }

  private drawExhaust(g: Element, section: EngineSection, hatch: ReturnType<typeof addHatch>, wool: string): void {
    const { lay } = this,
      { s } = lay.engine,
      segs = this.spec.exhaust,
      stock = segs.length === 7,
      port = section.portMouth(1),
      [x, y, angle] = lay.outlet,
      scale = {
        k: stock ? lay.stockK : lay.sportsK,
        w: PIPE_W * s * (lay.narrow ? 0.86 : 1),
        inlet: (EXHAUST_D * s) / 2,
        skin: lay.narrow ? 2.6 : 3.2,
      },
      pipe = new Brush(svgEl('g', {}, g), hatch),
      holder = svgEl('g', {}, g),
      b = new Brush(holder, hatch),
      muffler = stock ? stockMuffler(b, segs, scale) : sportsMuffler(b, segs, scale, wool),
      dir = polar(angle),
      inlet = move([x, y ?? port.at[1]], dir, -muffler.len),
      /* 縦に置いた純正のマフラーは、筒の太い側を左に向けて、右に名前を並べる */
      flip = lay.column && stock ? -1 : 1,
      line = new Polyline(roundCorners(lay.exhaust(port, inlet, dir), lay.bend)),
      w = EXHAUST_D * s;
    holder.setAttribute('transform', `translate(${n(inlet[0])} ${n(inlet[1])}) rotate(${angle}) scale(1 ${flip})`);
    pipe.tube(line, [0, line.len], w, 0, [0, 1], 60);
    pipe.sleeve(line, [0, 5 * s], [w, w + 17 * s]);
    this.exhaust = [...pipe.cells, ...b.cells];
    this.text('エキゾーストパイプ', lay.exhaustAt(line));
    const toFig = ([u, v]: Pt): Pt => [
      inlet[0] + u * dir[0] - v * flip * dir[1],
      inlet[1] + u * dir[1] + v * flip * dir[0],
    ];
    for (const label of muffler.labels) this.partLabel(label, toFig);
    const total = segs.reduce((sum, seg) => sum + seg.len, 0);
    this.text(`音の経路 ${total.toFixed(2)} m（排気弁から出口まで）`, lay.roadAt);
  }
  private partLabel({ text, u, top, bottom, side, end, point }: PartLabel, toFig: (p: Pt) => Pt): void {
    const { column, narrow } = this.lay;
    if (column) {
      const y = toFig([end ? u - 8 : u, 0])[1];
      if (text === 'マフラー') this.text(text, column.muffler);
      else if (point && !end) this.lead(toFig([u + 22, -point[1]]), [column.x, toFig([u + 22, 0])[1]], text, 'start');
      else this.text(text, [column.x + 3, y + 4, 'start']);
      return;
    }
    const up = side === 'top',
      p = toFig([u, up ? top : bottom]),
      /* 狭い画面では、右端にそろえる名前を隣の名前の下の行へ送る */
      y = p[1] + (up ? -7 : 7 + this.lineH + (end && narrow ? 18 : 0));
    if (point) {
      const q = toFig(point);
      this.lead(q, [end ? q[0] : p[0], up ? y + 3 : y - this.lineH]);
    }
    this.text(text, [p[0], y, end ? 'end' : 'middle']);
  }

  /** 実車の向きの、クランクケースの奥につながる変速機 */
  private drawGearbox([x, y]: Pt, s: number): void {
    const g = svgEl('g', { transform: `translate(${n(x)} ${n(y)}) scale(${s})` }, this.svg);
    svgEl('path', { class: 'en-box', d: 'M-10 -62H96Q118 -60 118 -38V38Q118 64 92 64H-10Z' }, g);
    for (const [cx, cy, r] of [
      [74, -22, 24],
      [84, 24, 23],
    ])
      for (const q of [r, 6]) svgEl('circle', { class: 'en-hid', cx, cy, r: q }, g);
    this.text('変速機', [x + 78 * s, y + 64 * s + 5 + this.lineH, 'middle']);
  }

  /** ヘッドの拡大図と、部品の名前 */
  private drawDetail(main: EngineSection, defs: Element, id: string): void {
    const { svg, lay } = this,
      { detail } = lay;
    if (!detail) return;
    const { x, y, w, h, s } = detail,
      { geo } = main,
      box = { x, y, width: w, height: h, rx: 6 },
      /* 拡大する範囲の、下の端の高さと、半分の幅 [mm] */
      y0 = geo.deck - 12,
      half = 72,
      p = main.toFig([-half, y0 + h / s]),
      q = main.toFig([half, y0]);
    svgEl('rect', box, svgEl('clipPath', { id: `${id}-d` }, defs));
    svgEl('rect', { ...box, class: 'en-win' }, svg);
    const d = new EngineSection(
      svgEl('g', { 'clip-path': `url(#${id}-d)` }, svg),
      geo,
      { cx: x + w / 2, cy: y + h + y0 * s, s },
      addHatch(defs, `${id}-e`, s),
      false,
      `${id}-h`,
    );
    this.sections.push(d);
    svgEl(
      'rect',
      { class: 'en-mag', x: n(p[0]), y: n(p[1]), width: n(q[0] - p[0]), height: n(q[1] - p[1]), rx: 3 },
      svg,
    );
    const em = lay.narrow ? 12 : 10,
      pad = lay.narrow ? 8 : 6,
      left = (at: Pt, ly: number, t: string) => this.lead(d.toFig(at), [x + pad + t.length * em + 3, ly], t, 'end'),
      right = (at: Pt, ly: number, t: string) =>
        this.lead(d.toFig(at), [x + w - pad - t.length * em - 3, ly], t, 'start'),
      { intake, exhaust, deck, camY } = geo,
      /* 引き出し線の先は、部品と一緒に動かす。ロッカーアームは支点から弁の側の腕の中ほど、ローラーは中心 */
      armPoint = (v: ValveTrain): Pt => {
        const tip = v.at(STEM_TIP + 5, 0);
        return [(v.pivot[0] + tip[0]) / 2, (v.pivot[1] + tip[1]) / 2];
      },
      moved = (v: ValveTrain, p: Pt, phi: number) => v.swing(p, v.rockerAngle(geo.lift(v.side, phi))),
      arm = left(armPoint(intake), y + 18, 'ロッカーアーム'),
      roller = right(exhaust.roller, y + 18, 'ローラー');
    this.follow = [
      (phi) => arm(d.toFig(moved(intake, armPoint(intake), phi))),
      (phi) => roller(d.toFig(moved(exhaust, exhaust.roller, phi))),
    ];
    left(intake.at(43, 7), y + h * 0.4, '弁ばね');
    left([-50, deck + 17], y + h * 0.84, '吸気');
    right([50, deck + 14], y + h * 0.82, '排気');
    right(plugOf(geo), y + h * 0.95, '点火プラグ');
    const cam = d.toFig([0, deck + 82]);
    this.lead(d.toFig([0, camY + 8]), cam);
    this.text('カム', [cam[0], cam[1] - 3, 'middle']);
  }

  /** 弁のリフトの図と、今の角度の線 */
  private drawLift(geo: EngineGeometry): void {
    const { lay, spec } = this,
      [x0, x1, y0] = lay.lift,
      g = svgEl('g', {}, this.svg);
    svgEl('path', { class: 'gl', d: `M${x0} ${y0}H${x1}` }, g);
    for (const [deg, t] of [
      [0, '吸気上死点'],
      [180, '下死点'],
      [360, '燃焼上死点'],
      [540, '下死点'],
    ] as const) {
      const x = this.liftX(deg);
      svgEl('path', { class: 'gl', d: `M${n(x)} ${y0 - 40}V${y0 + 4}` }, g);
      this.text(t, [x + 3, y0 + 16, 'start']);
    }
    const max = Math.max(spec.inValve.lift, spec.exValve.lift) * 1e3;
    for (const [cls, side, { open, dur }] of [
      ['t2', -1, spec.inValve],
      ['t1', 1, spec.exValve],
    ] as const) {
      let d = '',
        last = Number.POSITIVE_INFINITY;
      for (let k = 0; k <= 80; k++) {
        const deg = open + (dur * k) / 80,
          x = this.liftX(deg);
        /* 図の右端を越えたら、左端から描き直す */
        d += `${x < last ? 'M' : 'L'}${n(x)} ${n(y0 - (34 * geo.lift(side, deg)) / max)}`;
        last = x;
      }
      svgEl('path', { class: cls, d }, g);
    }
    this.text('弁のリフトと角度', [x0, y0 - 48, 'start']);
    for (const [cls, x, t] of [
      ['t2', x1 - 112, '吸気'],
      ['t1', x1 - 48, '排気'],
    ] as const) {
      svgEl('path', { class: cls, d: `M${x} ${y0 - 52}h16` }, g);
      this.text(t, [x + 20, y0 - 48, 'start']);
    }
    this.cursor = svgEl<SVGPathElement>('path', { class: 'opl' }, g);
  }
  private liftX(deg: number): number {
    const [x0, x1] = this.lay.lift;
    return x0 + ((((deg % 720) + 720) % 720) / 720) * (x1 - x0);
  }

  /** 名前の文字の高さ */
  private get lineH(): number {
    return this.narrow ? 11 : 9;
  }
  private text(t: string, [x, y, anchor]: Spot): SVGTextElement {
    return svgEl<SVGTextElement>('text', { class: 'lb2', x: n(x), y: n(y), 'text-anchor': anchor }, this.svg, t);
  }
  /** 部品の点 from から to への引き出し線と名前。返す関数で、部品の側の点を動かせる */
  private lead(from: Pt, to: Pt, t = '', anchor: Anchor = 'middle'): (from: Pt) => void {
    const line = svgEl('path', { class: 'en-lead' }, this.svg),
      dot = svgEl('circle', { class: 'en-dot', r: 1.6 }, this.svg),
      set = ([x, y]: Pt) => {
        line.setAttribute('d', `M${n(x)} ${n(y)}L${n(to[0])} ${n(to[1])}`);
        dot.setAttribute('cx', n(x));
        dot.setAttribute('cy', n(y));
      };
    set(from);
    if (t) this.text(t, [to[0] + (anchor === 'end' ? -3 : 3), to[1] + 3.5, anchor]);
    return set;
  }

  update(st: FigState): void {
    const { range } = this,
      last = st.intake.length - 1,
      phi = ((st.phi % 720) + 720) % 720,
      list = shots(phi, st.moved, 360, st.clock, 720),
      section = {
        shots: list,
        cycle: st.cycle,
        running: st.running,
        portIn: st.intake[last],
        portEx: st.exhaust[0][0],
      };
    for (const s of this.sections) s.update(section, range);
    for (const c of this.intake.cells) c.paint.pressure(sampleAt(st.intake, c.q), range);
    for (const c of this.exhaust) c.paint.pressure(sampleAt(st.exhaust[c.seg], c.q), range);
    this.intake.setThrottle(st.throttle);
    this.throttleText.textContent = `スロットル ${Math.round(st.throttle * 100)} %`;
    /* 残像の間は引き出し線が震えるので、弁が閉じているときの位置に止める */
    for (const f of this.follow) f(list.length > 1 ? 360 : phi);
    /* 線と文字は、最も濃い姿の角度に合わせる */
    const main = list[list.length - 1].at,
      deg = ((main % 720) + 720) % 720,
      y = this.lay.lift[2];
    this.cursor.setAttribute('d', `M${n(this.liftX(deg))} ${y - 44}V${y + 4}`);
    this.angleText.textContent = `クランク角 ${Math.round(deg) % 720}°`;
    this.strokeText.textContent = STROKES[Math.floor(deg / 180) % 4];
    this.lamp.classList.toggle('on', st.running && st.cycle.at(deg).spark);
    this.crank.spin(phi, st.moved, st.clock);
    this.wheel.spin(st.wheel, st.wheelMoved, st.clock);
  }
}
