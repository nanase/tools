/**
 * 1 台ずつの運転の判断。前の車・横断歩道・ゆずれの線を見て、加速度を決める。
 * 速さと車間は IDM（Intelligent Driver Model）で決め、止まる所は「そこに止まった車がいる」とみなして同じ式に入れる
 */
import { mod } from '@lib/num/mod';
import { ISLAND_HALF, KERB, type Road, type Route, STOP_GAP, TAU } from './road';

/** 「もしも」。none は、ふだんのルール */
export type Rule = 'none' | 'enter' | 'kind' | 'stop' | 'timid' | 'rude' | 'broken';

export type Kind = 'car' | 'bike' | 'bus';

/** 車種ごとの寸法 [m]（長さ・幅・前後の車輪の間・前輪から先端まで）と、IDM の値 */
interface Spec {
  len: number;
  wid: number;
  base: number;
  nose: number;
  /** 加速度・減速度 [m/s²]、車間時間 [s]、止まったときの車間 [m] */
  a: number;
  b: number;
  T: number;
  s0: number;
  /** 入るのに要る時間の、乗用車との差 [s] */
  extra: number;
}
export const SPEC: Readonly<Record<Kind, Spec>> = {
  car: { len: 4.5, wid: 1.75, base: 2.7, nose: 0.9, a: 1.9, b: 2.6, T: 1.1, s0: 1.6, extra: 0 },
  bike: { len: 2.1, wid: 0.75, base: 1.4, nose: 0.35, a: 2.6, b: 3.2, T: 0.9, s0: 1.3, extra: -0.2 },
  bus: { len: 10.5, wid: 2.5, base: 5.3, nose: 2.4, a: 1.1, b: 2, T: 1.5, s0: 2, extra: 1.1 },
};

/** 止まっている理由。give は「もしも」で入る車に譲っている環道の車 */
export type Why = '' | 'walker' | 'walkerOut' | 'room' | 'yield' | 'give' | 'dead';

export interface Car extends Route {
  id: number;
  kind: Kind;
  /** 塗装の色の番号 */
  color: number;
  /** 速さ・加速度 [m/s・m/s²] と、好みの速さの倍率 */
  v: number;
  acc: number;
  keen: number;
  /** ゆずれの線を越えて入ると決めたか */
  go: boolean;
  /** 入口の線で一度止まったか（「必ず一時停止」のとき） */
  halted: boolean;
  dead: boolean;
  why: Why;
  /** 車体の前をふさいでいる車の id。いなければ −1 */
  blocker: number;
  /** 止まり続けている時間と、現れた時刻 [s] */
  wait: number;
  born: number;
  /** 前輪の位置と車体の向き、後輪の位置 */
  x: number;
  y: number;
  hx: number;
  hy: number;
  rx: number;
  ry: number;
  /** 1 手前の位置と向き（描画の補間用） */
  px: number;
  py: number;
  phx: number;
  phy: number;
}

export interface Walker {
  id: number;
  arm: number;
  dir: number;
  /** 横断歩道の中での、中心からの距離（腕の x）と、渡る向きの位置（腕の y） */
  x: number;
  y: number;
  /** 歩く速さと、今の速さ [m/s] */
  pace: number;
  v: number;
  /** 立ち止まっている時間 [s] */
  wait: number;
  color: number;
  /** 脚の動きの位相 */
  gait: number;
  /** 1 手前の位置（描画の補間用） */
  py: number;
}

/** 運転の判断に使う、道路の今の状態 */
export interface World {
  readonly road: Road;
  readonly rule: Rule;
  readonly t: number;
  readonly cars: readonly Car[];
  readonly walkers: readonly Walker[];
  /** 腕ごとの、前の車が線を越えた時刻 */
  readonly lastIn: readonly number[];
}

