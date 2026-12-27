/**
 * 事故を防ぐ「もしも」の 2 つの場面。どちらも必ず無事に終わる。
 * escape は踏切に閉じ込められた車が遮断かんを押して出る場面、button は動けなくなった車を残して非常ボタンを押す場面
 */
import { DIM, END, LEN, OPEN, START, TRAIN } from './dims';
import { clamp } from './math';
import type { Mover, Sim } from './sim';

/** 折れ線の上を歩く道順。v は速さ、t0 は歩き始める時刻 */
interface Path {
  p: readonly (readonly [number, number])[];
  v: number;
  t0: number;
}
/** 運転していた人が、車の右側から非常ボタンまで急ぐ道順 */
const OUT: Path = {
  p: [
    [-0.2, 0.3],
    [-0.25, -3],
    [-2.2, -5.2],
    [-4.3, -6.75],
    [-4.94, -6.72],
  ],
  v: 2.3,
  t0: 6.7,
};
/** 動き出した列車を映し始める、踏切までの距離 [m] */
const NEAR = 72;
/** 動き出した後の速さ [m/s] と、踏切の前で警笛を鳴らす位置 [m]。どちらも見積もり */
const SLOW = 7,
  WARN = 24;
/** 非常ボタンを受けて運転士がブレーキをかけたときの減速度 [m/s²] */
const BRAKE = 0.76;
/** 車の外で話す人の輪の中心と、輪の上の向き。先頭が運転していた人 */
const TALK = { at: [-4.86, 19.4], dirs: [3.75, 5.15, 0.6, 2.0] } as const;

function along(q: Path, t: number): { at: readonly [number, number]; dir: number; end: boolean; d: number } {
  const all = Math.max(0, (t - q.t0) * q.v);
  let d = all;
  for (let i = 1; ; i++) {
    const a = q.p[i - 1],
      b = q.p[i],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === q.p.length - 1) {
      const k = clamp(d / l);
      return {
        at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k],
        dir: Math.atan2(b[1] - a[1], b[0] - a[0]),
        end: d >= l,
        d: all,
      };
    }
    d -= l;
  }
}
/** 車を to まで、速さ v・加速度 acc 以内で進める */
function roll(h: Mover, dt: number, to: number, v: number, acc = 1.1): void {
  const left = to - h.s,
    want = Math.min(v, Math.sqrt(Math.max(0, left) * 1.7));
  h.v += clamp(want - h.v, -4 * dt, acc * dt);
  if (left < 0.02) h.v = 0;
  h.s += h.v * dt;
}
/** 最後尾が踏切を抜け、遮断かんが上がった */
const passed = (s: Sim): boolean => {
  const q = s.trains[0];
  return !!q && q.s - LEN > END + 2 && s.th > OPEN * 0.9;
};

