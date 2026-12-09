/**
 * spatial-audio の計算の固定。model（頭と耳介のモデル・場所と反射面・鏡像と道・障害物・音源と場面）・clip（録音の整え）・
 * credits（出典の一覧）・render（Binaural を低い標本化周波数で短く回した出力）。
 * render は音を作るクラスだが、乱数を種付きで固定した決定的な計算なので短く通す。
 * worklet・audio（Web Audio）・fig・how・params は対象外
 */

import { CREDITS } from '../../../src/lib/audio/sound-credits';
import { SOUNDS, soundOf } from '../../../src/lib/audio/sounds';
import { mulberry32 } from '../../../src/lib/num/rng';
import { prepareClip } from '../../../src/tools/spatial-audio/clip';
import {
  ALL_CUES,
  azimuthDeg,
  buildPlace,
  CS,
  type Cues,
  clamp,
  clampTo,
  EAR_H,
  EAR_IN,
  earModel,
  firstReflection,
  HEAD_A,
  images,
  KINDS,
  kindOf,
  len,
  MAX_OBS,
  MAX_SOURCES,
  MIN_R,
  OBS_PRESETS,
  type Obstacle,
  OCC_FLOOR,
  occlusion,
  PIN_R,
  type Place,
  paths,
  SCENES,
  sceneOf,
  sceneSpace,
  shadowGain,
  TAU,
  TREES,
  toHead,
  unit,
  type Vec3,
  VOICE_GAP,
} from '../../../src/tools/spatial-audio/model';
import { Binaural, type Mode, type SceneSpec } from '../../../src/tools/spatial-audio/render';
import { r9, type Scenes, str } from '../support';

const scenes: Scenes = {};
/** 値を 1 行の文字にする（数は丸める） */
const f = (v: unknown): string =>
  typeof v === 'number'
    ? String(r9(v))
    : Array.isArray(v)
      ? v.map(f).join(' ')
      : v && typeof v === 'object'
        ? Object.entries(v)
            .map(([k, x]) => `${k}=${f(x)}`)
            .join(' ')
        : String(v);
const placeOf = (id: string): Place => {
  const k = kindOf(id);
  return buildPlace(k, k.def);
};

/* model: 頭と耳介 */
const DIRS: [string, Vec3][] = [
  ['正面', [0, 1, 0]],
  ['右', [1, 0, 0]],
  ['左', [-1, 0, 0]],
  ['後ろ', [0, -1, 0]],
  ['右前上', unit([1, 1, 1])],
  ['右後ろ下', unit([1, -1, -1])],
  ['真上', [0, 0, 1]],
  ['範囲外', [2, 0, 0]],
];
scenes['model/定数と補助'] = () => ({
  TAU,
  HEAD_A,
  CS,
  PIN_R,
  EAR_H,
  EAR_IN,
  MIN_R,
  OCC_FLOOR,
  MAX_OBS,
  MAX_SOURCES,
  VOICE_GAP,
  clamp: [clamp(5, 0, 3), clamp(-1, 0, 3), clamp(2, 0, 3)],
  len: len([1, 2, 2]),
  unit: [unit([3, 4, 0]), unit([0, 0, 0])],
  azimuthDeg: [
    [0, 1, 0],
    [1, 0, 0],
    [0, -1, 0],
    [-1, -1, 0],
    [-1, 0, 0],
  ].map(([x, y, z]) => azimuthDeg([x, y, z])),
});
scenes['model/earModel 方向と手がかり'] = () => {
  const out: Record<string, unknown> = {};
  const cues: [string, Cues][] = [
    ['全部', ALL_CUES],
    ['ITD だけ', { itd: true, ild: false, pinna: false }],
    ['ILD だけ', { itd: false, ild: true, pinna: false }],
    ['耳介だけ', { itd: false, ild: false, pinna: true }],
  ];
  for (const [n, d] of DIRS)
    out[n] = {
      右: f(earModel(d, 1)),
      左: f(earModel(d, -1)),
      ...Object.fromEntries(cues.slice(1).map(([c, q]) => [c, f(earModel(d, 1, q))])),
    };
  return out;
};
scenes['model/shadowGain'] = () => {
  const out: Record<string, number[]> = {};
  for (const a of [1, 0.55, 0.1])
    out[`alpha ${a}`] = [20, 100, 500, 1000, 2000, 5000, 10000, 20000].map((f) => shadowGain(a, f));
  return out;
};
scenes['model/toHead と clampTo'] = () => {
  const l = { x: 2, y: -1, yaw: Math.PI / 3 },
    pl = placeOf('field');
  return {
    toHead: [
      [2, -1, 0],
      [5, 3, 0.5],
      [-4, -1, -1],
    ].map(([x, y, z]) => toHead([x, y, z], l)),
    clampTo: [
      clampTo(pl, 100, 100),
      clampTo(pl, -100, -100),
      clampTo(pl, 2.2, -1, { x: 2, y: -1 }),
      clampTo(pl, 2, -1, { x: 2, y: -1 }),
      clampTo(pl, 5, 5, { x: 5, y: 5 }, 3),
      clampTo(pl, 29.9, 0, { x: 29, y: 0 }),
    ],
  };
};