/** 遠い道での速さの上限 [m/s] */
export const V_FAR = 11;
/** 続けて入る車の間隔 [s]。国土交通省の検討委員会の資料にある、ドイツの追従車頭時間 */
export const FOLLOW_UP = 2.9;
/** 自分が着く時刻の前後に、環道の車が来ない時間 [s] */
const CLEAR_BEFORE = 0.2;
const CLEAR_AFTER = 1.5;
/** 環道のバスは車体が張り出すので、この時間だけ早く着くとみなす [s] */
const BUS_EARLY = 0.8;
/** 「全員が慎重すぎる」ときに、CLEAR_AFTER に足す時間 [s] */
export const TIMID_EXTRA = 3.5;
const clearAfter = (rule: Rule): number => CLEAR_AFTER + (rule === 'timid' ? TIMID_EXTRA : 0);
/** 急ブレーキの減速度 [m/s²]。これで止まれない所には、止まろうとしない */
const HARD = 4.5;

export const tail = (c: { kind: Kind }): number => SPEC[c.kind].len - SPEC[c.kind].nose;
/** 環道の車が、入ってくる車に譲るルールか */
export const ringYields = (rule: Rule): boolean => rule === 'enter' || rule === 'kind';

const front = (c: Car): number => c.s + SPEC[c.kind].nose;
const canStop = (c: Car, d: number): boolean => d > -0.3 && d >= (c.v * c.v) / (2 * HARD) - 0.3;

/* ---------- 環道の車を見る ---------- */

/** 合流する所へ来る環道の車。d は合流する所までの長さ（過ぎていれば負）、t は着くまで、gone は後ろが抜けるまでの時間 */
interface Arrival {
  car: Car;
  d: number;
  t: number;
  gone: number;
}

/** 腕 arm の合流する所を通る環道の車を、着く順に並べる。手前の出口で出る車は、方向指示器で分かるので入れない */
function arrivals({ road, cars }: World, arm: number, self: Car): Arrival[] {
  const out: Arrival[] = [],
    m = road.mergeAngle(arm);
  for (const car of cars) {
    if (car === self || (car.s < road.entry && (!car.go || car.from === arm))) continue;
    const leave = road.entry + car.lap;
    if (car.s > leave) continue;
    const g = road.angleOf(car),
      v = Math.max(car.v, Math.min(road.vRing * 0.8, car.v + 1), 0.5),
      back = tail(car),
      past = road.along(m, g);
    if (past < back + 0.2) {
      out.push({ car, d: -past, t: 0, gone: (back + 0.2 - past) / v });
      continue;
    }
    const d = road.along(g, m);
    if (leave - car.s < d - 0.05 || d > road.circ * 0.7) continue;
    out.push({ car, d, t: Math.max(0, d - SPEC[car.kind].nose) / v, gone: (d + back) / v });
  }
  return out.sort((p, q) => p.t - q.t);
}

/** 今の速さから加速して、長さ d を進む時間 */
function timeTo({ road }: World, c: Car, d: number): number {
  if (d <= 0) return 0;
  const a = SPEC[c.kind].a * 0.85,
    top = road.vRing;
  if (c.v >= top) return d / c.v;
  const ramp = (top * top - c.v * c.v) / (2 * a);
  return d <= ramp ? (Math.sqrt(c.v * c.v + 2 * a * d) - c.v) / a : (top - c.v) / a + (d - ramp) / top;
}

/** 合流する所の先が詰まっていて、入ると環道をふさぐか */
function jammed({ road, cars }: World, c: Car): boolean {
  const back = tail(c);
  return cars.some((o) => {
    if (o === c || o.s < road.entry || o.v > 1.6) return false;
    const e = o.s - road.entry - o.lap;
    if (e > 0 && (e > SPEC[o.kind].len + 3 || o.to === c.from)) return false;
    const x = road.along(road.mergeAngle(c.from), road.angleOf(o)) - tail(o);
    return x > -5 && x < back + 1.2;
  });
}

/** 環道の車が譲るルールで、環道の車が止まりきれないか、合流する所にいるか */
const taken = (list: readonly Arrival[]): boolean =>
  list.some(({ car, d, gone }) => {
    if (d <= 0) return gone > 0.9;
    const room = d - SPEC[car.kind].nose;
    return room < 3.2 || (car.v > 0.4 && room < 4.6 + (car.v * car.v) / 7);
  });

