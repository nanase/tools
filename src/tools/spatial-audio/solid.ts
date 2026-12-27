/**
 * 立体で描く「聞き手と音源」の図。地面・木・家具・音源の姿は WebGL2 で描き、
 * 名前・選択のマーク・音の経路・向きの輪は上に重ねた 2D のキャンバスに描く
 */
import { soundOf } from '@lib/audio/sounds';
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { onContextLoss } from '@lib/gfx/context-loss';
import { ContextLostError } from '@lib/gfx/gl-program';
import { cssVars } from '@lib/ui/theme';
import { Camera } from './camera';
import type { Hit } from './fig';
import {
  type Around,
  addListener,
  addRock,
  addSource,
  LISTENER_H,
  type Part,
  partsOf,
  ROCK_H,
  tallOf,
} from './figures';
import { At, FLOATS, Mesh, type RGB, rgb } from './mesh';
import { type Listener, type Obstacle, type Place, type Placed, type PlaceId, paths, TAU } from './model';
import { type Figure, type Frame, type Layer, PLANT_FLOATS, SceneGL } from './scene-gl';
import { hasGround, hasSea, plantSizes, shoresOf, streamsOf, wetAt } from './scenery';
import { addAlley, addBush, addObstacle, addRoom, addTree, PLANTS, wallH } from './setting';

const FONT = 'system-ui,"Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif';
const KIND: Record<PlaceId, number> = { none: 0, field: 1, paddy: 2, forest: 3, alley: 4, room: 5, hall: 6 };
/** 音源と聞き手の立体の 1 単位 [px] */
const FIG = 43,
  FIG_SP = 34;
const unit3 = (x: number, y: number, z: number): RGB => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

interface Light {
  sunDir: RGB;
  sunCol: RGB;
  ambSky: RGB;
  ambGround: RGB;
  waterSky: RGB;
  gridInk: number;
}
const DAY: Light = {
  sunDir: unit3(-0.5, -0.36, 0.86),
  sunCol: [0.86, 0.79, 0.66],
  ambSky: [0.4, 0.44, 0.49],
  ambGround: [0.25, 0.23, 0.2],
  waterSky: [0.23, 0.33, 0.37],
  gridInk: 2.13,
};
const DUSK: Light = {
  sunDir: unit3(-0.5, -0.36, 0.86),
  sunCol: [0.25, 0.29, 0.39],
  ambSky: [0.125, 0.15, 0.205],
  ambGround: [0.09, 0.095, 0.115],
  waterSky: [0.12, 0.17, 0.25],
  gridInk: 2.1,
};
/** 水に浮かぶか水そのものなので、石に乗せない音源（カエルは葉の上にいる） */
const AFLOAT = new Set(['brook', 'waves', 'rain', 'frogs']);
/** 日なたの光を、曇り（路地）と屋内の光に替える */
const soften = (l: Light, sun: number, amb: number, dir = l.sunDir): Light => ({
  ...l,
  sunDir: dir,
  sunCol: [l.sunCol[0] * sun, l.sunCol[1] * sun, l.sunCol[2] * sun],
  ambSky: [l.ambSky[0] * amb, l.ambSky[1] * amb, l.ambSky[2] * amb],
  ambGround: [l.ambGround[0] * amb, l.ambGround[1] * amb, l.ambGround[2] * amb],
});

/** 音源と聞き手の姿の、横幅の半分 [px] */
const CORE = 9;

/** 図に書く名前。half は字の幅の半分 [px] */
interface Name {
  t: string;
  x: number;
  y: number;
  half: number;
  font: string;
}

export class SolidView {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly gc: HTMLCanvasElement;
  private readonly gl: SceneGL;
  private readonly cam = new Camera();
  /** シェーダの準備が済み、描けるか */
  ready = false;
  private failed = false;
  private dark = false;
  private css = (_: string): string => '';
  private w = 0;
  private h = 0;
  /** 音源・聞き手の立体の 1 単位の長さ [m] */
  private S = 1;
  private around: Around = { water: false, sea: false };
  private room = false;
  /** 層ごとの、前に作ったときの条件 */
  private readonly keys: Partial<Record<Layer, string>> = {};
  private grown: { full: number; k: number }[] = [];
  /** 描いた図の値と、影の高さ・地面の模様の条件。動きだけを進めるときに使う */
  private last: { f: Frame; tall: number; base: string } | null = null;
  /** 図にある動く部品と、付いている音源の足元の位置 */
  private movers: { part: Part; fig: Figure; x: number; y: number; z: number }[] = [];
  /** 名前の幅 [px] */
  private readonly widths = new Map<string, number>();
  /** 動きの時間 [s]。鳴らしている間だけ進める */
  time = 0;

