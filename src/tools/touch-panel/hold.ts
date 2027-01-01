import { type Contact, type Kind, PITCH } from './model';

/** 触れているもの 1 つ。to は、向かっている先の距離 */
export interface Finger extends Contact {
  id: number;
  to: number;
}
/** 触れられる数の上限 */
const MAX = 5;
/** この距離より近くを押すと、置いてある指をつかむ [mm] */
const GRAB = 6;

/**
 * 画面・断面・方式の比較に共通の指。離した指は最後の位置に残る。
 * 触れるものとパネルとの距離は、すべての指で共通にする
 */
export class Hold {
  list: Finger[] = [];
  kind: Kind = 'finger';
  /** パネルとの距離 [mm] */
  gap = 0;
  /** ガラスの大きさ [mm] */
  w = PITCH;
  h = PITCH;
  /** 利用者が動かしたか。動かすまでは図に案内を表示する */
  touched = false;
  /** 最後に動かした指の id。断面はこの指の中心を通る */
  private cur = 0;
  /** 押しているポインタと、つかんだ指。dx・dy は、指の中心と押した位置の差 */
  private readonly held = new Map<number, { f: Finger; dx: number; dy: number }>();
  /** @param changed 位置や数が変わったので、描き直してほしいときに呼ぶ */
  constructor(private readonly changed: () => void) {}

  /** 最後に動かした指 */
  get main(): Finger {
    return this.list.find((f) => f.id === this.cur) ?? this.list[0];
  }
  private get goal(): number {
    return this.kind === 'water' ? 0 : this.gap;
  }
  clip(x: number, y: number): [number, number] {
    return [Math.max(0.5, Math.min(this.w - 0.5, x)), Math.max(0.5, Math.min(this.h - 0.5, y))];
  }
  /** ガラスの大きさを変え、指を同じ割合の位置に移す */
  resize(w: number, h: number): void {
    for (const f of this.list) [f.x, f.y] = [(f.x / this.w) * w, (f.y / this.h) * h];
    this.w = w;
    this.h = h;
    for (const f of this.list) [f.x, f.y] = this.clip(f.x, f.y);
  }
  /** 指 f を、最後に動かした指にする */
  pick(f: Finger): void {
    this.touched = true;
    this.cur = f.id;
  }
  put(x: number, y: number): Finger {
    let id = 0;
    while (this.list.some((f) => f.id === id)) id++;
    const [X, Y] = this.clip(x, y),
      f: Finger = { id, x: X, y: Y, z: this.goal + (this.kind === 'water' ? 0 : 3), to: this.goal, kind: this.kind };
    this.list.push(f);
    this.changed();
    return f;
  }
  /** 2 点タッチのオン・オフ。オンにすると離れた位置にもう 1 本を置き、オフにすると最後に動かした指だけを残す */
  pair(on: boolean): void {
    const m = this.main,
      away = (v: number, size: number, d: number): number => (v > size / 2 ? v - size * d : v + size * d);
    if (!on) this.list = [m];
    else if (this.list.length < 2) this.put(away(m.x, this.w, 0.32), away(m.y, this.h, 0.24));
    this.changed();
  }
  setKind(k: Kind): void {
    this.kind = k;
    for (const f of this.list) {
      f.kind = k;
      if (k === 'water') f.z = 0;
    }
    this.setGap(this.gap);
  }
  setGap(v: number): void {
    this.gap = v;
    for (const f of this.list) f.to = this.goal;
    this.changed();
  }
  /** ガラスの上を押す。近くの指をつかみ、なければ空いている指を移す。空いている指もなければ増やす */
  down(pointer: number, x: number, y: number): void {
    const used = new Set([...this.held.values()].map((h) => h.f)),
      free = this.list.filter((f) => !used.has(f)),
      dist = (f: Finger): number => Math.hypot(f.x - x, f.y - y),
      near = free.filter((f) => dist(f) < GRAB).sort((a, b) => dist(a) - dist(b))[0];
    const f =
      near ?? free.find((q) => q.id === this.cur) ?? free[0] ?? (this.list.length < MAX ? this.put(x, y) : undefined);
    if (!f) return;
    this.pick(f);
    this.held.set(pointer, { f, dx: near ? f.x - x : 0, dy: near ? f.y - y : 0 });
    this.move(pointer, x, y);
  }
  move(pointer: number, x: number, y: number): void {
    const h = this.held.get(pointer);
    if (!h) return;
    [h.f.x, h.f.y] = this.clip(x + h.dx, y + h.dy);
    this.changed();
  }
  up(pointer: number): void {
    this.held.delete(pointer);
  }
  /** 最後に動かした指を、矢印キーなどで少し動かす */
  nudge(dx: number, dy: number): void {
    this.touched = true;
    const m = this.main;
    [m.x, m.y] = this.clip(m.x + dx, m.y + dy);
    this.changed();
  }
  /** 指の上げ下げを dt [s] だけ進める。動いている間は true。now なら途中を省く */
  step(dt: number, now: boolean): boolean {
    let on = false;
    for (const f of this.list) {
      f.z += (f.to - f.z) * (now ? 1 : 1 - Math.exp(-dt * 20));
      if (Math.abs(f.to - f.z) < 0.01) f.z = f.to;
      else on = true;
    }
    return on;
  }
}