/**
 * 環道の車とぶつかるか。相手の後ろが抜ける前に自分が着き、自分が着いてから after 秒のうちに相手が来るとぶつかる。
 * 先に抜けるかは、合流する点だけでなく、車体が触れうる最初の所（Road.meet）でも比べる
 */
function clashes(w: World, c: Car, list: readonly Arrival[], after: number): boolean {
  const { meet, entry } = w.road,
    left = entry - front(c),
    reach = timeTo(w, c, left),
    early = timeTo(w, c, left - meet);
  return list.some(({ car, d, t, gone }) => {
    if (t >= reach + after + (car.kind === 'bus' ? BUS_EARLY : 0)) return false;
    const v = d > 0 ? (d + tail(car)) / gone : 0,
      goneEarly = v ? (d + tail(car) - meet) / v : 0;
    return gone > reach - CLEAR_BEFORE || goneEarly > early - CLEAR_BEFORE;
  });
}

/** 先頭の車が、今入れるか */
function mayEnter(w: World, c: Car): boolean {
  const { road, rule } = w,
    list = arrivals(w, c.from, c);
  if (rule === 'enter') return !taken(list);
  const near = 4 + road.wider * 0.3,
    busy =
      clashes(w, c, list, clearAfter(rule) + SPEC[c.kind].extra) ||
      list.some(({ car, d }) => d > 0 && d - SPEC[car.kind].nose < near && car.v < 2);
  if (!busy && !jammed(w, c)) return true;
  if (rule !== 'kind') return false;
  /* 環道の車が止まって譲ってくれた */
  const next = list.find((x) => x.d > 0)?.car;
  return next?.why === 'give' && next.v < 1.2 && !taken(list);
}

/* ---------- 前の車を見る ---------- */

/** 前の車までの間 [m] と、その車の速さ */
interface Lead {
  gap: number;
  v: number;
}

/** 入る車と環道の車が並んだとみなす、角の位置の差 [m]。並んだら環道の車が先に行く */
const ABREAST = 1.5;

/**
 * 同じ道すじの前の車。環道の上では角の位置で比べ、入ると決めた車は環道に入る前から環道の上の位置に写して見る。
 * 自分の車体がふさいで止まっている車には譲らず、先に抜ける
 */
function leader({ road, rule, cars }: World, c: Car): Lead {
  const lead: Lead = { gap: Number.POSITIVE_INFINITY, v: 0 },
    nose = SPEC[c.kind].nose,
    entering = c.s < road.entry,
    leave = road.entry + c.lap,
    toRing = road.entry - c.s,
    me = road.angleOf(c),
    /* 線を越えるまでは、合流する所より手前の車は入るかの判断（mayEnter）で見ている */
    before = entering && (c.s + nose < road.giveWay || ringYields(rule)),
    set = (gap: number, v: number): void => {
      if (gap < lead.gap) {
        lead.gap = gap;
        lead.v = v;
      }
    };
  for (const o of cars) {
    if (o === c || (o.blocker === c.id && o.v < 0.3)) continue;
    const back = tail(o);
    if (entering && o.from === c.from && o.s > c.s && o.s < road.entry + back + 0.1) {
      set(o.s - c.s - back - nose, o.v);
      continue;
    }
    const oLeave = road.entry + o.lap;
    if (o.to === c.to && o.s > oLeave) {
      const d = leave + (o.s - oLeave) - c.s;
      if (d > 0) {
        if (!entering || c.go) set(d - back - nose, o.v);
        continue;
      }
    }
    if (entering && !c.go) continue;
    if (o.s > oLeave) {
      /* 出口へ出かかった車。後ろが離れるまで、その先へ進む環道の車だけが待つ */
      const e = o.s - oLeave;
      if (e > back + road.meet + (SPEC[c.kind].wid - SPEC.car.wid) * 0.7 || c.s > leave) continue;
      const d = road.along(me, road.leaveAngle(o.to));
      if (before && d < toRing - 1) continue;
      if (d < 30 && d < leave - c.s - 0.5) set(d + e - back - nose, o.v);
      continue;
    }
    if (o.s < road.entry) {
      /* ほかの入口の車は、環道にかかってから前の車として見る */
      const onRing = road.entry - o.s <= road.entry - road.giveWay + road.wider * 0.12;
      if (!o.go || c.s > leave || (o.from !== c.from && !onRing)) continue;
    }
    const at = road.angleOf(o),
      d = road.along(me, at);
    if (!ringYields(rule) && o.from !== c.from) {
      if (o.s < road.entry && c.s >= road.entry && d < ABREAST) continue;
      if (o.s >= road.entry && entering && !before && road.along(at, me) < ABREAST) {
        set(0.3, o.v);
        continue;
      }
    }
    if (d < 0.01 || d > 32) continue;
    if (before && d < toRing - 1) continue;
    /* 自分はその手前で出る */
    if (c.s > leave + 5 || d - back > leave - c.s + 2.5) continue;
    set(d - back - nose, o.v);
  }
  return lead;
}