/* model: 場所 */
scenes['model/KINDS と kindOf'] = () => ({
  kinds: KINDS.map((k) =>
    f({ ...k, free: k.free ?? false, walls: k.walls ?? 'なし', trees: k.trees ?? false, water: k.water ?? false }),
  ),
  既定の外: kindOf('zzz').id,
  TREES: TREES.flat(),
});
for (const k of KINDS) scenes[`model/buildPlace ${k.id}`] = () => buildPlace(k, k.def);
scenes['model/buildPlace 空間の値を変える'] = () => {
  const room = kindOf('room'),
    f = kindOf('field');
  return {
    湿り気なし: buildPlace(room, { ...room.def, wet: 0 }).late,
    残響時間なし: buildPlace(room, { ...room.def, t60: 0 }).late,
    小さい部屋: buildPlace(room, { w: 2, d: 2, h: 2, refl: 0.3, t60: 0.2, wet: 0.5 }).late,
    大きな屋外: buildPlace(f, { w: 500, d: 500, h: 3, refl: 0.9, t60: 5, wet: 1 }).late,
    反射率ゼロ: buildPlace(f, { ...f.def, refl: 0 }).planes,
  };
};

/* model: 鏡像・道 */
const SRC: Vec3 = [4, 6, 0],
  LIS: Vec3 = [-1, -2, 0];
scenes['model/images'] = () =>
  Object.fromEntries(KINDS.map((k) => [k.id, images(SRC, placeOf(k.id)).map((i) => f(i))]));
scenes['model/firstReflection'] = () => ({
  ...Object.fromEntries(KINDS.map((k) => [k.id, firstReflection(SRC, LIS, placeOf(k.id))])),
  近い: firstReflection([0.5, 0.5, 0], [0, 0, 0], placeOf('room')),
});

/* model: 障害物 */
const obs = (i: number, x: number, y: number): Obstacle => ({ ...OBS_PRESETS[i], x, y });
scenes['model/OBS_PRESETS'] = () => OBS_PRESETS;
scenes['model/occlusion'] = () => {
  const floor = -EAR_IN,
    P: Vec3 = [-3, 0, 0],
    Q: Vec3 = [3, 0, 0],
    wall = obs(3, 0, 0),
    low = obs(2, 0, 0.2),
    fridge = obs(4, 0.1, 0),
    away = obs(0, 0, 5);
  return {
    なし: occlusion([[P, Q]], [], floor),
    仕切り: occlusion([[P, Q]], [wall], floor),
    低いテーブル: occlusion([[P, Q]], [low], floor),
    床が高いテーブル: occlusion([[P, Q]], [low], -0.5),
    冷蔵庫: occlusion([[P, Q]], [fridge], floor),
    外れる: occlusion([[P, Q]], [away], floor),
    二つ: occlusion([[P, Q]], [wall, fridge], floor),
    skip: occlusion([[P, Q]], [wall, fridge], floor, 0),
    折れた線: occlusion(
      [
        [
          [-3, -4, 0],
          [1, 4, 0],
        ],
        [[1, 4, 0], Q],
      ],
      [wall],
      floor,
    ),
    上を通る線: occlusion(
      [
        [
          [-3, 0, 3],
          [3, 0, 3],
        ],
      ],
      [wall],
      floor,
    ),
    平行: occlusion(
      [
        [
          [-3, 5, 0],
          [3, 5, 0],
        ],
      ],
      [wall],
      floor,
    ),
  };
};
scenes['model/paths 部屋と障害物'] = () => {
  const room = placeOf('room'),
    o = [obs(0, 2, 1), obs(1, -2, -1)];
  const show = (ps: ReturnType<typeof paths>) => ps.map((p) => f({ ...p, hit: p.hit ?? 'なし' }));
  return {
    障害物なし: show(paths([2, 2, 0], [-1, -1, 0], room)),
    障害物あり: show(paths([2, 2, 0], [-1, -1, 0], room, o)),
    屋外: show(paths([4, 6, 0], LIS, placeOf('field'))),
    路地: show(paths([10, 1, 0], [-8, -1, 0], placeOf('alley'))),
    反射なし: show(paths(SRC, LIS, placeOf('none'))),
  };
};

