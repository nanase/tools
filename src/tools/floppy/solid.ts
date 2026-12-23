/** 立体の場面: 部品を時刻に合わせて置き、視点を決めて描く。部品の名前は上に重ねたキャンバスへ書く */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { FOV, flatness, type Mode, type Size, SPREAD, smooth, topness } from './camera';
import { RAW, radius, SEC_USED, type Side, sectorStart, TRACKS, toAddress } from './disk-format';
import {
  lookAt,
  type M4,
  multiply,
  perspective,
  projectPoint,
  rotationY,
  rotationZ,
  translation,
  type V3,
} from './matrix';
import { type Item, Painter, RECORD_W } from './painter';
import { DISK, DRIVE, LEAD, SCREW, SHUTTER_SLIDE } from './parts';
import type { SectorState } from './zoom';

export interface Scene {
  size: Size;
  mode: Mode;
  /** 縮尺の対数 [px/mm] */
  z: number;
  yaw: number;
  pitch: number;
  /** ディスクの分解の度合いと、ドライブへ差し込んだ度合い 0〜1 */
  apart: number;
  inserted: number;
  /** 円板が回った量 [周]、ヘッドのトラック、拡大の図の中央に置く半径 */
  turn: number;
  track: number;
  center: number;
  /** 読んでいる面（読んでいなければ null） */
  reading: Side | null;
  side: Side;
  /** アクセスランプ */
  lamp: boolean;
  /** 1 フレームの間に円板が回る量 [周] */
  blur: number;
  /** 拡大の図でのヘッドの高さ [px] と、下の操作の部分の高さ */
  headY: number;
  bar: number;
  dark: boolean;
  sans: string;
  /** 塗り分けるセクタ。key が同じ間は塗り直さない */
  key: string;
  sectors: readonly number[];
  state(sector: number): SectorState;
}

const TOP_MARK = 38;
type Rgb = readonly [number, number, number];
const PAINT: Record<Exclude<SectorState, 'none'>, readonly [Rgb, number]> = {
  todo: [[205, 150, 40], 190],
  done: [[60, 190, 95], 235],
  now: [[190, 255, 150], 255],
};
/** 近づいて、読んでいる面の記録だけを描く */
const oneSide = (s: Scene): boolean => s.mode === 'drive' && topness(s.z, s.size) > 0.35;

interface Label {
  text: string;
  mode: Mode;
  /** 指す点と、そこから文字までのずれ [px] */
  at(s: Scene): V3;
  dx: number;
  dy: number;
}
const headAt = (s: Scene): number => radius(s.track, 0);
const label = (mode: Mode, text: string, at: (s: Scene) => V3, dx: number, dy: number): Label => ({
  mode,
  text,
  at,
  dx,
  dy,
});
const LABELS: readonly Label[] = [
  label('parts', 'シャッター', ({ apart: e }) => [2, 40 + 30 * e, 1.9 + 40 * e], -90, -18),
  label('parts', 'ケース（表）', ({ apart: e }) => [38, -20, 1.6 + 40 * e], 60, -16),
  label('parts', 'ライナー', ({ apart: e }) => [34, -22, 21 * e], 74, 0),
  label('parts', '磁気ディスク', () => [37, -14, 0], 76, 6),
  label('parts', 'ハブ', () => [-14, -5, 0.3], -110, 8),
  label('parts', 'ライナー', ({ apart: e }) => [-34, -22, -17 * e], -70, 16),
  label('parts', 'ケース（裏）', ({ apart: e }) => [-42, -30, -36 * e], -56, 22),
  label('drive', 'ヘッド', (s) => [3, headAt(s) + 4, 3.7], 70, -58),
  label('drive', 'ステッピングモータ', () => [SCREW.x, 86, 4], -60, -34),
  label('drive', '送りねじ', () => [SCREW.x, 66, -2.4], -96, 0),
  label('drive', 'ハブ（モータが回す）', () => [-8, -6, 0.3], -150, 46),
  label('drive', '磁気ディスク', () => [33, -16, 0], 84, 22),
];