/** 車体の幅のまま道すじを進んだとき、ほかの車体に当たるまでの長さ。当たる車を blocker に書く */
function sweep({ road, cars }: World, c: Car): number {
  c.blocker = -1;
  if (c.s < road.entry - 13 || c.s > road.entry + c.lap + 14) return Number.POSITIVE_INFINITY;
  const spec = SPEC[c.kind],
    reach = Math.min(9, (c.v * c.v) / 7 + 1.8),
    half = spec.wid / 2 + 0.2,
    near = cars.filter(
      (o) => o !== c && !(o.blocker === c.id && o.v < 0.3) && Math.abs(o.x - c.x) < 22 && Math.abs(o.y - c.y) < 22,
    );
  if (!near.length) return Number.POSITIVE_INFINITY;
  for (let d = 0.25; d <= reach; d += 0.5) {
    const p = road.at(c, c.s + d),
      fx = p.x + p.hx * spec.nose,
      fy = p.y + p.hy * spec.nose;
    for (const k of [-1, 0, 1]) {
      const x = fx - p.hy * half * k,
        y = fy + p.hx * half * k;
      for (const o of near) {
        const dx = x - o.x,
          dy = y - o.y,
          ahead = dx * o.hx + dy * o.hy,
          side = dy * o.hx - dx * o.hy;
        if (ahead > SPEC[o.kind].nose + 0.15 || ahead < -tail(o) - 0.15) continue;
        if (Math.abs(side) > SPEC[o.kind].wid / 2 + 0.12) continue;
        /* 同じ向きへ同じくらいの速さで進んでいる車は、離れていく */
        const leaving = o.v > 1 && o.v > c.v - 0.4 && o.hx * p.hx + o.hy * p.hy > 0.8 && d > 1.5;
        if (leaving) continue;
        c.blocker = o.id;
        return Math.max(0.05, d - 0.2 + spec.s0 * 0.5);
      }
    }
  }
  return Number.POSITIVE_INFINITY;
}

/* ---------- 止まる所 ---------- */

/** 腕 arm の横断歩道の、入口側（side 1）か出口側（−1）に、渡っている人か渡ろうとする人がいるか */
export function crossingBusy({ walkers, rule }: World, arm: number, side: 1 | -1): boolean {
  const rude = rule === 'rude';
  return walkers.some((p) => {
    if (p.arm !== arm) return false;
    const y = p.y * side;
    return p.dir * side > 0
      ? y > ISLAND_HALF - 0.6 && y < KERB + (rude ? 0.1 : 1.4)
      : y > (rude ? 0.7 : -0.9) && y < KERB + 0.1;
  });
}

/** 横断歩道の先に、自分の車体が収まるか。収まらなければ停止線で待つ（道路交通法 50 条 2 項） */
function roomBeyond(w: World, c: Car): boolean {
  const { road, cars, rule } = w,
    { len } = SPEC[c.kind],
    ahead = cars
      .filter((o) => o !== c && o.from === c.from && o.s > c.s && o.s < road.entry + 5)
      .sort((a, b) => b.s - a.s);
  /* 前の車が順に線で止まるとしたときの、最後尾の車の後ろ */
  let rest = road.giveWay;
  for (const o of ahead) {
    const f = front(o),
      over = f > road.giveWay;
    if ((over && o.v > 1.2) || (o.go && o.v > 2.5)) continue;
    rest = Math.min(road.giveWay, (over ? f : rest) - SPEC[o.kind].len - SPEC[o.kind].s0 * 0.8);
  }
  if (rest < road.giveWay && rest - len < road.inCross[1]) return false;
  if (road.giveWay - len >= road.inCross[1] - 0.2) return true;
  /* バスは線の手前に収まらないので、停止線から続けて環道に入れるときだけ進む */
  if (front(c) > road.inCross[0] - STOP_GAP + 0.5) return true;
  const reach = timeTo(w, c, road.entry - front(c));
  return !arrivals(w, c.from, c).some((x) => x.t < reach + clearAfter(rule) && x.gone > reach - CLEAR_BEFORE - 0.6);
}

