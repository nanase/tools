/** 場面・条件・視点を持ち、描画（engine.ts）へ渡す。場面・見どころ・条件はブラウザに保存する */
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { forget, store } from '@lib/ui/store';
import { storedFinite, storedOneOf } from '@lib/ui/stored';
import { type Cam, Engine, type Filter, orbit } from './engine';
import type { LightDef } from './light';
import { textures } from './load';
import {
  AZ,
  BIAS,
  BULB,
  CASES,
  type CaseId,
  caseOpt,
  EL,
  KERN,
  type MapSetting,
  optOf,
  type PKey,
  RES,
  SUN,
  type Values,
} from './params';
import { SCENES, type Scene } from './scenes';

const KEYS = ['res', 'bias', 'kern', 'el', 'az', 'sun', 'bulb'] as const satisfies readonly PKey[];
const MAP_KEYS = ['res', 'bias', 'kern'] as const;
/** 保存した条件。前に開いたときに既定値から変えたものだけがある */
interface Kept {
  v: Partial<Values>;
  slope?: 'on' | 'off';
  filt?: '0' | '1' | '2';
}
const NONE: Kept = { v: {} };
const PITCH = [0.04, 1.45] as const;
const ZOOM = [0.35, 1.8] as const;
const clamp = (v: number, [a, b]: readonly [number, number]): number => Math.max(a, Math.min(b, v));