/* model: 音源と場面 */
scenes['model/SOUNDS'] = () => ({ SOUNDS: SOUNDS.map(f), soundOf: [soundOf('bell').id, soundOf('xxx').id] });
scenes['model/SCENES 一覧'] = () => ({
  ids: SCENES.map((s) => s.id),
  scenes: SCENES.map((s) =>
    f({
      id: s.id,
      place: s.place,
      space: s.space ?? 'なし',
      srcs: s.srcs.map((p) => `[${p.sound} ${r9(p.x)} ${r9(p.y)} ${p.db ?? 0}]`).join(''),
      lis: s.lis,
      obs: (s.obs ?? []).map((o) => `[${f(o)}]`).join(''),
    }),
  ),
  既定の外: sceneOf('zzz') ?? null,
  空間: SCENES.map((s) => f(sceneSpace(s))),
});
for (const sc of SCENES)
  scenes[`model/場面 ${sc.id} の道`] = () => {
    const pl = buildPlace(kindOf(sc.place), sceneSpace(sc)),
      lis: Vec3 = [sc.lis.x, sc.lis.y, 0];
    return {
      place: { planes: pl.planes, pairs: pl.pairs ?? null, late: pl.late, box: pl.box, view: pl.view, floor: pl.floor },
      音源ごと: sc.srcs.map((s) => {
        const p: Vec3 = [s.x, s.y, 0],
          ps = paths(p, lis, pl, sc.obs);
        return {
          sound: s.sound,
          頭の座標: toHead(p, sc.lis),
          最初の反射: firstReflection(p, lis, pl),
          道: ps.map((q) => `${q.key} g=${r9(q.g * q.occ.g)} fc=${r9(q.fc)} occ=${r9(q.occ.fc)}`),
        };
      }),
    };
  };

/* credits */
scenes['credits/CREDITS'] = () => ({
  件数: CREDITS.length,
  録音の一覧: CREDITS.map((c) => `${c.id} ${c.lic} ${c.work ?? '-'}`),
  出典の文: str(CREDITS.map((c) => `${c.url} ${c.by}`).join('|')),
  音源との対応: SOUNDS.map((s) => [s.id, CREDITS.some((c) => c.id === s.id)]),
});

/* clip */
const noise = (n: number, seed: number, amp = 0.3): Float32Array => {
  const r = mulberry32(seed);
  return Float32Array.from({ length: n }, (_, i) => (r() - 0.5) * 2 * amp * Math.sin((i / n) * Math.PI));
};
scenes['clip/prepareClip 自然の音'] = () => {
  const x = noise(4000, 3),
    c = prepareClip(x, 4000, false);
  return {
    長さ: c.data.length,
    gain: c.gain,
    data: c.data,
    つなぎ目の前後: Array.from(c.data.slice(0, 6)),
    末尾: Array.from(c.data.slice(-6)),
  };
};
scenes['clip/prepareClip 声'] = () => {
  const x = noise(4000, 5, 0.5),
    c = prepareClip(x, 4000, true);
  return {
    長さ: c.data.length,
    gain: c.gain,
    data: c.data,
    先頭: Array.from(c.data.slice(0, 6)),
    末尾の絞り: Array.from(c.data.slice(3990, 4000)),
    無音: Array.from(c.data.slice(4000, 4004)),
  };
};
scenes['clip/prepareClip 境目'] = () => ({
  無音: prepareClip(new Float32Array(1000), 1000, false).gain,
  短い声: prepareClip(Float32Array.from([0.5, 0.5, 0.5]), 100, true),
  短い自然: prepareClip(Float32Array.from([0.1, -0.2, 0.3, -0.4, 0.5, -0.6, 0.7, -0.8]), 10, false),
  声の間が大半: (() => {
    const x = new Float32Array(2000);
    x.set(noise(200, 9, 0.6), 900);
    return prepareClip(x, 1000, true).gain;
  })(),
});