/** 入口側の停止線までの長さ。止まらなくてよければ undefined */
function stopAtCrossing(w: World, c: Car): number | undefined {
  const { road } = w,
    d = road.inCross[0] - STOP_GAP - front(c);
  if (front(c) >= road.inCross[1] || d >= 30) return undefined;
  const busy = crossingBusy(w, c.from, 1);
  if (!busy && (d <= -0.3 || roomBeyond(w, c))) return undefined;
  if (!canStop(c, d)) return undefined;
  c.why = busy ? 'walker' : 'room';
  return d;
}

/** これより遅ければ、止まったとみなす速さ [m/s] */
const STILL = 0.3;

/**
 * 線を越えた後も、環道の車と触れうる所までは確かめ続け、ぶつかりそうならそこまでに止まる。止まった車は、動き出す前に入れるかを決め直す。
 * 止まる所までの長さを返し、進んでよければ undefined
 */
function stopPastLine(w: World, c: Car): number | undefined {
  const { road, rule } = w,
    d = road.entry - road.meet - front(c);
  if (d <= 0 || ringYields(rule)) return undefined;
  if (c.v < STILL) return mayEnter(w, c) ? undefined : 0;
  if (!clashes(w, c, arrivals(w, c.from, c), 0)) return undefined;
  const early = road.entry - road.clearOfBus - front(c);
  return [early, d].find((x) => x > 0 && canStop(c, x));
}

/** ゆずれの線までの長さ。入れるなら undefined。線を越えるまでは毎回決め直す */
function stopAtLine(w: World, c: Car): number | undefined {
  const { road, cars, rule } = w,
    d = road.giveWay - front(c);
  if (d <= -0.2) return stopPastLine(w, c);
  const was = c.go;
  c.go = false;
  if (d >= 16) return undefined;
  const first = !cars.some(
    (o) => o !== c && o.from === c.from && o.s > c.s && o.s < road.entry && (!o.go || front(o) < road.giveWay),
  );
  let go = false;
  if (first && d < 9) {
    const spaced = w.t + d / Math.max(c.v, 2.5) - w.lastIn[c.from] > FOLLOW_UP;
    if (spaced && rule === 'stop' && d < 1 && c.v < 0.15) c.halted = true;
    if (spaced && (rule !== 'stop' || c.halted)) go = mayEnter(w, c);
  } else if (!first && was && d < (c.v * c.v) / 9) c.go = true;
  if (go || (was && !canStop(c, d))) {
    c.go = true;
    return undefined;
  }
  if (first && d < 3) c.why = 'yield';
  return d;
}

/** 環道の車が入る車に譲るルールで、止まる所までの長さ */
function stopsToGive(w: World, c: Car): number[] {
  const { road, cars, rule } = w,
    out: number[] = [];
  if (!ringYields(rule) || c.s < road.entry || c.s >= road.entry + c.lap) return out;
  for (let arm = 0; arm < 4; arm++) {
    const m = arm === c.from ? road.circ : road.along(road.mergeAngle(c.from), road.mergeAngle(arm)),
      d = road.entry + m - road.yieldBack - front(c);
    if (m > c.lap || d > 18 || d < (c.v < 1.5 ? -1.5 : -0.3)) continue;
    const waiting = cars.some((o) => {
      if (o === c || o.from !== arm || o.s >= road.entry || o.why === 'walker' || o.why === 'room') return false;
      if (rule === 'enter') return front(o) > road.giveWay - 7 - o.v * 0.6;
      return (o.wait > 1.5 || o.go || front(o) > road.giveWay) && front(o) > road.giveWay - (o.go ? 7 + o.v * 0.6 : 2);
    });
    if (waiting && (canStop(c, d) || c.v < 1.5)) {
      out.push(Math.max(0, d));
      c.why = 'give';
    }
  }
  return out;
}