  /**
   * WebGL2 を使えなければ例外を投げる。
   * @param onReady 描く用意ができたとき
   * @param onFail 用意に失敗したときと、途中で文脈を失ったとき（lost）。1 度だけ呼ぶ
   */
  constructor(
    readonly cv: HTMLCanvasElement,
    onReady: () => void,
    onFail: (lost: boolean) => void,
  ) {
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('canvas');
    this.ctx = ctx;
    this.gc = document.createElement('canvas');
    this.gc.className = 'sa-gl';
    this.gc.setAttribute('aria-hidden', 'true');
    this.gl = new SceneGL(this.gc);
    cv.before(this.gc);
    const fail = (lost: boolean): void => {
      if (this.failed) return;
      this.failed = true;
      this.show(false);
      this.gc.remove();
      this.gl.release();
      onFail(lost);
    };
    onContextLoss(this.gc, { lost: () => fail(true) });
    this.gl
      .prepare()
      .then(() => {
        this.ready = true;
        onReady();
      })
      .catch((e) => {
        console.warn(e);
        fail(e instanceof ContextLostError);
      });
  }

  /** 図を出す・隠す。描けるようになるまでは、上のキャンバスの背景色だけを見せる */
  show(on: boolean): void {
    this.gc.hidden = !on || !this.ready;
    this.cv.classList.toggle('sa-over', on && this.ready);
  }

  recolor(): void {
    this.css = cssVars(this.cv);
    this.dark = rgb(this.css('--screen').trim() || '#ffffff')[1] < 0.4;
  }

  /* ---------- 座標 ---------- */
  private layout(place: Place, tall: number): void {
    const dpr = pixelRatio(Infinity),
      w = this.cv.clientWidth || 600,
      /* 路地は、正面の見える奥の建物を広く入れる */
      up = place.walls === 'sides' && w >= 620 ? place.w * 0.3 : 0;
    this.room = place.walls === 'box';
    const m = this.room ? Math.min(place.w, place.d) * 0.03 : 0,
      [a, b, c, d] = place.view,
      fit = {
        view: [a - m, b + m, c - m + up * 0.55, d + m + up] as const,
        tall: this.room ? tall + place.d * 0.03 : 0,
      };
    /* 狭い画面では、図の高さを場所の縦横比に合わせる（上下に余白を作らない） */
    if (w < 620) {
      const hh = `${Math.round(Math.max(240, Camera.height(w, fit)))}px`;
      if (this.cv.style.height !== hh) this.cv.style.height = hh;
    } else if (this.cv.style.height) this.cv.style.height = '';
    const h = this.cv.clientHeight || 400;
    resizeCanvas(this.cv, w, h, dpr);
    resizeCanvas(this.gc, w, h, pixelRatio(2));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
    this.cam.set(w, h, fit);
    this.S = (w < 620 ? FIG_SP : FIG) / this.cam.k;
    this.around = { water: hasGround(place), sea: hasSea(place) };
  }
  toWorld(px: number, py: number): [number, number] {
    return this.cam.ground(px, py);
  }
  /** 格子の間隔 [m]: 図の上で 28 px 以上になる 1・2・5 の並びの最小 */
  gridStep(): number {
    for (const s of [1, 2, 5, 10, 20, 50, 100]) if (s * this.cam.k >= 28) return s;
    return 200;
  }
  /** 向きの輪の半径 [px] */
  private get ring(): number {
    return 58 * (this.w < 620 ? 0.86 : 1);
  }