export interface Hooks {
  /** 視点が変わった */
  view: () => void;
  /** 条件か場面が変わった */
  cond: () => void;
  /** 場面を読み込んでいるか。読み終えると条件を入れ直すので、その間は条件を変えられない */
  loading: (on: boolean) => void;
}
export class Ctl {
  readonly eng: Engine;
  scene: Scene = SCENES[0];
  /** 選んだ場面。読み込みが済むと scene と同じになる */
  private want = '';
  ready = false;
  private caseId: CaseId = 'jag';
  private slope = true;
  private filter: Filter = 0;
  private yaw = 0;
  private pitch = 0;
  private zoom = 1;
  private v!: Values;
  /** 条件をまとめて入れている間は、1 件ずつの知らせを受けない */
  private quiet = true;
  private seq = 0;
  private readonly kept: Kept;
  private readonly params: ParamGroup<PKey>;
  private readonly slopeC: Choice<'on' | 'off'>;
  private readonly filtC: Choice<'0' | '1' | '2'>;
  private readonly sceneM: PickMenu;
  private readonly caseM: PickMenu<CaseId>;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly h: Hooks,
  ) {
    /* 既定値は場面と見どころで決まるので、部品が既定値と比べる前に読んでおく */
    const v: Partial<Values> = {};
    for (const k of KEYS) v[k] = storedFinite(`p:${k}`);
    this.kept = {
      v,
      slope: storedOneOf('c:p-slope', ['on', 'off'] as const),
      filt: storedOneOf('c:p-filt', ['0', '1', '2'] as const),
    };
    this.params = new ParamGroup<PKey>([RES, BIAS, KERN, EL, AZ, SUN, BULB], (x) => {
      this.v = x;
      this.changed();
    });
    this.slopeC = new Choice($('#p-slope'), () => this.changed());
    this.filtC = new Choice($('#p-filt'), () => this.changed());
    this.sceneM = new PickMenu($('#shd-scene'), (id) => {
      if (id !== this.want) void this.load(id);
    });
    this.caseM = new PickMenu<CaseId>($('#shd-case'), (id) => {
      this.useCase(id);
      this.apply();
    });
    this.eng = new Engine(canvas);
  }

  /** 前に開いたときの場面・見どころ・条件で始める */
  start(): Promise<void> {
    this.caseId =
      storedOneOf(
        'case',
        CASES.map((c) => c.v),
      ) ?? 'jag';
    return this.load(
      storedOneOf(
        'scene',
        SCENES.map((s) => s.id),
      ) ?? SCENES[0].id,
      this.kept,
    );
  }

  /** 利用者が条件を変えた */
  private changed(): void {
    if (this.quiet) return;
    this.sync();
    this.apply();
  }
  /** 条件の部品の値を読み、見どころの表示を合わせる */
  private sync(): void {
    this.v = this.params.values();
    this.slope = this.slopeC.value === 'on';
    this.filter = Number(this.filtC.value) as Filter;
    $('#p-kern').hidden = this.filter !== 1;
    const o = caseOpt(this.caseId, this.scene),
      c = CASES.find((x) => x.v === this.caseId),
      same = MAP_KEYS.every((k) => this.v[k] === o[k]) && this.slope === o.slope && this.filter === o.filter;
    this.caseM.btn.textContent = same ? `見どころ：${c?.name}` : '見どころ';
    setText('#shd-note', same ? (c?.note ?? '') : '');
  }
  private apply(): void {
    if (!this.ready) return;
    this.eng.set(this.light, optOf(this.v, this.slope, this.filter, this.lamp), this.scene.look);
    this.h.cond();
  }
  /** 項目の既定値を v にし、値を保存した値（なければ v）にする */
  private put(k: PKey, v: number, kept: Kept): void {
    this.params.update(k, { v });
    this.params.set(k, kept.v[k] ?? v, { silent: true });
  }
  private useCase(id: CaseId, kept: Kept = NONE): void {
    const o: MapSetting = caseOpt(id, this.scene);
    this.caseId = id;
    if (id === 'jag') forget('case');
    else store('case', id);
    this.quiet = true;
    for (const k of MAP_KEYS) this.put(k, o[k], kept);
    const slope = o.slope ? 'on' : 'off',
      filt = String(o.filter) as '0' | '1' | '2';
    this.slopeC.setDefault(slope);
    this.slopeC.choose(kept.slope ?? slope);
    this.filtC.setDefault(filt);
    this.filtC.choose(kept.filt ?? filt);
    this.quiet = false;
    this.caseM.set(id);
    this.sync();
  }
  private async load(id: string, kept: Kept = NONE): Promise<void> {
    const s = SCENES.find((x) => x.id === id) ?? SCENES[0],
      n = ++this.seq;
    this.want = s.id;
    this.ready = false;
    this.h.loading(true);
    this.sceneM.set(s.id);
    this.sceneM.btn.textContent = `場面：${s.name}`;
    /* 形を組む間は画面が止まるので、先に待ちの表示を出す */
    await new Promise((r) => setTimeout(r, 40));
    if (n !== this.seq) return;
    const m = s.build(),
      im = await textures(m.tex);
    if (n !== this.seq) return;
    this.scene = s;
    if (s === SCENES[0]) forget('scene');
    else store('scene', s.id);
    this.eng.setMesh(m, im, s.sky);
    this.quiet = true;
    const l = s.light,
      sun = l.kind === 'sun';
    this.put('el', sun ? l.el : EL.v, kept);
    this.put('az', sun ? l.az : AZ.v, kept);
    this.put('sun', sun ? s.size : SUN.v, kept);
    this.put('bulb', sun ? BULB.v : s.size, kept);
    for (const k of ['el', 'az', 'sun']) $(`#p-${k}`).hidden = !sun;
    $('#p-bulb').hidden = sun;
    this.home();
    this.useCase(this.caseId, kept);
    this.ready = true;
    this.h.loading(false);
    this.apply();
  }

  private get lamp(): boolean {
    return this.scene.light.kind === 'spot';
  }
  private get light(): LightDef {
    const l = this.scene.light;
    return l.kind === 'sun' ? { ...l, el: this.v.el, az: this.v.az } : l;
  }

  /* ---------- 視点 ---------- */
  cam(): Cam {
    const c = this.scene.cam,
      asp = this.eng.size[0] / this.eng.size[1];
    /* 縦長の画面では、横に写る幅を残すために離れる */
    return orbit(c.at, this.yaw, this.pitch, c.dist * this.zoom * clamp(1.55 / asp, [1, 1.45]), c.fov);
  }
  turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, PITCH);
    this.h.view();
  }
  scale(k: number): void {
    this.zoom = clamp(this.zoom * k, ZOOM);
    this.h.view();
  }
  home(): void {
    this.yaw = this.scene.cam.yaw;
    this.pitch = this.scene.cam.pitch;
    this.zoom = 1;
    this.h.view();
  }
}
