/** 映像の組み立て。地面と空・雲・機体の描画をまとめて用意し、1 コマを描く */
import { getGL2 } from '@lib/gfx/gl';
import { ACTOR_SRC, Actors } from './actors';
import { CLOUD_SRC, Clouds } from './clouds';
import type { Pics } from './land';
import { programs } from './prog';
import type { Flight, State } from './track';
import { type Frame, LAND_SRC, type View, World } from './world';

/** 1 コマの中身 */
export interface Shot {
  view: View;
  f: Flight;
  s: State;
  /** 傘の揺れと波の時計 [s] */
  flap: number;
  /** 噴射の煙や炎を出すか */
  launched: boolean;
}

export class Stage {
  private constructor(
    private readonly world: World,
    private readonly clouds: Clouds,
    private readonly actors: Actors,
  ) {}

  static async make(canvas: HTMLCanvasElement, pics: Pics): Promise<Stage> {
    const gl = getGL2(canvas, { antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance' });
    if (!gl.getExtension('EXT_color_buffer_float')) gl.getExtension('EXT_color_buffer_half_float');
    const progs = await programs(gl, { ...LAND_SRC, ...CLOUD_SRC, ...ACTOR_SRC }),
      world = new World(gl, progs, pics);
    return new Stage(world, new Clouds(world, progs), new Actors(world, progs));
  }

  /** 飛行が変わったときに呼ぶ */
  load(f: Flight): void {
    this.actors.load(f);
  }

  /** 描く画素の数を合わせる */
  resize(w: number, h: number): void {
    const { world } = this;
    if (world.w !== w || world.h !== h) world.resize(w, h);
  }

  draw({ view, f, s, flap, launched }: Shot): Frame {
    const { world, actors, clouds } = this;
    world.drift = Clouds.drift(f.set.wind, s.t);
    world.wt = flap;
    world.spot = f.spot;
    const frame = world.draw(view);
    actors.flap = flap;
    actors.draw(view, frame, s, launched, clouds);
    return frame;
  }
}