  /**
   * 押した位置の物。重なる物は、描いた姿に一番近い物を選ぶ。
   * 音源は小さいので、姿の外 CORE〜18 px もつかめるが、そこに障害物の姿があれば障害物を選ぶ
   */
  hit(px: number, py: number, srcs: readonly Placed[], lis: Listener, obs: readonly Obstacle[] = []): Hit {
    const { cam, S } = this;
    let best: Hit = null,
      gap = Infinity;
    /** 姿までの距離 d [px] の候補 */
    const offer = (h: Hit, d: number): void => {
      if (d < gap) {
        gap = d;
        best = h;
      }
    };
    /** 足元から頭までの、縦に長い姿。半径 r の内側ならつかめる */
    const body = (h: Hit, x: number, y: number, tall: number, r: number): void => {
      const [ax, ay] = cam.at(x, y, 0),
        [, ty] = cam.at(x, y, tall * S),
        d = Math.hypot(px - ax, py - Math.max(Math.min(ay, ty), Math.min(Math.max(ay, ty), py)));
      /* 姿の中どうしでは、中心に近いほうを選ぶ */
      if (d < r) offer(h, Math.max(0, d - CORE) + d * 1e-4);
    };
    srcs.forEach((s, i) => {
      body({ kind: 'src', i }, s.x, s.y, tallOf(s.sound, this.around) * 0.8, 18);
    });
    body({ kind: 'move' }, lis.x, lis.y, 1, 17);
    const [kx, ky] = this.knob(lis),
      k = Math.hypot(px - kx, py - ky);
    if (k < 12) offer({ kind: 'turn' }, Math.max(0, k - CORE) + k * 1e-4);
    obs.forEach((o, i) => {
      /* 前の面と上の面。姿の中どうしでは、手前の障害物を選ぶ */
      const [x0, y0] = cam.at(o.x - o.w / 2, o.y - o.d / 2, 0),
        [x1] = cam.at(o.x + o.w / 2, o.y - o.d / 2, 0),
        [, y1] = cam.at(o.x, o.y + o.d / 2, o.h),
        d = Math.max(x0 - px, px - x1, y1 - py, py - y0, 0);
      if (d <= 5) offer({ kind: 'obs', i }, d + 0.01 - y0 * 1e-6);
    });
    if (best) return best;
    /* 向きの輪の中に障害物が入ることがあるので、輪は最後に見る */
    const [wx, wy] = this.toWorld(px, py);
    return Math.hypot(wx - lis.x, wy - lis.y) * cam.k < this.ring + 14 ? { kind: 'turn' } : null;
  }
  /** 向きの輪の取っ手の場所 [px] */
  private knob(lis: Listener): [number, number] {
    const R = this.ring / this.cam.k;
    return this.cam.at(lis.x + R * Math.sin(lis.yaw), lis.y + R * Math.cos(lis.yaw));
  }

  angleAt(px: number, py: number, lis: Listener): number {
    const [wx, wy] = this.toWorld(px, py);
    return Math.atan2(wx - lis.x, wy - lis.y);
  }

  /* ---------- 動かない物 ---------- */
  /** 条件が変わった層だけを作り直す */
  private build(layer: Layer, key: string, make: (m: Mesh) => void): void {
    if (this.keys[layer] === key) return;
    this.keys[layer] = key;
    const m = new Mesh();
    make(m);
    this.gl.load(layer, new Float32Array(m.data));
  }
  /** 木の層。大きさはシェーダで変えるので、重なる物がないときの大きさで 1 度だけ作る */
  private plant(place: Place): void {
    const key = JSON.stringify([place.trees ? [this.w, this.h, place.w, place.d] : 0]);
    if (this.keys.plants === key) return;
    this.keys.plants = key;
    const parts = (place.trees ? PLANTS : []).map((p, i) => {
      const m = new Mesh(),
        x = (p.x * place.w) / 2,
        y = (p.y * place.d) / 2,
        r = this.grown[i].full;
      if (p.bush) addBush(m, x, y, r, p.look);
      else addTree(m, x, y, r, p.look, 0.96);
      return { x, y, data: m.data };
    });
    const out = new Float32Array((parts.reduce((a, p) => a + p.data.length, 0) / FLOATS) * PLANT_FLOATS);
    let at = 0;
    parts.forEach(({ x, y, data }, i) => {
      for (let k = 0; k < data.length; k += FLOATS) {
        for (let j = 0; j < FLOATS; j++) out[at++] = data[k + j];
        out[at++] = x;
        out[at++] = y;
        out[at++] = i;
      }
    });
    this.gl.load('plants', out);
  }

