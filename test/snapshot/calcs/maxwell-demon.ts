/**
 * maxwell-demon の計算の固定。gas（箱の中の剛体円板の気体・悪魔の判断と記憶・エントロピーの数え方・ヒストグラム）と
 * steps（説明の段の文と図の部品）を通す。気体は 30〜60 個を種付きで 0.3〜0.6 秒ぶん進める。
 * 対象外: fig・params・client・描画
 */
import { Gas, K0, LN2, lnFact, type Mode, MS, mb2, rng } from '../../../src/tools/maxwell-demon/gas';
import type { RoomSpec } from '../../../src/tools/maxwell-demon/rooms';
import { STEPS_HOW, STEPS_WHY } from '../../../src/tools/maxwell-demon/steps';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

/** 計算の誤差で 1e-9 に届かない値は 0 にする */
const calm = (v: number): number => (Math.abs(v) < 1e-9 ? 0 : v);

/** 気体の今の状態を読み出す */
const snap = (g: Gas) => ({
  n: g.n,
  t: g.t,
  stats: g.stats(),
  entropy: calm(g.entropy()),
  memory: g.memory(),
  heat: g.heat(),
  meas: g.meas,
  erased: g.erased,
  erasedAt: g.erasedAt,
  shutAt: Math.max(...g.demons.map((d) => d.shutAt)),
  open: g.open(),
  doorOpen: g.doorOpen(),
  tape: g.tape.join(''),
  last: g.last,
  samples: g.samples.length,
  x: g.x,
  vy: g.vy,
  side: g.side,
  pass: g.pass,
});

scenes['gas/定数と分布'] = () => ({
  K0,
  MS,
  LN2,
  lnFact: [0, 1, 2, 5, 20, 100].map(lnFact),
  mb2: [0, 0.5, 1, 2, 4].map((v) => [mb2(v, 1), mb2(v, 2)]),
  rng: ((r) => Array.from({ length: 5 }, () => r()))(rng(3)),
});

scenes['gas/reset'] = () => {
  const a = new Gas(30, 7),
    b = new Gas(30, 8),
    c = new Gas(1, 1),
    d = new Gas(0, 1);
  return {
    seed7: snap(a),
    seed8: snap(b),
    一個: snap(c),
    ゼロ: snap(d),
    hist: a.hist(),
    速さ: [0, 1, 2].map((i) => a.speed(i)),
  };
};
scenes['gas/reset 左右の温度がそろう'] = () => {
  const g = new Gas(50, 11),
    s = g.stats();
  return { N: s.N, T: s.T, 初めの標本: g.samples };
};

for (const mode of ['temp', 'press', 'none'] as Mode[])
  scenes[`gas/run ${mode}`] = () => {
    const g = new Gas(40, 5);
    g.mode = mode;
    g.gap = 0.7;
    g.run(1.5);
    return { ...snap(g), hist: g.hist(16, 4) };
  };
scenes['gas/run temp しきい値と扉の幅'] = () => {
  const g = new Gas(40, 5);
  g.vth = 0.7;
  g.gap = 0.9;
  g.run(1.5);
  return snap(g);
};
scenes['gas/run 記憶が満杯で消える'] = () => {
  const g = new Gas(40, 2);
  g.cap = 3;
  g.gap = 0.7;
  g.run(1.5);
  return { ...snap(g), 消したビット: g.erase() };
};
scenes['gas/run 容量 1 ビット'] = () => {
  const g = new Gas(40, 2);
  g.cap = 1;
  g.gap = 0.7;
  g.run(1);
  return snap(g);
};

for (const [名, spec, mode] of [
  ['扉 3 枚', { layout: 'half', doors: 3, gap: 0.2, len: 0 }, 'temp'],
  ['通路', { layout: 'half', doors: 2, gap: 0.2, len: 0.3 }, 'press'],
  ['真ん中の部屋', { layout: 'core', doors: 4, gap: 0.2, len: 0 }, 'slow'],
  ['真ん中の部屋と通路', { layout: 'core', doors: 2, gap: 0.2, len: 0.2 }, 'fast'],
] as [string, RoomSpec, Mode][])
  scenes[`gas/部屋の形 ${名}`] = () => {
    const g = new Gas(40, 5);
    g.setRooms(spec);
    g.hot = spec.layout === 'core' ? 2 : 1;
    g.mode = mode;
    g.reset(40, 5);
    g.run(1);
    return { ...snap(g), rooms: g.rooms, 悪魔ごとの記録: g.demons.map((d) => d.tape.join('')) };
  };

scenes['gas/手で扉を操作'] = () => {
  const g = new Gas(40, 9);
  g.mode = 'hand';
  g.run(0.1);
  g.setHand(true);
  g.setHand(true);
  const 開いた = snap(g);
  g.run(0.3);
  g.setHand(false);
  g.run(0.2);
  return { 開いた, 閉じた: snap(g), 手で開閉の回数: g.meas };
};
scenes['gas/手で扉を操作 手の mode 以外'] = () => {
  const g = new Gas(20, 3);
  g.setHand(true);
  return { hand: g.hand, meas: g.meas, tape: g.tape };
};
scenes['gas/扉の開閉とエントロピー'] = () => {
  const g = new Gas(40, 4);
  const out: Record<string, unknown> = { 始め: calm(g.entropy()) };
  g.gap = 0.7;
  g.run(1);
  out.閉じたまま = calm(g.entropy());
  g.mode = 'none';
  g.run(0.1);
  out.開いている = calm(g.entropy());
  g.mode = 'temp';
  g.run(0.1);
  out.閉じ直し = calm(g.entropy());
  return out;
};
scenes['gas/erase と heat'] = () => {
  const g = new Gas(30, 6);
  g.gap = 0.7;
  g.run(1);
  const 前 = { tape: g.tape.length, memory: g.memory() };
  const b = g.erase(),
    c = g.erase();
  return { 前, 消した: b, 二度目: c, heat: g.heat(), erasedAt: g.erasedAt, memory: g.memory() };
};
scenes['gas/step 一歩ずつ'] = () => {
  const g = new Gas(30, 12);
  for (let i = 0; i < 30; i++) g.step(1 / 600);
  return snap(g);
};
scenes['gas/sample の上限'] = () => {
  const g = new Gas(5, 1);
  for (let i = 0; i < 1000; i++) g.sample();
  return { 件数: g.samples.length, 先頭: g.samples[0], 最後: g.samples[g.samples.length - 1] };
};
scenes['gas/hist の分け方'] = () => {
  const g = new Gas(40, 13);
  g.run(0.2);
  return { 既定: g.hist(), 細かい: g.hist(64, 2), 粗い: g.hist(4, 8) };
};
scenes['gas/エネルギーの保存'] = () => {
  const g = new Gas(60, 15);
  const e = () => {
    let s = 0;
    for (let i = 0; i < g.n; i++) s += 0.5 * g.speed(i) ** 2;
    return s;
  };
  const e0 = e();
  g.mode = 'none';
  g.run(0.5);
  return { 変化の割合: calm((e() - e0) / e0), e0 };
};

/* steps */
const stepOut = (a: typeof STEPS_WHY) => a.map((s) => ({ t: s.t, 字数: s.p.length, svg: str(s.svg) }));
scenes['steps/STEPS_WHY'] = () => stepOut(STEPS_WHY);
scenes['steps/STEPS_HOW'] = () => stepOut(STEPS_HOW);

export default scenes;