export class SolidView {
  private readonly painter: Painter;
  /** 円板の模様。dots は同じ中身を 1 画素ずつ見たもの */
  private readonly px = new Uint8Array(RECORD_W * TRACKS * 4);
  private readonly dots = new Uint32Array(this.px.buffer);
  private painted = '';
  private readonly items: readonly Item[];
  private readonly drive: Readonly<Record<keyof typeof DRIVE, Item>> = DRIVE;
  private readonly disk: Readonly<Record<keyof typeof DISK, Item>> = DISK;
  /** 部品の名前を消した後は、次に書くまで消し直さない */
  private written = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly over: HTMLCanvasElement,
  ) {
    this.painter = new Painter(canvas);
    this.items = [...Object.values(this.disk), ...Object.values(this.drive)];
  }
  async init(): Promise<void> {
    this.painted = '';
    await this.painter.init();
  }
  drop(): void {
    this.painter.drop();
  }
  get usable(): boolean {
    return this.painter.usable;
  }

  draw(s: Scene): void {
    const { w, h } = s.size,
      ratio = pixelRatio(2);
    resizeCanvas(this.canvas, w, h, ratio);
    this.record(s);
    this.place(s);
    const [eye, view] = this.camera(s),
      dark = s.dark,
      near = topness(s.z, s.size);
    this.painter.draw(this.items, {
      eye,
      view,
      back: dark ? [0.062, 0.07, 0.078] : [0.86, 0.875, 0.86],
      low: dark ? [0.16, 0.165, 0.18] : [0.4, 0.4, 0.39],
      high: dark ? [0.62, 0.66, 0.72] : [0.92, 0.95, 0.98],
      disk: [
        s.track,
        oneSide(s) ? radius(0, s.side) : TOP_MARK,
        s.blur,
        s.mode === 'drive' && s.inserted > 0.99 ? 1 - 0.7 * smooth(near) : 0,
      ],
    });
    this.names(s, view, ratio);
  }
  /** 部品の名前を消す */
  clear({ w, h }: Size): void {
    if (!this.written) return;
    fitContext(this.over, w, h, pixelRatio(2))?.clearRect(0, 0, w, h);
    this.written = false;
  }

  /** 円板の模様を塗る。離れて見るときは両面を重ねる */
  private record(s: Scene): void {
    const only = oneSide(s) ? s.side : null,
      key = `${s.key}/${only}`;
    if (key === this.painted) return;
    this.painted = key;
    const { px, dots } = this,
      ink = ([r, g, b]: Rgb, a: number): number => ((Math.round(a) << 24) | (b << 16) | (g << 8) | r) >>> 0;
    px.fill(0);
    for (const kind of ['todo', 'done', 'now'] as const)
      for (const n of s.sectors) {
        if (s.state(n) !== kind) continue;
        const a = toAddress(n);
        if (only !== null && a.side !== only) continue;
        const [col, alpha] = PAINT[kind],
          faint = Math.round(alpha * 0.55),
          pale = ink(col, faint),
          row = a.track * RECORD_W,
          from = Math.ceil((sectorStart(a.sector) / RAW) * RECORD_W),
          to = Math.floor(((sectorStart(a.sector) + SEC_USED) / RAW) * RECORD_W);
        dots.fill(ink(col, alpha), row + from, row + to + 1);
        /* 1 本は 1 画素に満たないので、隣のトラックへ薄く広げて見えるようにする */
        for (const t of [a.track - 1, a.track + 1]) {
          if (t < 0 || t >= TRACKS) continue;
          for (let i = t * RECORD_W + from; i <= t * RECORD_W + to; i++) if (dots[i] >>> 24 < faint) dots[i] = pale;
        }
      }
    this.painter.record(px);
  }

  /** 部品を時刻に合わせて置く */
  private place(s: Scene): void {
    const { disk, drive } = this,
      inDrive = s.mode === 'drive',
      e = smooth(s.apart),
      top = smooth(topness(s.z, s.size)) * (inDrive ? 1 : 0),
      flat = inDrive ? flatness(s.z, s.size) : 0,
      /** 差し込む前は手前にある */
      y = inDrive ? -118 * (1 - smooth(s.inserted)) : 0,
      open = inDrive ? smooth((s.inserted - 0.55) / 0.35) : 0,
      /** 差し込んだ後は、ケースを透かして中を見せる */
      see = inDrive ? smooth((s.inserted - 0.7) / 0.3) : 0,
      spin = rotationZ(inDrive ? -2 * Math.PI * (s.turn % 1) : 0);
    const put = (it: Item, x: number, dy: number, z: number, r?: M4): void => {
      const m = translation(x, y + dy, z);
      it.at = r ? multiply(m, r) : m;
    };
    put(disk.bottom, 0, 0, -36 * e);
    put(disk.linerLow, 0, 0, -0.6 - 17 * e);
    put(disk.media, 0, 0, 0, spin);
    put(disk.hub, 0, 0, 0, spin);
    put(disk.linerTop, 0, 0, 0.55 + 21 * e);
    for (const it of [disk.top, disk.label, disk.lines]) put(it, 0, 0, 40 * e);
    put(disk.shutter, SHUTTER_SLIDE * (1 - open), 30 * e, 40 * e);
    disk.top.alpha = (1 - 0.9 * see) * (1 - top);
    disk.label.alpha = 1 - 0.95 * see;
    disk.lines.alpha = disk.linerTop.alpha = 1 - see;
    disk.shutter.alpha = (1 - 0.8 * see) * (1 - top);

    for (const it of Object.values(drive)) it.hide = !inDrive;
    const hy = headAt(s),
      screw = rotationY(((radius(0, 0) - hy) / LEAD) * 2 * Math.PI);
    for (const it of [drive.carriage, drive.arm, drive.heads]) it.at = translation(0, hy, 0);
    for (const it of [drive.screw, drive.stepperBand]) it.at = multiply(translation(SCREW.x, 0, SCREW.z), screw);
    drive.stepper.at = translation(SCREW.x, 0, SCREW.z);
    drive.guide.at = translation(9, 0, -5);
    drive.rotor.at = drive.pin.at = spin;
    drive.arm.alpha = drive.heads.alpha = (1 - 0.7 * smooth(top * 1.4 - 0.4)) * (1 - flat);
    /* 読んでいる面の側のヘッドを明るくする */
    drive.arm.col = s.reading === 1 ? [0.35, 1.05, 0.45] : [0.72, 0.6, 0.3];
    drive.carriage.col = s.reading === 0 ? [0.12, 0.5, 0.2] : [0.1, 0.105, 0.115];
    drive.lamp.col = s.lamp ? [0.35, 1.6, 0.4] : [0.08, 0.24, 0.1];
  }

  private camera(s: Scene): [V3, M4] {
    const { w, h } = s.size,
      inDrive = s.mode === 'drive',
      k = inDrive ? smooth(topness(s.z, s.size)) : 0,
      mix = (a: number, b: number): number => a + (b - a) * k,
      dist = h / (SPREAD * Math.exp(s.z)),
      /* 真上から見るときはヘッドのある奥の側から見下ろし、円板の外周が下、記録が左から右へ並ぶ向きにする */
      yaw = mix(s.yaw, s.yaw > 0 ? Math.PI : -Math.PI),
      pitch = mix(s.pitch, 1.569),
      c: V3 = inDrive ? [0, mix(14, s.center), mix(-4, 0)] : [0, 6, 4],
      eye: V3 = [
        c[0] + dist * Math.cos(pitch) * Math.sin(yaw),
        c[1] - dist * Math.cos(pitch) * Math.cos(yaw),
        c[2] + dist * Math.sin(pitch),
      ],
      lift = mix(inDrive ? -0.21 : -0.16, (2 * s.headY) / h - 1);
    return [eye, multiply(perspective(FOV, w / h, Math.min(30, dist * 0.4), 1600, lift), lookAt(eye, c))];
  }

  private names(s: Scene, view: M4, ratio: number): void {
    const near = s.mode === 'drive' ? topness(s.z, s.size) : 0,
      alpha = s.mode === 'parts' ? smooth((s.apart - 0.6) / 0.3) : s.inserted < 0.999 ? 0 : 1 - near * 4;
    if (alpha <= 0) {
      this.clear(s.size);
      return;
    }
    const { w, h } = s.size,
      g = fitContext(this.over, w, h, ratio);
    if (!g) return;
    this.written = true;
    g.clearRect(0, 0, w, h);
    const small = w < 520,
      ink = s.dark ? '#e6e8e4' : '#15191c',
      bg = s.dark ? 'rgb(16 18 20/.8)' : 'rgb(250 251 248/.86)';
    g.font = `500 ${small ? 11 : 12.5}px ${s.sans}`;
    g.textBaseline = 'middle';
    g.globalAlpha = alpha;
    g.lineWidth = 1;
    g.strokeStyle = ink;
    for (const l of LABELS) {
      if (l.mode !== s.mode) continue;
      const [px, py] = projectPoint(view, l.at(s)),
        [x, y] = [(px * 0.5 + 0.5) * w, (0.5 - py * 0.5) * h],
        k = small ? 0.5 : 1,
        tw = g.measureText(l.text).width + 12,
        left = l.dx < 0,
        lx = Math.max(4 + (left ? tw : 0), Math.min(w - 4 - (left ? 0 : tw), x + l.dx * k)),
        ly = Math.max(14, Math.min(h - s.bar - 14, y + l.dy * k)),
        bx = left ? lx - tw : lx;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(lx, ly);
      g.stroke();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(x, y, 2.4, 0, 7);
      g.fill();
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect(bx, ly - 10, tw, 20, 4);
      g.fill();
      g.fillStyle = ink;
      g.fillText(l.text, bx + 6, ly + 0.5);
    }
    g.globalAlpha = 1;
  }
}