  /* ---------- 描画 ---------- */
  draw(
    place: Place,
    srcs: readonly Placed[],
    lis: Listener,
    sel: number,
    playing: readonly boolean[],
    obs: readonly Obstacle[] = [],
    selObs = -1,
  ): void {
    if (!this.css('--ink')) this.recolor();
    const ceil = place.planes.find((p) => p.ax === 2 && p.v > 0)?.v ?? 2.6,
      wall = wallH(ceil - place.floor, place.d);
    this.layout(place, wall);
    if (!this.ready) {
      this.ctx.clearRect(0, 0, this.w, this.h);
      return;
    }
    const { cam, S } = this,
      base = this.dark ? DUSK : DAY,
      L =
        place.walls === 'sides'
          ? soften(base, 0.5, 1.3)
          : this.room
            ? soften(base, 0.45, 1.38, unit3(-0.24, -0.26, 1))
            : base,
      unit = 12 / cam.k,
      streams = streamsOf(place, srcs),
      shores = shoresOf(place, srcs, unit),
      lit = this.dark ? 1 : 0.25;

    this.build('place', JSON.stringify([place.id, place.w, place.d, ceil, this.w, this.h, lit]), (m) => {
      if (place.walls === 'box') addRoom(m, place, ceil - place.floor, lit);
      if (place.walls === 'sides') addAlley(m, place, lit, Math.max(...cam.area().slice(2).map(Math.abs)));
    });
    this.build('things', JSON.stringify([place.w, place.d, obs]), (m) => {
      obs.forEach((o, i) => {
        addObstacle(m, o, place, i);
      });
    });
    this.grown = place.trees ? plantSizes(PLANTS, place, cam, { srcs, lis, obs, head: 0.4 * S }) : [];
    this.plant(place);
    /* 音源と聞き手。水の上では石に乗せる */
    const figures: Figure[] = [],
      put = (key: string, x: number, y: number, z: number, scale = S, turn = 0): Figure => {
        const fig = { key, x, y, z, scale, turn, lean: 0, stretch: 1 };
        figures.push(fig);
        return fig;
      },
      /** 石を置き、その上の高さを返す */
      rock = (x: number, y: number): number => {
        const k = wetAt(streams, shores, x, y, unit);
        if (k > 0.02) put('rock', x, y, 0, S * k);
        return ROCK_H * k * S;
      },
      { water, sea } = this.around;
    this.shape('rock', addRock);
    this.movers = [];
    for (const { sound, x, y } of srcs) {
      const key = `${sound}${water ? ' water' : ''}${sea ? ' sea' : ''}`,
        z = AFLOAT.has(sound) ? 0 : rock(x, y);
      this.shape(key, (m, at) => addSource(m, at, sound, this.around));
      put(key, x, y, z);
      for (const part of partsOf(sound, this.around)) {
        this.shape(`${part.key}~`, part.make);
        this.movers.push({ part, fig: put(`${part.key}~`, x, y, z), x, y, z });
      }
    }
    const ears = [this.css('--ch2').trim(), this.css('--ch1').trim()],
      head = `head${ears.join('')}`;
    this.shape(head, (m, at) => addListener(m, at, rgb(ears[0]), rgb(ears[1])));
    put(head, lis.x, lis.y, rock(lis.x, lis.y), S, -lis.yaw);
    this.move();

    const lamps = srcs
      .filter((s) => s.sound === 'fire')
      .map((s) => {
        const k = this.dark ? 1 : 0.25;
        return {
          at: [s.x, s.y, 0.6 * S, unit * 13] as const,
          col: [1.5 * k, 0.72 * k, 0.28 * k] as RGB,
        };
      });
    const f: Frame = {
        view: cam.mat,
        area: cam.area(),
        bias: S * 0.02,
        unit,
        ...L,
        /* 石畳や床板の継ぎ目に紛れる所では、格子を濃くする */
        gridInk: L.gridInk + (this.room || place.walls === 'sides' ? 0.12 : 0),
        lamps,
        gridStep: this.gridStep(),
        time: this.time,
        kind: KIND[place.id],
        size: [place.w, place.d],
        outside: rgb(this.css('--screen').trim() || '#ffffff'),
        streams,
        shores,
        grow: this.grown.map((g) => g.k),
        rains:
          water || place.walls === 'sides'
            ? srcs.filter((s) => s.sound === 'rain').map((s) => [s.x, s.y, unit * 16] as const)
            : [],
        fan: [lis.x, lis.y, lis.yaw, Math.max(112 / cam.k, 1.6)],
        figures,
      },
      /* 影を落とす物のうち、一番高い物の高さ */
      tall = Math.max(
        place.walls === 'sides' ? 7 : this.room ? Math.max(wall, 2.7) : 0,
        110 / cam.k,
        ...obs.map((o) => o.h),
      );
    this.last = { f, tall, base: [place.id, place.w, place.d, this.w, this.h, this.dark].join() };
    this.gl.draw(f, tall, this.last.base, true);
    this.overlay(place, srcs, lis, sel, playing, obs, selObs);
  }