/** 出口側の横断歩道の手前までの長さ。止まらなくてよければ undefined */
function stopAtExit(w: World, c: Car): number | undefined {
  const { road } = w,
    leave = road.entry + c.lap;
  if (c.s <= road.entry - 3 || front(c) >= leave + road.outCross[1]) return undefined;
  const d = leave + road.outCross[0] - 0.8 - front(c);
  if (d >= 22 || !crossingBusy(w, c.to, -1) || !canStop(c, d)) return undefined;
  c.why = 'walkerOut';
  return d;
}

/* ---------- 速さ ---------- */

/** 前が空いているときの速さ */
function wishSpeed({ road }: World, c: Car): number {
  const leave = road.entry + c.lap;
  let v: number;
  if (c.s < road.entry) {
    const d = Math.max(0, road.entrySlow - c.s);
    v = Math.min(V_FAR * c.keen, Math.sqrt(road.vRing * road.vRing + 3 * d));
  } else if (c.s < leave) v = road.vRing * c.keen;
  else v = Math.min(V_FAR * c.keen, road.vExit + Math.max(0, c.s - leave - 8) * 0.35);
  return c.kind === 'bus' ? v * 0.88 : v;
}

/** 車 c の加速度を決める。入るかどうか（go）と、止まる理由（why）も書き換える */
export function accelerate(w: World, c: Car): number {
  c.why = '';
  if (c.dead) {
    c.why = 'dead';
    return -4;
  }
  const { a, b, T, s0 } = SPEC[c.kind],
    stops: number[] = [],
    add = (d: number | undefined): void => {
      if (d !== undefined) stops.push(d);
    };
  if (c.s < w.road.entry) {
    add(stopAtCrossing(w, c));
    add(stopAtLine(w, c));
  }
  stops.push(...stopsToGive(w, c));
  add(stopAtExit(w, c));

  const lead = leader(w, c),
    hit = sweep(w, c);
  if (hit < lead.gap) {
    lead.gap = hit;
    lead.v = 0;
  }
  const wish = wishSpeed(w, c),
    free = c.v <= wish ? a * (1 - (c.v / wish) ** 4) : -Math.min(b, 2.2 * (c.v - wish)),
    /** 速さ v の車が gap だけ前にいるときに、差し引く加速度 */
    keep = (gap: number, v: number): number =>
      a * ((s0 + Math.max(0, c.v * T + (c.v * (c.v - v)) / (2 * Math.sqrt(a * b)))) / Math.max(gap, 0.15)) ** 2;
  let acc = free;
  if (lead.gap < 60) acc = Math.min(acc, free - keep(lead.gap, lead.v));
  for (const d of stops) acc = Math.min(acc, d < 0.12 ? -c.v / 0.1 : free - keep(d + s0 - 0.1, 0));
  return Math.max(-7, acc);
}

/** 方向指示器を出しているか。出る直前の出口の横を過ぎてから出す（道路交通法施行令 21 条 2 項）。入るときは出さない */
export function signals(road: Road, c: Car): boolean {
  if (c.s < road.entry - 1.5 || c.s > road.entry + c.lap + road.signalOff) return false;
  return c.lap - Math.max(0, c.s - road.entry) < (TAU / 4) * road.ring || c.to === mod(c.from + 1, 4);
}

/** 車体の 4 つの角。inset だけ内側に縮める */
export function corners(c: Car, inset = 0): { x: number; y: number }[] {
  const { nose, wid } = SPEC[c.kind],
    half = wid / 2 - inset;
  return [
    [nose - inset, half],
    [nose - inset, -half],
    [-tail(c) + inset, -half],
    [-tail(c) + inset, half],
  ].map(([p, q]) => ({ x: c.x + c.hx * p - c.hy * q, y: c.y + c.hy * p + c.hx * q }));
}
