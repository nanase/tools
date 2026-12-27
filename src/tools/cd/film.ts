/** 上の図: プレーヤーの立体・ピットの立体・重ねる名前と、図の上の操作 */
import { pixelRatio } from '@lib/gfx/canvas';
import { type GLNoticeEls, type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';
import { $ } from '@lib/ui/dom';
import { Turn } from '@lib/ui/turn';
import { open } from './draw';
import type { Drive } from './drive';
import { type Box, nearKnob, pitLabels, playerLabels, printedLabel, zoomLines } from './labels';
import { SAMPLES, SUB } from './optics';
import { Pace } from './pace';
import { Pits } from './pits';
import { Player, type PlayerState } from './player';
import type { V3 } from './shapes';
import { BIT, BITS } from './tracks';
import { MINUTES, R_IN, R_OUT, timeAt } from './travel';

/** プレーヤーを見る所と、そこまでの距離。拡大図を右に重ねるときは、見る所を右へずらす */
const LOOK: V3 = [13, -11, 4],
  SLIDE = 58,
  NEAR = 250,
  NEAR_ALONE = 330,
  FOCUS = 3.9;
/** 画素密度の上限 */
const PLAYER_DPR = 1.75,
  PIT_DPR = 1.5;

export interface Shown {
  /** 図に出している（なめらかに変わる）ピットの高さ・ピントのずれ・トラックのずれ [µm] */
  depth: number;
  focus: number;
  off: number;
}

export class Film {
  private readonly root = $('#cd-film');
  private readonly playerBox = $('#cd-player');
  private readonly pitBox = $('#cd-pit');
  private readonly over = $<HTMLCanvasElement>('#cd-over');
  private readonly player: Player;
  private readonly pits: Pits;
  private readonly turns: readonly [Turn, Turn];
  private readonly gl: readonly GLWatch[];
  private ready = false;
  readonly pace = new Pace();

  /** changed は、描き直しが要るとき。seek は、読み取り部を引いて再生位置 [分] を変えたとき */
  constructor(
    private readonly drive: Drive,
    private readonly changed: () => void,
    private readonly seek: (minute: number) => void,
  ) {
    const cvs = [this.playerBox, this.pitBox].map((b) => $<HTMLCanvasElement>('canvas', b)),
      els: GLNoticeEls = { msg: $('#cd-msg'), view: this.root, busy: $('#cd-busy') };
    this.player = new Player(cvs[0]);
    this.pits = new Pits(cvs[1]);
    this.gl = cvs.map((cv) =>
      watchGLLoss(cv, els, {
        kept: () => false,
        stop: () => {
          this.ready = false;
        },
      }),
    );
    /* 読み取り部をつかむ操作を先に受ける */
    this.drag();
    const turn = { prefix: 'cd', perPx: 0.006, perKey: -0.1, changed };
    this.turns = [
      new Turn(this.playerBox, { yaw: 0.36, pitch: 0.66 }, { yaw: 1.2, low: 0.12, high: 1.3 }, turn),
      new Turn(this.pitBox, { yaw: -0.5, pitch: 0.62 }, { yaw: 1.3, low: 0.3, high: 1.35 }, turn),
    ];
    void this.prepare(els);
  }
  private async prepare(els: GLNoticeEls): Promise<void> {
    try {
      await Promise.all([this.player.init(printedLabel()), this.pits.init()]);
    } catch (e) {
      this.gl[0].fail(
        e,
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。音は再生できます。'
          : '立体図を準備できませんでした。',
      );
      return;
    }
    if (this.gl.some((g) => g.lost)) return;
    this.ready = true;
    els.busy.hidden = true;
    this.changed();
  }
  /** 読み取り部を左右に引く操作 */
  private drag(): void {
    const face = $('.cd-turn', this.playerBox);
    let grab: { id: number; x: number; r: number; perPx: number } | null = null;
    const over = (e: PointerEvent): boolean => {
      const b = face.getBoundingClientRect();
      return this.ready && nearKnob(this.player, this.drive.r, e.clientX - b.left, e.clientY - b.top);
    };
    face.addEventListener('pointerdown', (e) => {
      /* つかんでいる間は、2 本目の指で視点を回さない */
      if (grab) e.stopImmediatePropagation();
      if (e.button || grab || !over(e)) return;
      const wide = this.player.at([R_OUT, -8, 0])[0] - this.player.at([R_IN, -8, 0])[0];
      grab = { id: e.pointerId, x: e.clientX, r: this.drive.r, perPx: (R_OUT - R_IN) / (wide || 1) };
      face.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
    });
    face.addEventListener('pointermove', (e) => {
      face.classList.toggle('cd-hold', grab !== null || over(e));
      if (grab?.id !== e.pointerId) return;
      const r = clamp(grab.r + (e.clientX - grab.x) * grab.perPx, R_IN, R_OUT);
      this.seek(clamp(Math.round((timeAt(r) / 60) * 2) / 2, 0, MINUTES));
      e.stopImmediatePropagation();
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      face.addEventListener(k, (e) => {
        if (grab?.id === e.pointerId) grab = null;
      });
  }
  draw(cut: boolean, shown: Shown): void {
    if (!this.ready) return;
    const { drive, player, pits, over } = this,
      [turn, pitTurn] = this.turns,
      outer = this.root.getBoundingClientRect(),
      inner = this.pitBox.getBoundingClientRect(),
      box: Box = { x: inner.left - outer.left, y: inner.top - outer.top, w: inner.width, h: inner.height },
      w = this.playerBox.clientWidth,
      h = this.playerBox.clientHeight,
      /* 拡大図が右にあるか、下にあるか */
      beside = box.x > w / 4,
      { yaw, pitch } = turn.pose,
      slide = beside ? SLIDE : 0,
      dist = beside ? NEAR : NEAR_ALONE,
      look: V3 = [LOOK[0] + slide * Math.cos(yaw), LOOK[1], LOOK[2] - slide * Math.sin(yaw)],
      eye: V3 = [
        look[0] + dist * Math.sin(yaw) * Math.cos(pitch),
        look[1] + dist * Math.sin(pitch),
        look[2] + dist * Math.cos(yaw) * Math.cos(pitch),
      ],
      state: PlayerState = { r: drive.r, angle: drive.angle, lift: drive.lift, tilt: drive.tilt, cut };
    player.draw(w, h, pixelRatio(PLAYER_DPR) * this.pace.scale, state, { eye, look, focus: FOCUS });
    const { clientWidth: pw, clientHeight: ph } = this.pitBox;
    pits.draw(pw, ph, pixelRatio(PIT_DPR) * this.pace.scale, { at: mod(drive.at, BITS * BIT), ...shown }, pitTurn.pose);
    const o = open(over);
    if (!o) return;
    const { g } = o;
    zoomLines(g, player.at([drive.r, drive.gapAt(drive.angle), 0]), box, beside);
    g.save();
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    playerLabels(g, player, w, state);
    g.restore();
    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    g.translate(box.x, box.y);
    pitLabels(g, pits, shown.off, drive.reader.signal[mod(Math.floor((drive.at / BIT) * SUB), SAMPLES)]);
    g.restore();
  }
}