  /** 動きだけを進めて描く。配置は前に描いたときのまま */
  tick(): void {
    if (!this.last) return;
    this.move();
    this.last.f.time = this.time;
    this.gl.draw(this.last.f, this.last.tall, this.last.base, false);
  }
  /** 動く部品を今の時間の置き方にする */
  private move(): void {
    const { S, time } = this;
    for (const { part, fig, x, y, z } of this.movers) {
      const p = part.pose(time);
      fig.x = x + (p.x ?? 0) * S;
      fig.y = y + (p.y ?? 0) * S;
      fig.z = z + (p.z ?? 0) * S;
      fig.scale = (p.scale ?? 1) * S;
      fig.turn = p.turn ?? 0;
      fig.lean = p.lean ?? 0;
      fig.stretch = p.stretch ?? 1;
    }
  }
  /** まだなければ形を作る */
  private shape(key: string, make: (m: Mesh, at: At) => void): void {
    if (this.gl.has(key)) return;
    const m = new Mesh();
    make(m, new At());
    this.gl.load(key, new Float32Array(m.data));
  }

  private overlay(
    place: Place,
    srcs: readonly Placed[],
    lis: Listener,
    sel: number,
    playing: readonly boolean[],
    obs: readonly Obstacle[],
    selObs: number,
  ): void {
    const { ctx, cam, S } = this,
      bright = !this.dark,
      ink = bright ? '#1b2024' : '#f1f2ec',
      halo = bright ? 'rgb(247 247 240 / .86)' : 'rgb(12 15 19 / .82)';
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    /** 縁取りの付いた線 */
    const line = (width: number, dash: number[] = [], over = 2.4): void => {
      ctx.setLineDash(over ? dash : []);
      ctx.strokeStyle = over ? halo : bright ? 'rgb(247 247 240 / .2)' : 'rgb(12 15 19 / .3)';
      ctx.lineWidth = width + (over || 2.4);
      ctx.stroke();
      ctx.setLineDash(dash);
      ctx.fillStyle = ink;
      ctx.strokeStyle = ink;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.setLineDash([]);
    };
    const circle = (x: number, y: number, r: number): void => {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * TAU,
          p = cam.at(x + r * Math.cos(a), y + r * Math.sin(a));
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
    };
    /* 音の道すじ。名前に重なる所は消す */
    const names = this.names(srcs, lis, obs),
      s = srcs[sel];
    if (s) {
      this.drawPaths(place, s, lis, obs, line);
      for (const n of names) ctx.clearRect(n.x - n.half, n.y - 9, 2 * n.half, 18);
    }
    /* 選んだ障害物の輪郭 */
    const o = obs[selObs];
    if (o) {
      const x0 = o.x - o.w / 2,
        x1 = o.x + o.w / 2,
        y0 = o.y - o.d / 2,
        y1 = o.y + o.d / 2,
        z = o.h,
        top = [cam.at(x0, y0, z), cam.at(x0, y1, z), cam.at(x1, y1, z), cam.at(x1, y0, z)],
        low = [cam.at(x1, y0, 0), cam.at(x0, y0, 0)];
      ctx.beginPath();
      [...top, ...low].forEach((p, i) => {
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      });
      ctx.closePath();
      line(1.8);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 0.52 * S * cam.k;
      for (const [x, y, h] of [
        ...srcs.map((q) => [q.x, q.y, tallOf(q.sound, this.around)] as const),
        [lis.x, lis.y, LISTENER_H] as const,
      ]) {
        if (y > y0) continue;
        ctx.beginPath();
        ctx.moveTo(...cam.at(x, y, 0.2 * S));
        ctx.lineTo(...cam.at(x, y, Math.max(0.2, h - 0.24) * S));
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    /* 選んだ音源のマーク */
    if (s) {
      circle(s.x, s.y, 0.62 * S);
      line(2);
    }
    /* 鳴っている音源のマーク */
    srcs.forEach((p, i) => {
      if (!playing[i]) return;
      const [x, y] = cam.at(p.x, p.y, tallOf(p.sound, this.around) * S * 0.5);
      ctx.beginPath();
      for (const r of [26, 32]) {
        ctx.moveTo(x + r * Math.cos(-0.5), y + r * Math.sin(-0.5));
        ctx.arc(x, y, r, -0.5, 0.5);
      }
      line(1.6, [], 2);
    });
    /* 向きの輪と取っ手 */
    const R = this.ring / cam.k;
    circle(lis.x, lis.y, R);
    line(1.4, [3, 5], 2);
    const kn = this.knob(lis);
    ctx.beginPath();
    ctx.arc(kn[0], kn[1], 5, 0, TAU);
    ctx.fillStyle = ink;
    ctx.strokeStyle = halo;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fill();
    /* 名前 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.6;
    for (const { t, x, y, font } of names) {
      ctx.font = font;
      ctx.strokeStyle = halo;
      ctx.strokeText(t, x, y);
      ctx.fillStyle = ink;
      ctx.fillText(t, x, y);
    }
  }

  /** 名前を書く場所。障害物の名前は、音源・聞き手とその名前を避ける */
  private names(srcs: readonly Placed[], lis: Listener, obs: readonly Obstacle[]): Name[] {
    const { ctx, cam, S } = this,
      out: Name[] = [],
      used: [number, number, number, number][] = [];
    const add = (t: string, spots: readonly (readonly [number, number])[], weight: string): void => {
      const font = `${weight} ${FONT}`;
      let width = this.widths.get(font + t);
      if (width === undefined) {
        ctx.font = font;
        width = ctx.measureText(t).width;
        this.widths.set(font + t, width);
      }
      const half = width / 2 + 4,
        all = spots.map(([x, y]): [number, number] => [
          Math.max(half, Math.min(this.w - half, x)),
          Math.max(9, Math.min(this.h - 9, y)),
        ]),
        clear = all.find(([x, y]) =>
          used.every(([a, b, hw, hh]) => Math.abs(x - a) > hw + half || Math.abs(y - b) > hh + 8),
        ),
        [x, y] = clear ?? all[0];
      used.push([x, y, half, 8]);
      out.push({ t, x, y, half, font });
    };
    for (const p of srcs) {
      const [x, y] = cam.at(p.x, p.y, tallOf(p.sound, this.around) * S);
      /* 近い音源の名前に重なるときは、1 段か 2 段上へ出す */
      add(
        soundOf(p.sound).short,
        [11, 28, 45].map((up) => [x, y - up] as const),
        '600 13px',
      );
    }
    for (const [x0, y0, tall] of [
      ...srcs.map((q) => [q.x, q.y, tallOf(q.sound, this.around)] as const),
      [lis.x, lis.y, LISTENER_H] as const,
    ]) {
      const [x, a] = cam.at(x0, y0),
        [, b] = cam.at(x0, y0, tall * S);
      used.push([x, (a + b) / 2, 15, Math.max(15, (a - b) / 2)]);
    }
    /* 大きな障害物は前の面の下から上へ、小さな障害物は姿を隠さないように下・左右・上の順に、空いている所へ出す */
    const boxes = obs.map((b) => {
      const front = b.y - b.d / 2,
        [x, bottom] = cam.at(b.x, front),
        [, top] = cam.at(b.x, b.y + b.d / 2, b.h),
        half = (b.w / 2) * cam.k,
        small = bottom - top < 30;
      if (small) used.push([x, (top + bottom) / 2, half, (bottom - top) / 2]);
      return { b, front, x, top, bottom, half, small };
    });
    for (const { b, front, x, top, bottom, half, small } of boxes) {
      const mid = (top + bottom) / 2,
        inside = [0.2, 0.55, 0.85].map((k) => cam.at(b.x, front, b.h * k)),
        around = [
          [x, bottom + 11],
          [x + half + 32, mid],
          [x - half - 32, mid],
          [x, top - 11],
        ] as const;
      add(b.name, small ? around : [...inside, ...around], '500 12px');
    }
    return out;
  }

  private drawPaths(
    place: Place,
    s: Placed,
    lis: Listener,
    obs: readonly Obstacle[],
    line: (w: number, d: number[], o: number) => void,
  ): void {
    const { ctx, cam } = this,
      /* 床の高さに描き、壁の足元で折る */
      z = 0.06 * this.S,
      to = (x: number, y: number, first = false): void => {
        const p = cam.at(x, y, z);
        if (first) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      };
    for (const q of paths([s.x, s.y, 0], [lis.x, lis.y, 0], place, obs)) {
      const direct = q.key === 'd';
      if (direct ? !q.occ.fc : !q.hit) continue;
      ctx.beginPath();
      to(s.x, s.y, true);
      if (q.hit) to(q.hit[0], q.hit[1]);
      to(lis.x, lis.y);
      line(1.3, q.occ.fc ? [1.5, 4.5] : [6, 5], 0);
      /* 跳ね返る点 */
      if (q.hit) {
        const p = cam.at(q.hit[0], q.hit[1], z);
        ctx.beginPath();
        ctx.arc(p[0], p[1], 2.6, 0, TAU);
        ctx.fill();
      }
    }
  }
}