/* render: Binaural を 8 kHz で短く回す */
const FS = 8000;
const rendered = (id: string, mode: Mode, cues: Cues = ALL_CUES, blocks = 3, n = 300) => {
  const sc = SCENES.find((s) => s.id === id);
  if (!sc) throw new Error(id);
  const place = buildPlace(kindOf(sc.place), sceneSpace(sc)),
    b = new Binaural(FS);
  sc.srcs.forEach((s, i) => {
    /* 声の録音は終わりに 1.5 s の無音が付き、短い試験では無音しか出ないので、どれも自然の音の整え方にする */
    b.setClip(s.sound, prepareClip(noise(3000 + 500 * i, 11 + i), FS, false));
  });
  const spec: SceneSpec = {
    srcs: sc.srcs.map((s, i) => ({
      key: i,
      sound: s.sound,
      x: s.x,
      y: s.y,
      gain: 10 ** ((soundOf(s.sound).db + (s.db ?? 0)) / 20),
    })),
    lis: sc.lis,
    place,
    obs: sc.obs ?? [],
    mode,
    cues,
  };
  b.setScene(spec);
  const L = new Float32Array(n),
    R = new Float32Array(n),
    out: { L: Float32Array; R: Float32Array }[] = [];
  for (let k = 0; k < blocks; k++) {
    b.render(L, R, n);
    out.push({ L: L.slice(), R: R.slice() });
  }
  return { b, spec, out };
};
for (const sc of SCENES)
  scenes[`render/${sc.id} hrtf`] = () => {
    const { out } = rendered(sc.id, 'hrtf', ALL_CUES, 2);
    return out[out.length - 1];
  };
scenes['render/モードと手がかり'] = () => {
  const out: Record<string, unknown> = {};
  for (const [n, mode, cues] of [
    ['pan', 'pan', ALL_CUES],
    ['mono', 'mono', ALL_CUES],
    ['hrtf ITD だけ', 'hrtf', { itd: true, ild: false, pinna: false }],
    ['hrtf 耳介なし', 'hrtf', { itd: true, ild: true, pinna: false }],
    ['hrtf 手がかりなし', 'hrtf', { itd: false, ild: false, pinna: false }],
  ] as [string, Mode, Cues][])
    out[n] = rendered('living', mode, cues, 2).out[1];
  return out;
};
scenes['render/録音なしと has'] = () => {
  const b = new Binaural(FS),
    L = new Float32Array(64),
    R = new Float32Array(64);
  b.render(L, R, 64);
  const sc = SCENES[0],
    place = buildPlace(kindOf(sc.place), sceneSpace(sc));
  const before = [b.has('brook'), b.has('rain')];
  b.setClip('brook', { data: noise(500, 2), gain: 1 });
  b.setScene({
    srcs: [
      { key: 0, sound: 'brook', x: 3, y: 4, gain: 1 },
      { key: 1, sound: 'rain', x: -3, y: 4, gain: 1 },
    ],
    lis: { x: 0, y: 0, yaw: 0.5 },
    place,
    obs: [],
    mode: 'hrtf',
    cues: ALL_CUES,
  });
  b.render(L, R, 64);
  return { before, after: [b.has('brook'), b.has('rain')], 空の場面: 0, L, R };
};
scenes['render/音源を消して聞き手を動かす'] = () => {
  const { b, spec } = rendered('living', 'hrtf', ALL_CUES, 1, 128);
  const L = new Float32Array(200),
    R = new Float32Array(200);
  b.setScene({ ...spec, srcs: spec.srcs.slice(0, 1), lis: { ...spec.lis, x: spec.lis.x + 0.5, yaw: 1 } });
  b.render(L, R, 200);
  const first = { L: L.slice(), R: R.slice() };
  for (let k = 0; k < 10; k++) b.render(L, R, 200);
  return { 消える途中: first, 消えたあと: { L, R } };
};

export default scenes;