/** 「もしも」の時間を dt だけ進める */
export function play(s: Sim, dt: number): void {
  s.st += dt;
  const h = s.hero;
  if (!h) return;
  if (s.step < 1 && s.st > 0.2) s.step = 1;
  if (s.story === 'escape') flee(s, h, dt);
  else button(s, h, dt);
}
/** 警報が始まるのは 9 秒ごろ、遮断が終わるのは 24 秒ごろ、列車が来るのは 44 秒ごろ */
function flee(s: Sim, h: Mover, dt: number): void {
  const t = s.st;
  if (t < 21.8) roll(h, dt, 3.7, 3.6);
  else if (h.s < 11.2) roll(h, dt, 30, 1.35, 0.5);
  else roll(h, dt, 26, 4, 0.9);
  if (s.step < 2 && s.alarm > 0) s.step = 2;
  if (s.step < 3 && t > 21.6) s.step = 3;
  if (s.step < 4 && h.s - h.len > DIM.gate + 1.2) s.step = 4;
  if (s.step < 5 && passed(s)) {
    s.step = 5;
    s.done = true;
  }
}
function button(s: Sim, h: Mover, dt: number): void {
  const t = s.st;
  if (t < 24) roll(h, dt, 2.2, 3.4);
  if (t > 6.1) {
    if (s.step < 2) s.step = 2;
    if (s.step < 6) press(s);
  }
  if (s.step === 3 || s.step === 4) stop(s);
  if (s.step === 5 && t > s.mark + 5) {
    s.onCut?.();
    s.step = 6;
    s.mark = t;
  }
  if (s.step === 6) push(s, h, dt);
  if (s.step >= 7) chat(s, h);
  if (s.step === 7) depart(s);
}
/** 運転していた人が急いで外へ出て、非常ボタンを続けて押す */
function press(s: Sim): void {
  s.actors = [];
  const t = s.st,
    a = along(OUT, t);
  if (a.end && !s.pressAt) s.pressAt = t;
  const k = s.pressAt ? t - s.pressAt : 0;
  if (k > 0.22 && !s.sos) {
    s.sos = true;
    s.step = 3;
  }
  const ready = k < 0.22 || (k > 0.5 && k < 0.7) || (k > 0.98 && k < 1.16);
  s.actors.push({
    helmet: false,
    at: [a.at[0], a.at[1], 0],
    dir: a.end ? Math.PI / 2 : a.dir,
    phase: a.d * 3.6,
    moving: !a.end && t > OUT.t0,
    pose: !a.end ? (t > OUT.t0 ? 'rush' : undefined) : k > 3.4 ? undefined : ready ? 'ready' : 'press',
    sweat: k < 4.5,
  });
}
/** 運転士が気付いてブレーキをかけ、踏切の手前で止まる。止まる直前までは時間を飛ばす */
function stop(s: Sim): void {
  const q = s.trains[0];
  if (s.step === 3 && q.s > -START + 95 && !q.seen) {
    q.seen = true;
    q.brake = BRAKE;
    s.step = 4;
  }
  if (s.step !== 4) return;
  if (!s.cut && q.v < TRAIN.v - q.brake * 9) {
    s.onCut?.();
    s.cut = 1;
    const v = q.brake * 6.5,
      took = (q.v - v) / q.brake;
    q.s += (q.v * q.v - v * v) / (2 * q.brake);
    q.v = v;
    s.skip(took);
  }
  if (q.held) {
    s.step = 5;
    s.mark = s.st;
  }
}
/** 係員が来て、遮断かんを持ち上げ、車を踏切の外へ押す */
function push(s: Sim, h: Mover, dt: number): void {
  s.actors = [];
  h.v = clamp((s.st - s.mark - 1) / 1.2) * 1.25;
  h.s += h.v * dt;
  const still = { phase: 0, moving: false } as const;
  for (const x of [-1.85, -0.8])
    s.actors.push({
      helmet: true,
      at: [x, h.s - h.len - 0.5, 0],
      dir: Math.PI / 2,
      phase: h.s * 4,
      moving: h.v > 0.1,
      pose: 'push',
    });
  s.actors.push({ ...still, helmet: true, at: [-3.27, 6.15, 0], dir: 0, pose: 'hold' });
  /* 運転していた人は、遮断かんから離れて待つ */
  s.actors.push({ ...still, helmet: false, at: [-5.7, -7.5, 0], dir: Math.PI / 2 });
  if (h.s <= 12.5) return;
  s.onCut?.();
  s.step = 7;
  s.mark = s.st;
}
/** 踏切の外の路肩に車を寄せ、運転していた人と係員 3 人が車の外で話す */
function chat(s: Sim, h: Mover): void {
  s.actors = [];
  h.s = 18.6;
  h.v = 0;
  h.x = -1.7;
  const turn = Math.floor(s.st / 2.6) % TALK.dirs.length,
    wave = s.st % 1.3 < 0.95;
  TALK.dirs.forEach((a, i) => {
    const say = i === turn && wave;
    s.actors.push({
      helmet: i > 0,
      at: [TALK.at[0] + 0.78 * Math.cos(a), TALK.at[1] + 0.9 * Math.sin(a), -0.03],
      dir: a + Math.PI,
      phase: 0,
      moving: false,
      pose: i ? (say ? 'talk' : 'staff') : say ? 'tell' : undefined,
    });
  });
}
/** 列車が警笛を鳴らして動き出し、踏切に入る前にもう一度鳴らして、ゆっくり通る */
function depart(s: Sim): void {
  const q = s.trains[0],
    k = s.st - s.mark,
    horn = (): void => {
      s.cut++;
      s.toot = s.st;
      s.events.push('horn');
    };
  s.sos = false;
  if (k > 2.2 && s.cut < 2) horn();
  if (k > 4 && !q.go) {
    q.brake = 0;
    q.held = false;
    q.go = SLOW;
  }
  if (k > 11.5 && s.cut < 3) {
    /* 切り替わる前の列車が次の絵の人に重ならないよう、ここは溶け込ませずに切り替える */
    s.cut = 3;
    const a = 0.9,
      up = (q.go - q.v) / a,
      far = -NEAR - q.s - (q.go * q.go - q.v * q.v) / (2 * a);
    q.s = -NEAR;
    q.v = q.go;
    s.skip(up + Math.max(0, far) / q.go);
  }
  if (s.cut === 3 && q.s > -WARN) horn();
  if (passed(s)) {
    s.step = 8;
    s.done = true;
  }
}
