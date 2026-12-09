/**
 * FM 音源のページの音色の入力: オペレータの行（周波数比・強さ・デチューン・エンベロープ・波形）と、音色の例のそろえ。
 * 値は client.ts の持つ O・OV に書き、変わったら changed・update で知らせる
 */

import { ENV0, type Env, isCarrier, WAVES, waveIndex } from '@lib/acoustics/fm/synth';
import { same } from '@lib/num/eseries';
import { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { forget, store } from '@lib/ui/store';
import { ALG0, ampDef, ampPatch, detDef, envDef, I0, L0, OPS, type Op, ratioDef, SEGS, type Seg } from './params';
import { PRESETS, type Preset } from './presets';

/** 音色の入力が読み書きする状態（client.ts の持つもの） */
export interface ToneCtx {
  /** アルゴリズムと帰還量 */
  O: { alg: number; fb: number };
  /** オペレータの値（OP1〜OP4）: 波形・周波数比・変調指数・出力レベル（dB）・デチューン [Hz]・エンベロープ（S は %） */
  OV: { w: number[]; r: number[]; i: number[]; l: number[]; dt: number[]; env: Env[] };
  /** アルゴリズムと帰還量の選択肢 */
  alg: Choice<string>;
  fb: Choice<string>;
  /** 入力が変わったとき（生成の途中は描かない） */
  changed: () => void;
  /** 音色を作り直して描く */
  update: () => void;
}

export function initTone(ctx: ToneCtx) {
  const { O, OV, alg, fb, changed, update } = ctx;
  /* 周波数比（ブラウザに p:r1〜p:r4 として保存する） */
  const RG = new ParamGroup<string>(OPS.map(ratioDef), (v, k) => {
    OPS.forEach((n, i) => {
      OV.r[i] = v[`r${n}`];
    });
    if (k) changed();
  });
  /* 強さ: キャリアは出力レベル（p:l1〜p:l4 に保存）、モジュレータは変調指数（p:i1〜p:i4）。役割はアルゴリズムで変わる */
  const role = OPS.map((n) => isCarrier(ALG0, n - 1));
  /** 変調指数と出力レベルを保存する（既定値なら消す） */
  function keepAmp(i: number): void {
    for (const [key, v, v0] of [
      [`p:i${i + 1}`, OV.i[i], I0[i]],
      [`p:l${i + 1}`, OV.l[i], L0[i]],
    ] as const)
      if (same(v, v0)) forget(key);
      else store(key, v);
  }
  const AG = new ParamGroup<string>(
    OPS.map((n) => ampDef(n, role[n - 1])),
    (v, k) => {
      if (!k) return;
      const i = Number(k.slice(1)) - 1,
        x = v[k];
      if (isCarrier(O.alg, i)) OV.l[i] = x;
      else OV.i[i] = x;
      keepAmp(i);
      changed();
    },
    null,
    { save: false },
  );
  /* デチューン（p:d1〜p:d4） */
  const DG = new ParamGroup<string>(OPS.map(detDef), (v, k) => {
    OPS.forEach((n, i) => {
      OV.dt[i] = v[`d${n}`];
    });
    if (k) changed();
  });
  /* エンベロープ（p:ea1・p:ed1・p:es1・p:er1 … ） */
  const ENV_V0: Record<Seg, number> = { a: ENV0.ar, d: ENV0.dr, s: ENV0.sl * 100, r: ENV0.rr };
  const EG = new ParamGroup<string>(
    OPS.flatMap((n) => SEGS.map((g) => envDef(n, g, ENV_V0[g]))),
    (v, k) => {
      OPS.forEach((n, i) => {
        OV.env[i] = { ar: v[`ea${n}`], dr: v[`ed${n}`], sl: v[`es${n}`], rr: v[`er${n}`] };
      });
      if (k) changed();
    },
  );
  /** キャリアかモジュレータかで、強さの行を出力レベルか変調指数にする */
  function syncOp(k: number): void {
    const n = (k + 1) as Op,
      car = isCarrier(O.alg, k),
      v = car ? OV.l[k] : OV.i[k];
    txt(`#op${n}-role`, car ? 'キャリア' : 'モジュレータ');
    $(`#env${n} path`).classList.toggle('car', car);
    if (role[k] !== car) {
      role[k] = car;
      AG.update(`a${n}`, ampPatch(n, car));
    }
    if (!same(AG.get(`a${n}`), v)) AG.set(`a${n}`, v, { silent: true });
  }
  const WC = OPS.map((n, k) => {
    const wc = new Choice<string>($(`#p-w${n}`), (v) => {
      OV.w[k] = waveIndex(v);
      update();
    });
    OV.w[k] = waveIndex(wc.value);
    return wc;
  });

  /* ---------- 音色の例 ---------- */
  const toneSel = $<HTMLSelectElement>('#tone');
  /** 今の値がどの音色の例とそろうか（そろわなければ 'custom'） */
  function presetNow(): string {
    const hit = PRESETS.find(
      (p) =>
        p.alg === O.alg &&
        p.fb === O.fb &&
        p.ops.every(
          (o, k) =>
            o.w === OV.w[k] &&
            same(o.r, OV.r[k]) &&
            same(o.i, OV.i[k]) &&
            same(o.l, OV.l[k]) &&
            same(o.dt, OV.dt[k]) &&
            same(o.ar, OV.env[k].ar) &&
            same(o.dr, OV.env[k].dr) &&
            same(o.sl * 100, OV.env[k].sl) &&
            same(o.rr, OV.env[k].rr),
        ),
    );
    return hit?.v ?? 'custom';
  }
  /** 音色の例の値を入力の行にそろえる（保存も行ごとにする） */
  function applyPreset(p: Preset): void {
    O.alg = p.alg;
    alg.choose(String(p.alg));
    O.fb = p.fb;
    fb.choose(String(p.fb));
    p.ops.forEach((o, k) => {
      const n = k + 1;
      OV.w[k] = o.w;
      WC[k].choose(WAVES[o.w][0]);
      OV.r[k] = o.r;
      RG.set(`r${n}`, o.r, { silent: true });
      OV.i[k] = o.i;
      OV.l[k] = o.l;
      keepAmp(k);
      OV.dt[k] = o.dt;
      DG.set(`d${n}`, o.dt, { silent: true });
      OV.env[k] = { ar: o.ar, dr: o.dr, sl: o.sl * 100, rr: o.rr };
      const e = OV.env[k];
      for (const [g, v] of [
        ['a', e.ar],
        ['d', e.dr],
        ['s', e.sl],
        ['r', e.rr],
      ] as const)
        EG.set(`e${g}${n}`, v, { silent: true });
    });
    update();
  }

  return { syncOp, toneSel, presetNow, applyPreset };
}
