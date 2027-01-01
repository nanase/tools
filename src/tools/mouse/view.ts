/** 「カーソルの動き」と「内部構造」の場面。マウスを動かし、センサの計算と立体図を 1 コマずつ進める */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { $, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { addBall, addOptic, addOutside, addRoom, type Kind, SOLID } from './assemble';
import { Ball } from './ball';
import { Drive } from './drive';
import { drawShot, drawSignals } from './eye';
import { type Canvas, partNames, rangeName, sensorLine, TALL_H, TALL_W, type Zoom } from './labels';
import type { Move } from './match';
import type { Cam } from './matrix';
import { HOLE } from './outside';
import type { Painter } from './painter';
import { camOf, deskPose, isRoomy, isWide, LIM, PAD, type Pose } from './place';
import { fpsAt, SPECS, type SpecKey, type State, Tracker } from './sensor';
import type { Surface } from './surface';
import { Tracks } from './tracks';

export type Scene = 'desk' | 'inside';
/** 机の上のマウスの位置 [mm] を、面の模様の位置 [µm] に直すときの原点 */
const ORIGIN = [777, 333] as const;
const onSurface = (x: number, z: number): readonly [number, number] => [x * 1000 + ORIGIN[0], z * 1000 + ORIGIN[1]];

const TROUBLE: Record<State, string> = {
  ok: '',
  weak: '表面の陰影がはっきり写らず、動きを正確に検出できません。',
  plain: '表面の陰影が写らず、動きを検出できません。',
  fast: '動きが速すぎて、前の画像とのずれを検出できません。',
  lift: '',
};
/** 読み取れなかったことを出しておく時間 [ms]。速すぎるときは、2 枚の画像を見比べられるように長くする */
const SHOW = 700;
const SHOW_FAST = 2500;
/** 見比べる 2 枚の画像を替えない時間 [ms] */
const KEEP = 800;

/** 1 コマに撮る枚数の上限。60 Hz で 1.3 m/s までは届かない。速く動かしても画面が止まらないようにする */
const MOST = 200;

/** 「内部構造」の視点。マウスの位置からのずれ */
function insidePose(kind: Kind, zoom: Zoom, aspect: number): Pose {
  if (isWide(aspect)) {
    if (zoom === 'mid') return [112, 150, 150, 0, 8, -2, 0.5];
    return kind === 'opt' ? [82, 19, 13, 0, 5, 14, 0.33] : [70, 47, 31, 3, 8, -5, 0.46];
  }
  const [x, y, z, tx, ty, tz, fov]: Pose =
      zoom === 'mid'
        ? [159, 213, 213, 0, 8, 4, 0.526]
        : kind === 'opt'
          ? [100, 38, 17, 0, 1, 19, 0.631]
          : [92, 62, 28, 4, 3, -4, 0.848],
    /* 幅が TALL_W より狭ければ、横に写る範囲が欠けないように遠ざかる */
    k = Math.max(1, TALL_W / TALL_H / aspect);
  return [tx + (x - tx) * k, ty + (y - ty) * k, tz + (z - tz) * k, tx, ty, tz, fov];
}

export class View {
  private readonly cv = $<HTMLCanvasElement>('#mus-gl');
  private readonly over = $<HTMLCanvasElement>('#mus-over');
  private readonly eye = $<HTMLCanvasElement>('#mus-eye');
  private readonly eyeBox = $('#mus-eyebox');
  private readonly cap = $('#mus-cap');
  private readonly say = $('#mus-say');
  private readonly miss = $('#mus-miss');
  private readonly missed = [$<HTMLCanvasElement>('#mus-prev'), $<HTMLCanvasElement>('#mus-now')] as const;
  private readonly hint = $('#mus-hint');
  private readonly count = $('#mus-cnt');
  private readonly back = $<HTMLButtonElement>('#mus-back');
  private readonly loop = frameLoop((dt, t) => this.frame(dt, t), { maxDt: 0.04, noNegative: true });

  private painter: Painter | null = null;
  private surface: Surface | null = null;
  private readonly drive = new Drive();
  private readonly tracks: Tracks;
  private tracker = new Tracker(SPECS.fast);
  private ball = new Ball();
  /** 前のコマまでにカーソルへ写した位置 [µm] */
  private read = { x: 0, y: 0 };
  /** 撮る枚数の端数 */
  private carry = 0;

  private scene: Scene | null = 'desk';
  private kind: Kind = 'opt';
  private zoom: Zoom = 'mid';
  private spec: SpecKey = 'fast';
  dpi = 400;

  private cam: Cam = camOf(deskPose(2), 2);
  /** 今の視点。まだ描いていなければ null */
  private pose: Pose | null = null;
  /** 「内部構造」で見る中心。マウスを少し遅れて追う */
  private readonly look = { x: this.drive.x, z: this.drive.z };
  /** 外側の濃さと、端に着いた合図（0〜1） */
  private shell = 1;
  private hit = 0;
  /** 読み取れなかった理由と、それを出しておく時刻 */
  private trouble: State = 'ok';
  private until = 0;
  private misses = 0;
  private swapAt = 0;
  /** 直前に動かした向きと位置 */
  private dir: [number, number] = [0, 0];
  private from = { x: this.drive.x, z: this.drive.z };
  private grab: { id: number; x: number; z: number } | null = null;

  constructor(private readonly sans: string) {
    this.tracks = new Tracks(sans);
    this.listen();
    new ResizeObserver(() => this.wake()).observe(this.cv);
  }

  /* ---------- ページからの操作 ---------- */
  /** 立体図の準備ができたか、描けなくなった（null） */
  attach(p: Painter | null): void {
    this.painter = p;
    this.wake();
  }
  /** 場面を替える。null ならほかの場面を見ているので止める */
  show(s: Scene | null): void {
    this.scene = s;
    this.grab = null;
    this.restart();
    if (s) this.wake();
    else this.loop.cancel();
  }
  setKind(k: Kind): void {
    this.kind = k;
    this.restart();
  }
  setZoom(z: Zoom): void {
    this.zoom = z;
    this.wake();
  }
  setSpec(s: SpecKey): void {
    this.spec = s;
    this.restart();
  }
  /** 面を替え、線を消す */
  lay(s: Surface): void {
    this.surface = s;
    this.dir = [0, 0];
    this.restart();
    this.clear();
  }
  clear(): void {
    this.tracks.clear();
    this.wake();
  }
  home(): void {
    if (this.drive.lifting) return;
    this.grab = null;
    this.drive.carryHome();
    this.wake();
  }
  /** 直前に動かした位置 [µm] と向き。「動きの検出」へ引き継ぐ */
  get last(): { at: readonly [number, number]; dir: Move } {
    return { at: onSurface(this.from.x, this.from.z), dir: this.dir };
  }

  /** 机の上ではいつも光学式 */
  private get now(): Kind {
    return this.scene === 'inside' ? this.kind : 'opt';
  }
  private get aspect(): number {
    return this.cv.clientWidth / Math.max(1, this.cv.clientHeight);
  }
  /** 追跡を最初からやり直し、画像の下の説明を合わせる */
  private restart(): void {
    const { n, fps } = SPECS[this.spec];
    this.tracker = new Tracker(SPECS[this.spec]);
    this.read = { x: 0, y: 0 };
    /* 止まっていても、次のコマで最初の 1 枚を撮る */
    this.carry = 1;
    this.until = 0;
    this.misses = 0;
    setHtml(
      this.cap,
      this.now === 'opt'
        ? `センサの撮影画像<span>${n}×${n} 画素</span><span>${this.spec === 'fast' ? '最大' : ''}毎秒 ${fps} 枚</span>`
        : '受光素子の出力信号<span>A相とB相の位相差で<br>回転方向を検出</span>',
    );
    this.wake();
  }
  private wake(): void {
    if (this.scene && this.painter && this.surface) this.loop.resume();
  }

  /* ---------- 時間を進める ---------- */
  private frame(dt: number, t: number): boolean {
    const { painter, surface, scene, drive } = this;
    if (!painter || !surface || !scene || !this.cv.clientWidth) return false;
    const x0 = drive.x,
      z0 = drive.z,
      lift0 = drive.lift;
    drive.step(dt, RM.matches);
    const mx = drive.x - x0,
      mz = drive.z - z0;
    if (!drive.lifting && drive.lift < 0.3 && Math.hypot(mx, mz) > 0.02) {
      this.dir = [this.dir[0] * 0.85 + mx, this.dir[1] * 0.85 + mz];
      this.from = { x: drive.x, z: drive.z };
    }
    if (this.now === 'opt') this.sense(surface, x0, z0, lift0, dt, t);
    else if (drive.touching) {
      this.ball.roll(mx, mz);
      this.tracks.moveCursor(mx, mz, this.dpi);
    }
    this.tracks.moveMouse(drive.x, drive.z, mx, mz, this.dpi, drive.touching);
    this.tracks.flush((which, cv) => painter.paint(which, cv));

    const moving = this.follow(dt),
      edge = !drive.lifting && drive.atEdge;
    this.tell(t, edge);
    this.draw(painter, surface);
    const busy = !drive.still || moving || t < this.until;
    if (!busy) this.carry = 0;
    return busy;
  }
  /** コマの間に撮れる枚数だけ撮り、求めた動きをカーソルに写す */
  private sense(s: Surface, x0: number, z0: number, lift0: number, dt: number, t: number): void {
    const { drive, tracker, read } = this,
      want = fpsAt(tracker.spec, drive.speed) * dt + this.carry,
      n = Math.min(MOST, Math.floor(want));
    this.carry = want % 1;
    for (let i = 1; i <= n; i++) {
      const f = i / n,
        [x, y] = onSurface(x0 + (drive.x - x0) * f, z0 + (drive.z - z0) * f);
      tracker.step(s, x, y, lift0 + (drive.lift - lift0) * f);
      if (tracker.state === 'ok' || drive.lift >= 0.3 || drive.speed <= 0.012) continue;
      /* 速すぎたことは、あとから届く別の理由で書き換えない */
      if (this.trouble === 'fast' && tracker.state !== 'fast' && t < this.until) continue;
      this.trouble = tracker.state;
      this.until = t + (tracker.state === 'fast' ? SHOW_FAST : SHOW);
    }
    if (tracker.misses !== this.misses && t >= this.swapAt) {
      tracker.missed.forEach((shot, i) => {
        drawShot(this.missed[i], shot);
      });
      this.swapAt = t + KEEP;
    }
    this.misses = tracker.misses;
    this.tracks.moveCursor((tracker.x - read.x) / 1000, (tracker.y - read.y) / 1000, this.dpi);
    this.read = { x: tracker.x, y: tracker.y };
  }
  /** 視点と外側の濃さを目標へ近づける。まだ動いていれば true */
  private follow(dt: number): boolean {
    const { drive, look } = this,
      quick = RM.matches,
      near = this.zoom === 'near',
      ease = (rate: number): number => (quick ? 1 : 1 - Math.exp(-dt * rate));
    if (!this.grab) {
      const f = ease(near ? 2.6 : 2);
      look.x += (drive.x - look.x) * f;
      look.z += (drive.z - look.z) * f;
    }
    const goal = this.goal(),
      from = this.pose ?? goal,
      k = ease(6),
      next = from.map((v, i) => v + (goal[i] - v) * k) as unknown as Pose,
      left = Math.max(...next.map((v, i) => Math.abs(goal[i] - v)));
    this.pose = next;
    this.cam = camOf(next, this.aspect);
    const shell = this.scene === 'desk' ? 1 : near ? 0 : 0.09,
      hit = !drive.lifting && drive.atEdge ? 1 : 0;
    this.shell += (shell - this.shell) * ease(8);
    if (Math.abs(shell - this.shell) < 0.01) this.shell = shell;
    this.hit += (hit - this.hit) * Math.min(1, ease(14));
    if (Math.abs(hit - this.hit) < 0.02) this.hit = hit;
    const chasing = this.scene === 'inside' && !this.grab && Math.hypot(drive.x - look.x, drive.z - look.z) > 0.02;
    return left > 0.03 || this.shell !== shell || this.hit !== hit || chasing;
  }
  private goal(): Pose {
    if (this.scene === 'desk') return deskPose(this.aspect);
    const p = insidePose(this.kind, this.zoom, this.aspect),
      { x, z } = this.look;
    return [p[0] + x, p[1], p[2] + z, p[3] + x, p[4], p[5] + z, p[6]];
  }
  /** 状態の文と、速すぎたときの 2 枚の画像 */
  private tell(t: number, edge: boolean): void {
    const { drive } = this,
      bad = t < this.until,
      text = drive.lifting
        ? 'マウスを持ち上げている間、カーソルは動きません。'
        : edge
          ? '動かせる範囲の端です。マウスを持ち上げて中央に戻すと、続けて動かせます。'
          : bad
            ? TROUBLE[this.trouble]
            : '';
    setText(this.say, text);
    this.say.toggleAttribute('data-bad', bad && !drive.lifting && !edge);
    this.miss.hidden = !(bad && this.trouble === 'fast' && !drive.lifting);
    if (text) this.used();
    this.back.setAttribute('aria-disabled', String(drive.lifting));
    this.back.toggleAttribute('data-call', edge);
  }
  /** 操作の案内を消す */
  private used(): void {
    this.hint.toggleAttribute('data-off', true);
  }

  /* ---------- 描く ---------- */
  private draw(p: Painter, s: Surface): void {
    const { drive, cam, now } = this,
      desk = this.scene === 'desk',
      near = !desk && this.zoom === 'near',
      open = this.shell < SOLID;
    addOutside(p, drive, this.shell, near);
    if (open && now === 'opt') addOptic(p, drive, s.mat, near);
    else if (open) addBall(p, drive, this.ball);
    addRoom(p, drive, s.mat, desk);
    /* 一般用の赤い LED の光は机にもれて見える。ゲーミング用の赤外線は、外から見る図では描かない */
    const leak = this.spec === 'slow' ? 0.35 + 0.65 * Math.max(0, 1 - drive.lift / 14) : 0;
    p.render({
      cam,
      focus: desk ? [0, 0, -30] : [drive.x, 0, drive.z - 4],
      reach: desk ? 270 : near ? 34 : 125,
      mat: s.mat,
      pad: PAD,
      glow: [drive.x + HOLE[0], drive.z + HOLE[1]],
      red: now === 'ball' ? 0 : desk ? leak : near ? 0.35 : 0.7,
      line: !near,
      hit: this.hit,
    });
    this.eyeBox.toggleAttribute('data-small', desk && !isRoomy(this.aspect));
    if (now === 'opt') drawShot(this.eye, this.tracker.now);
    else drawSignals(this.eye, this.ball, this.sans);
    const [h, v] = this.ball.counts;
    setHtml(this.count, now === 'ball' ? `カウント数　<span>横 <b>${h}</b></span>　<span>縦 <b>${v}</b></span>` : '');
    this.label(desk);
  }
  private label(desk: boolean): void {
    const { over, cam, drive, eye, eyeBox } = this,
      w = over.clientWidth,
      h = over.clientHeight,
      g = fitContext(over, w, h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, w, h);
    const c: Canvas = { g, w, h, sans: this.sans };
    if (!desk) {
      if (this.shell <= 0.5) partNames(c, cam, drive, this.kind, this.zoom, this.spec);
      return;
    }
    if (this.shell < 0.9) return;
    if (!this.say.textContent) rangeName(c, cam);
    /* 画像の右上の角へ結ぶ */
    const small = eyeBox.hasAttribute('data-small');
    sensorLine(c, cam, drive, [
      eyeBox.offsetLeft + (small ? eye.offsetWidth : eyeBox.offsetWidth),
      eyeBox.offsetTop + (small ? 0 : 14),
    ]);
  }

  /* ---------- 操作。図のどこをドラッグしても、動かした分だけマウスが動く ---------- */
  private listen(): void {
    const { cv, drive } = this;
    /** 図の中の点に見える、机の上の位置。ディスプレイより奥は使わない */
    const spot = (e: PointerEvent): readonly [number, number] => {
      const r = cv.getBoundingClientRect();
      return this.cam.floor(
        (e.clientX - r.left) / r.width,
        Math.max(0.18, (e.clientY - r.top) / r.height),
        this.scene === 'desk' ? 14 : 6,
      );
    };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drive.lifting || this.grab || (e.pointerType === 'touch' && !this.touches(e))) return;
      const [x, z] = spot(e);
      this.grab = { id: e.pointerId, x: drive.tx - x, z: drive.tz - z };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (this.grab?.id !== e.pointerId) return;
      const [x, z] = spot(e);
      this.aim(x + this.grab.x, z + this.grab.z);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      cv.addEventListener(n, (e) => {
        if (this.grab?.id !== e.pointerId) return;
        this.grab = null;
        this.wake();
      });
    /* 指では、面のまわりで始めたドラッグだけをマウスの操作にし、ほかではページをスクロールできるようにする */
    cv.addEventListener(
      'touchstart',
      (e) => {
        if (this.touches(e.changedTouches[0])) e.preventDefault();
      },
      { passive: false },
    );
    cv.addEventListener('keydown', (e) => {
      const s = this.scene === 'inside' && this.zoom === 'near' ? 1 : 6,
        d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
      if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.aim(drive.tx + d[0], drive.tz + d[1]);
    });
  }
  private aim(x: number, z: number): void {
    const { drive, look } = this;
    if (drive.lifting) return;
    /* 中を見ているときは、見ている範囲から出ないようにする */
    const n = this.scene === 'inside' ? (this.zoom === 'near' ? 14 : 60) : LIM[1] - LIM[0];
    drive.aim(
      this.scene === 'inside' ? clamp(x, look.x - n, look.x + n) : x,
      this.scene === 'inside' ? clamp(z, look.z - n, look.z + n) : z,
    );
    this.used();
    this.wake();
  }
  /** 指を置いた点が、面のまわり（「内部構造」では図の中ほど）にあるか */
  private touches(p: { readonly clientY: number }): boolean {
    const r = this.cv.getBoundingClientRect(),
      v = (p.clientY - r.top) / r.height;
    if (this.scene === 'inside') return v > 0.2 && v < 0.8;
    const top = this.cam.at([0, 0, PAD[1] - PAD[3]])[1],
      bottom = this.cam.at([0, 0, PAD[1] + PAD[3]])[1];
    return v > top - 0.02 && v < bottom + 0.02;
  }
}
