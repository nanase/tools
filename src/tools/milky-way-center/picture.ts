/**
 * いて座A*の想像図の段階。ドラッグで見る向きを変え、奥を通る銀河の光が曲がる様子を見せる。
 * 近づいてから読み込む（client.ts が動的に import する）
 */
import { pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { $ } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';
import { HoleGL } from './hole-gl';
import { type Camera, camera, fitTurn, type Turn } from './lens';
import { Passing } from './passing';
import { PictureNames } from './picture-names';
import { DEG, MUAS, pictureWidth, smooth, toOne } from './view';

/** 初めに見る角度。観測からは、真上から 50° 以内が有望とされる */
const INC = 30 * DEG;
/** 銀河の写真の一辺の半分（正接）と、明るさ */
const GALAXY = Math.tan(8.5 * DEG),
  GALAXY_LIGHT = 0.6;
/** ガスの模様を進める速さ [GM/c³ /秒]。GM/c³ は約 21 秒なので、実際の約 100 倍 */
const PACE = 5;

export interface Frame {
  w: number;
  h: number;
  /** ブラックホールの画像を見ていたときの画面の幅 [°] */
  ring: number;
  /** 0 は撮影された画像、1 は想像図、2 はいちばん拡大した想像図 */
  depth: number;
  /** 名前の濃さ。出さないときは 0 */
  names: number;
  /** 動きを減らす設定 */
  calm: boolean;
  /** 指やマウスで押しているか */
  held: boolean;
}

export class Picture {
  private readonly turn: Turn = { inc: INC, az: 0 };
  private vel: [number, number] = [0, 0];
  private k = 1;
  private kTo = 1;
  private time = 20;
  private sky = 0;
  private readonly passing = new Passing();
  private inside = false;
  /** 見る向きを一度でも変えたか。変えたら案内を消す */
  private turned = false;
  /** 描く細かさ。間に合わないときは下げる */
  private scale = innerWidth < 700 ? 0.5 : 0.62;
  private dpr = pixelRatio(2);
  private late = 0;
  private readonly names: PictureNames;

  private constructor(
    private readonly gl: HoleGL,
    private readonly cv: HTMLCanvasElement,
    fig: HTMLElement,
    private readonly wake: () => void,
    calm: boolean,
  ) {
    this.names = new PictureNames(fig, wake);
    new Toggle($('#mw-bend'), {
      onChange: (on) => {
        this.kTo = on ? 1 : 0;
        wake();
      },
    });
    const pass = $('#mw-pass');
    if (calm) $('#mw-pass-t').textContent = '銀河の位置を変更';
    pass.addEventListener('click', () => {
      this.passing.pass(calm);
      wake();
    });
  }
  static async open(
    cv: HTMLCanvasElement,
    fig: HTMLElement,
    base: string,
    wake: () => void,
    calm: boolean,
  ): Promise<Picture> {
    const p = new Picture(await HoleGL.open(cv, base), cv, fig, wake, calm);
    /* 初めての描画は GPU の準備で時間がかかるので、見えない間に 1 回描く */
    cv.width = cv.height = 16;
    p.paint({ w: 16, h: 16, ring: 150 * MUAS, depth: 0.7, names: 0, calm, held: false });
    return p;
  }

  /** ドラッグや矢印キーで見る向きを変える [rad] */
  look(az: number, inc: number, glide = false): void {
    this.turned = true;
    this.vel = glide ? [az, inc] : [0, 0];
    this.turn.az += az;
    this.turn.inc = fitTurn(this.turn.inc + inc);
    this.names.close();
    this.wake();
  }
  grab(): void {
    this.vel = [0, 0];
    this.names.close();
  }
  /** 撮影された画像に戻ったとき。次に近づいたら、初めの向きから始める */
  hide(): void {
    this.names.hide();
    this.turn.inc = INC;
    this.turn.az = this.sky = 0;
    this.vel = [0, 0];
    this.inside = this.turned = false;
  }
  /** 円盤を下から見ているか */
  get below(): boolean {
    return this.turn.inc > Math.PI / 2;
  }
  /** 真上からの角度 [°]。下から見ているときは、真下からの角度 */
  get tilt(): number {
    const { inc } = this.turn;
    return Math.round(Math.min(inc, Math.PI - inc) / DEG);
  }

  /** dt 秒進めて描く。まだ動いていて、次も描くなら true を返す */
  step(dt: number, raw: number, s: Frame): boolean {
    this.pace(raw);
    const { depth, calm } = s;
    const k = this.k;
    this.k = calm ? this.kTo : toOne(k, this.kTo, dt * 1.1);
    if (!calm) this.time += dt * PACE;
    this.settle(dt, s);

    const want = depth > 0.985 ? 1 : 0.75 * smooth(0.5, 1, depth);
    this.sky = calm ? want : Math.min(want, this.sky + dt * 0.32);
    const at = this.camera(s);
    if (depth <= 0.93) this.inside = false;
    else {
      if (!this.inside) this.passing.reset(at, calm);
      this.inside = true;
      if (calm) this.passing.rest(at);
      else this.passing.flow(dt, at, this.names.reading ? 0.12 : 1);
    }
    this.paint(s);
    const ready = this.k === this.kTo;
    this.names.draw({
      ...s,
      uas: pictureWidth(s.ring, depth) / MUAS,
      cam: this.camera(s),
      turn: this.turn,
      k: this.k,
      table: this.gl.table,
      passing: this.passing,
      names: depth >= 0.97 && ready ? s.names : 0,
    });
    $('#mw-hint').hidden = this.turned;
    return !calm || !ready || this.vel.some((v) => Math.abs(v) > 1e-4);
  }
  /** 見る向きの勢いと、想像図を離れるときに初めの向きへ戻す動き */
  private settle(dt: number, s: Frame): void {
    const { turn, vel } = this;
    if (s.depth < 0.5) this.turned = false;
    if (s.depth < 0.9) {
      const e = s.calm ? 1 : 1 - Math.exp(-dt * 5),
        round = 2 * Math.PI;
      turn.inc += (INC - turn.inc) * e;
      turn.az += (Math.round(turn.az / round) * round - turn.az) * e;
      this.vel = [0, 0];
    } else if (s.held) {
      /* 止めてから離したときに流れないよう、押している間も勢いを弱める */
      this.vel = vel.map((v) => v * Math.exp(-dt * 14)) as [number, number];
    } else if (vel[0] || vel[1]) {
      turn.az += vel[0];
      turn.inc = fitTurn(turn.inc + vel[1]);
      this.vel = vel.map((v) => (s.calm || Math.abs(v) < 1e-4 ? 0 : v * Math.exp(-dt * 5))) as [number, number];
    }
  }
  private camera(s: Frame): Camera {
    return camera(this.turn, s.w, s.h, pictureWidth(s.ring, s.depth) / MUAS);
  }
  /** 描くのが間に合わないときは、ガスの細かさ、画面の細かさの順に下げる */
  private pace(ms: number): void {
    this.late = clamp(this.late + (ms > 24 ? 1 : -0.25), 0, 40);
    if (this.late < 30) return;
    this.late = 0;
    if (this.scale > 0.34) this.scale -= 0.12;
    else if (this.dpr > 1) this.dpr = Math.max(1, this.dpr - 0.5);
  }
  private paint(s: Frame): void {
    const { cv, turn, passing, dpr } = this,
      { w, h, depth } = s,
      cam = this.camera(s);
    const pw = Math.round(w * dpr),
      ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    const blur = 1 - smooth(0.42, 0.86, depth);
    this.gl.draw({
      w,
      h,
      uas: pictureWidth(s.ring, depth) / MUAS,
      cam,
      k: this.k,
      time: this.time,
      sky: 0.62 * this.sky,
      axes: passing.axes,
      frame: passing.frame(),
      size: GALAXY,
      /* 輪に見える間は光が集まって明るくなるので、その分だけ暗くする */
      lum: GALAXY_LIGHT * (0.62 + 1.08 * smooth(4, 20, passing.beta(cam))) * passing.lum * smooth(0.93, 1, depth),
      blur,
      gain: (1.15 + 0.35 * Math.cos(turn.inc) ** 2) * (1 + 1.1 * blur),
      scale: this.scale,
    });
  }
}
