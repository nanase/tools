/**
 * FM 音源のページの入口: 音色の例・アルゴリズム・帰還量・オペレータ・強さ・鍵盤の入力 → 音色 → 結線図・波形・スペクトラム・時間変化・代入式・音。
 * 状態（表示の設定・オペレータの値・強さ・鍵盤）をここで持ち、音色の入力（tone.ts）・図（view.ts）・演奏（play.ts）・
 * MIDI 機器（midi.ts）へ渡してつなぐ。曲の演奏は、すべての音を今の音色で弾く
 */

import { ENV0, type Env, FB_LABEL, isCarrier, normGain, type Patch } from '@lib/acoustics/fm/synth';
import { noteHz } from '@lib/music/note';
import { plain } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { storedNumber } from '@lib/ui/stored';
import { FmAudio } from './audio';
import { algH, algSvg, algText, DW } from './diagram';
import { initMidi } from './midi';
import { I0, IDX, KEYS, type Key, L0, LVL, NOTE0, OCT, OPS, R0, VEL, VOL } from './params';
import { initPlay, NO_SOUND } from './play';
import { PRESETS } from './presets';
import { initTone } from './tone';
import { envPath, initView, type View } from './view';

initToolPage();

/* ---------- 状態 ---------- */
const choice = <V extends string>(k: string, fn: (v: V) => void) => new Choice<V>($(`#p-${k}`), fn);
const alg = choice<string>('alg', (v) => {
  O.alg = Number(v);
  update();
});
const fb = choice<string>('fb', (v) => {
  O.fb = Number(v);
  update();
});
const norm = choice<'on' | 'off'>('norm', (v) => {
  O.norm = v === 'on';
  update();
});
const per = choice<string>('per', (v) => {
  O.per = Number(v);
  draw();
});
const rng = choice<string>('rng', (v) => {
  O.rng = Number(v);
  draw();
});
const hm = choice<string>('hm', (v) => {
  O.hm = Number(v);
  draw();
});
const span = choice<string>('span', (v) => {
  O.span = Number(v);
  draw();
});
const vh = choice<string>('vh', (v) => {
  O.vh = Number(v);
  draw();
});
const view = new Choice<View>($('#p-view'), (v) => {
  O.view = v;
  showView();
});
const O = {
  alg: Number(alg.value),
  fb: Number(fb.value),
  norm: norm.value === 'on',
  view: view.value,
  per: Number(per.value),
  rng: Number(rng.value),
  hm: Number(hm.value),
  span: Number(span.value),
  vh: Number(vh.value),
  /** カーソルの位置（表示窓の x・y）。外なら null */
  cur: null as number | null,
  cy: 0,
};
/** 保存した数値。なければ・使えなければ v0 */
const num = (k: string, v0: number, ok: (v: number) => boolean) => {
  return storedNumber(k, ok) ?? v0;
};
/** オペレータの値（OP1〜OP4）: 波形・周波数比・変調指数・出力レベル（dB）・デチューン [Hz]・エンベロープ（S は %） */
const OV = {
  w: OPS.map(() => 0),
  r: [...R0],
  i: OPS.map((n) => num(`p:i${n}`, I0[n - 1], (v) => v >= IDX.min && v <= IDX.max)),
  l: OPS.map((n) => num(`p:l${n}`, L0[n - 1], (v) => v >= LVL.min && v <= LVL.max)),
  dt: OPS.map(() => 0),
  env: OPS.map((): Env => ({ ...ENV0, sl: ENV0.sl * 100 })),
};
/** 強さ（1〜127）とトランスポーズ（半音） */
const S = { vel: VEL.v, tr: 0 };
/** 鍵盤: 選んでいる音（MIDI のノート番号）と、左端の C のオクターブ */
const KB = {
  n: num('kb:n', NOTE0, (v) => Number.isInteger(v) && v >= 12 * (OCT.min + 1) && v < 12 * (OCT.max + 1) + KEYS),
  o: num('kb:o', OCT.v, (v) => Number.isInteger(v) && v >= OCT.min && v <= OCT.max),
};
const f0 = () => noteHz(KB.n);
const audio = new FmAudio();
/** 生成の途中（ParamGroup の 1 回目の onChange）では描かない */
let ready = false;
const changed = () => {
  if (ready) update();
};
/** MIDI 機器で押している鍵 → 鳴らした高さ（トランスポーズ後）。曲を止めても鍵の印を残すために演奏からも読む */
const midiHeld = new Map<number, number>();

function patch(): Patch {
  return {
    alg: O.alg,
    fb: O.fb,
    w: OV.w,
    r: OV.r,
    a: OPS.map((_, k) => (isCarrier(O.alg, k) ? 10 ** (OV.l[k] / 20) : OV.i[k])),
    norm: O.norm,
    dt: OV.dt,
    env: OV.env.map((e) => ({ ...e, sl: e.sl / 100 })),
  };
}

/* ---------- オペレータと音色の例 ---------- */
const { syncOp, toneSel, presetNow, applyPreset } = initTone({ O, OV, alg, fb, changed, update });
toneSel.addEventListener('change', (e) => {
  const p = PRESETS.find((x) => x.v === toneSel.value);
  if (p) applyPreset(p);
  /* 選んだ音色をそのまま鳴らし続ける（曲の演奏中は、曲がその音色で鳴るので足さない） */
  if (e.isTrusted && !audio.latch && !playing())
    void audio.setLatch(true).then((ok) => {
      if (!ok) audio.latch = false;
      syncSnd(ok ? '' : NO_SOUND);
    });
});

/** 入力が変わったら: 音色を作り直し、波形とスペクトラムを計算して描く */
function update(): void {
  const p = patch();
  for (let k = 0; k < 4; k++) syncOp(k);
  const ng = normGain(p),
    nt = $('#w-norm');
  /* 隠す間も場所を残す（表示の行の高さを変えない） */
  nt.style.visibility = ng === 1 ? 'hidden' : '';
  txt('#w-norm b', `×${plain(ng, 3, true)}`);
  const svg = $('#alg-svg');
  svg.innerHTML = algSvg(O.alg, O.fb, notes(), p.a);
  svg.setAttribute('viewBox', `0 0 ${DW} ${algH(O.alg)}`);
  svg.setAttribute('aria-label', `${algText(O.alg)}。帰還量 ${FB_LABEL[O.fb]}`);
  OPS.forEach((n, k) => {
    $(`#env${n} path`).setAttribute('d', envPath(OV.env[k]));
  });
  toneSel.value = presetNow();
  calc(p);
  subst(p);
  audio.send(p, f0(), S.vel / 127);
  draw();
  live();
}

/* ---------- 図・演奏・MIDI ---------- */
const { notes, calc, draw, showView, subst, live, kick } = initView({ O, OV, KB, S, audio, patch, f0 });
const { syncKb, pick, syncSnd, light, shifted, showLine, playing } = initPlay({
  KB,
  S,
  audio,
  f0,
  update,
  kick,
  midiHeld,
});
initMidi({ audio, midiHeld, light, pick, shifted, kick });

/* ---------- 起動 ---------- */
syncKb();
/* 生成時に 1 回目の onChange で音量を送る */
new ParamGroup<Key>([VOL], (v) => audio.vol(v.vol));
new ParamGroup<'vel'>([VEL], (v, k) => {
  S.vel = v.vel;
  if (k) changed();
});
ready = true;
update();
showView();
void showLine();
