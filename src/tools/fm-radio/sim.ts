/** 今の条件と、そこから求めた受信の様子。画面の部品はここを読んで描く */
import { Phases } from './phase';
import { bandCell, CELLS, type Cell, rangeBand } from './range-band';
import { type Reading, Reception } from './reception';
import type { SavedSetup } from './saved';
import { SCENES, type Setup, setupOf } from './scenes';
import { TERRAINS, Terrain } from './terrain';

/** 場面を選んでいない（条件を動かした） */
export const FREE = -1;
/** 飛行機が動いている間に、1 フレームで求め直すバーのマスの数。10 フレームで 1 巡する */
const BAND_STEP = CELLS / 10;

export class Sim {
  /** 地形の番号 */
  terrainNo = 0;
  /** 選んでいる場面の番号。条件を動かしたら FREE */
  scene = 0;
  /** 最後に選んだ場面。‹ › の起点 */
  lastScene = 0;
  readonly phases = new Phases();
  terrain!: Terrain;
  s!: Setup;
  reception!: Reception;
  now!: Reading;
  band: Cell[] = [];
  /** 次に求め直すバーのマス */
  private bandAt = 0;

  /** fine は、場面のままアンテナだけを前後に動かした位置 [m] */
  constructor(scene: number, saved: SavedSetup | null, fine = 0) {
    if (saved) {
      this.put(saved.terrain, saved.setup);
      this.lastScene = saved.from;
      this.scene = FREE;
    } else {
      this.load(scene);
      this.s.fine = fine;
    }
    this.read(0);
  }

  private put(terrain: number, s: Setup): void {
    if (terrain !== this.terrainNo || !this.terrain) this.terrain = new Terrain(TERRAINS[terrain]);
    this.terrainNo = terrain;
    this.s = s;
    this.reception = new Reception(this.terrain, s);
  }

  /** 場面を選ぶ */
  load(i: number): void {
    const scene = SCENES[i];
    this.put(scene.terrain, setupOf(scene, TERRAINS[scene.terrain]));
    this.phases.resetPlane();
    this.scene = this.lastScene = i;
  }

  /** 地形だけを替える。送信・受信の条件と B 局の有無は残し、塔と人を新しい地形の無理のない所へ置く */
  setTerrain(i: number): void {
    const s = this.s,
      [tx, rx, tx2] = TERRAINS[i].start;
    this.put(i, s);
    s.tx.x = tx;
    s.rx.x = rx;
    s.tx2.x = tx2;
    s.fine = 0;
    s.plane.x = this.terrain.clampX(rx - this.terrain.km * 0.04);
  }

  /** 飛行機を出す・消す。人の少し手前から飛ばす */
  setPlane(on: boolean): void {
    const { s, terrain } = this;
    s.plane.on = on;
    this.phases.resetPlane();
    if (on) s.plane.x = Math.max(0, s.rx.x - terrain.km * 0.04);
  }

  /** 人のいる地点の受信の様子を求め直す。dt は phase.ts の begin へ渡す秒数 */
  read(dt: number): void {
    this.phases.begin(dt);
    this.now = this.reception.read(this.s.rx.x, this.phases);
  }

  /** 聞こえる範囲のバーを作り直す */
  rebuildBand(): void {
    this.band = rangeBand(this.reception);
  }

  /** バーの一部だけを求め直す。飛行機が動いている間、フレームごとに呼ぶ */
  stepBand(): void {
    for (let n = 0; n < BAND_STEP; n++) {
      this.band[this.bandAt] = bandCell(this.reception, this.bandAt);
      this.bandAt = (this.bandAt + 1) % CELLS;
    }
  }
}
