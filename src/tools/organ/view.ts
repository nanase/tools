/**
 * オルガンのページの図: 管と鍵盤の図（押している鍵と、列の管の振動）・計算結果・音の波形。
 * 図の鍵と管を押す・離す操作を受ける（鳴らすのは play.ts へ渡す）
 */

import { WaveJobs } from '@lib/acoustics/wave-job';
import { WaveView } from '@lib/acoustics/wave-view';
import { noteName } from '@lib/music/note';
import { ampDb } from '@lib/num/db';
import { fmtR, plain, ro } from '@lib/num/format';
import { widthQuery } from '@lib/ui/breakpoints';
import type { Choice } from '@lib/ui/choice';
import { $, $$, setHtml as html, setText as txt } from '@lib/ui/dom';
import type { OrganAudio } from './audio';
import type { WindDesc } from './engine';
import { matOf } from './fig-pipe';
import { Keys, type Sounding } from './keys';
import { flueView, geoOf, pipeMsg, reedView, type Tuned } from './model';
import type { Div } from './score';
import { DIVS, divOf, type Stop, shownStop, stopOf } from './stops';
import { keyOf, splitKey } from './valves';
import type { Job } from './worker';

/** 図が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ViewCtx {
  S: { readonly last: { readonly stop: string; readonly key: number } };
  audio: OrganAudio;
  /** 入っているストップ */
  on: ReadonlySet<string>;
  /** 鍵盤ごとに選んだ、図に表示するストップ */
  chosen: Readonly<Record<Div, string>>;
  nowS: () => number;
  pipesOf: (id: string, k: number) => Tuned[] | null;
  sourcesOf: (d: Div) => Div[];
  /** レジストレーションの切り替えの途中か（図を描き直さない） */
  holding: () => boolean;
  chestOf: (s: Stop) => number;
  windDesc: () => WindDesc;
  press: (d: Div, k: number) => void;
  lift: (d: Div, k: number) => void;
  nv: Choice<'blur' | 'slow'>;
  ex: Choice<string>;
  sl: Choice<string>;
}

export function createView(c: ViewCtx) {
  const { S, audio, on, chosen, nowS, pipesOf, sourcesOf, holding, chestOf, windDesc, press, lift, nv, ex, sl } = c;

  /** 押している鍵の見た目（赤い鍵と、列の管の振動）。手と曲の音で同じ鍵を押していれば数える */
  const vis = new Map<string, number>();
  function show(d: Div, k: number, down: boolean, t: number): void {
    const key = keyOf(d, k),
      was = vis.get(key) ?? 0,
      c = Math.max(0, was + (down ? 1 : -1));
    if (c) vis.set(key, c);
    else vis.delete(key);
    if (c > 0 === was > 0) return;
    keys.setDown(d, k, c > 0);
    syncRanks(t);
  }
  /** 押している鍵の見た目をすべて消す */
  function clearShow(): void {
    vis.clear();
    keys.clear();
    for (const d of RANK_DIVS) vibrating[d].clear();
  }

  /* ---------- 図の管の列 ---------- */
  const RANK_DIVS = DIVS.map((d) => d.v);
  /** 列に描いているストップ */
  const shown: Record<Div, string> = { ...chosen };
  /** 列で振動を出している鍵 */
  const vibrating: Record<Div, Set<number>> = { I: new Set(), II: new Set(), P: new Set() };
  /** 列の管を描き直す（押している鍵の振動は syncRanks で出し直す） */
  function drawRank(d: Div): void {
    const id = shown[d],
      dv = divOf(d),
      geo = [];
    for (let k = dv.lo; k <= dv.hi; k++) geo.push((pipesOf(id, k) ?? []).map(geoOf));
    keys.setRank(d, geo, matOf(id));
    vibrating[d].clear();
  }
  /**
   * 図を今の状態に合わせる: 列に描くストップを決め直し、振動は押している鍵（カプラーでつないだ鍵盤の鍵も）のうち、
   * 入っているストップの管にだけ出す。t は振動を始める・止める時刻
   */
  function syncRanks(t = nowS()): void {
    if (holding()) return;
    for (const d of RANK_DIVS) {
      const id = shownStop(d, chosen[d], on);
      if (id !== shown[d]) {
        shown[d] = id;
        drawRank(d);
      }
      keys.setTitle(d, `${stopOf(id).name}・${divOf(d).name}${on.has(id) ? '' : '（ストップは切）'}`, !on.has(id));
      const want = new Set<number>();
      if (on.has(id))
        for (const k of vis.keys()) {
          const [src, key] = splitKey(k);
          if (sourcesOf(src).includes(d)) want.add(key);
        }
      const cur = vibrating[d];
      for (const k of cur)
        if (!want.has(k)) {
          keys.release(d, k, t);
          cur.delete(k);
        }
      for (const k of want)
        if (!cur.has(k)) {
          keys.set(d, k, soundingOf(id, k, t));
          cur.add(k);
        }
    }
    for (const b of drwBtns) {
      const id = b.dataset.v as string,
        d = stopOf(id).div,
        now = shown[d] === id && on.has(id);
      b.setAttribute('aria-pressed', String(chosen[d] === id));
      b.classList.toggle('now', now);
      if (now) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }
  const drwBtns = $$<HTMLButtonElement>('button.drw');

  /* ---------- 管と鍵盤 ---------- */
  const keys = new Keys($<SVGSVGElement>('#ppd'), {
    onKey: (d, k, down) => (down ? void press(d, k) : lift(d, k)),
    now: nowS,
  });
  keys.setMode(nv.value);
  keys.setExag(Number(ex.value));
  keys.setSlow(Number(sl.value));
  /* 狭い画面では管を短くする（ページの CSS の狭い画面と同じ幅） */
  {
    const narrow = widthQuery('--max-559');
    keys.setCompact(narrow.matches);
    narrow.addEventListener('change', (e) => keys.setCompact(e.matches));
  }
  function ppBar(): void {
    $('#sl-row').hidden = nv.value !== 'slow';
    txt('#pp-ex', `×${ex.value}`);
    txt('#pp-tm', nv.value === 'slow' ? `スロー 1/${sl.value}` : '実時間（残像）');
  }
  /** 鍵 k を押したときの、ストップ id の管の振動 */
  function soundingOf(id: string, k: number, t0: number): Sounding[] {
    return (pipesOf(id, k) ?? []).map((t, i) => ({
      slot: i,
      f: t.fMeas,
      amp: t.amp,
      ph: t.ph,
      t0,
      t1: Infinity,
      rise: Math.max(0.005, t.rise / 3),
    }));
  }

  /* ---------- 計算結果 ---------- */
  /** 計算結果の 1 項目。fixed は補足が変わらない文（折り返して全文を見せる） */
  const mrow = (dt: string, dd: string, sub = '', fixed = false) =>
    `<div class="m"><dt>${dt}</dt><dd><span>${dd}</span>${sub ? `<span class="m-sub sans${fixed ? ' static' : ''}">${sub}</span>` : ''}</dd></div>`;
  function results(): void {
    const { stop, key } = S.last,
      s = stopOf(stop),
      t = pipesOf(stop, key)?.[0];
    if (!t) {
      html('#res', '');
      return;
    }
    let h = `<div class="m m-main"><dt>鳴る高さ <i>f</i><sub>1</sub></dt><dd><span>${ro(t.fMeas, 'Hz', 5)}</span><span class="m-sub sans">${s.name}、鍵 ${noteName(key)}（目標 ${fmtR(t.f, 'Hz', 5)}）</span></dd></div>`;
    if (t.kind === 'flue') {
      const v = flueView(t, chestOf(s)),
        fl = v.s;
      h += mrow(
        '管の長さ <i>l</i>',
        ro(fl.l, 'm', 4),
        `内径 ${(fl.d * 1000).toFixed(1)} mm、${fl.stopped ? '閉管' : '開管'}`,
      );
      h += mrow('口の幅 <i>H</i>', ro(fl.H, 'm', 3), `カットアップ ${(fl.W * 1000).toFixed(2)} mm`);
      h += mrow('ジェットの厚さ <i>h</i>', ro(fl.h, 'm', 3), `唇のずれ ${(fl.y0 * 1e6).toFixed(0)} µm`);
      h += mrow('足の圧力', ro(v.pFoot, 'Pa', 3), `風箱の ${plain(fl.toe, 3, true)} 倍`);
      h += mrow('ジェットの速さ <i>U</i><sub>j</sub>', ro(v.Uj, 'm/s', 3));
      h += mrow('走行時間 <i>τ</i>', ro(v.tau, 's', 3), `周期の ${plain(v.tau * t.fMeas, 3, true)} 倍`);
      h += mrow(
        '<i>θ</i> = <i>U</i><sub>j</sub>/<i>fW</i>',
        plain(v.theta, 3, true),
        '大きすぎると上のモードへ跳びます',
        true,
      );
      h += mrow('口の端補正 <i>M</i>', ro(v.M, 'm', 3), `音響的な長さ ${fmtR(v.Lac, 'm', 4)}`);
    } else {
      const v = reedView(t),
        rd = v.s;
      h += mrow(
        '舌の固有振動数 <i>f</i><sub>r</sub>',
        ro(rd.fr, 'Hz', 4),
        `鳴る高さの ${plain(rd.fr / t.fMeas, 3, true)} 倍`,
      );
      h += mrow(
        '共鳴管の長さ <i>L</i>',
        ro(rd.L, 'm', 4),
        `${rd.bore === 'cone' ? '円錐' : '円筒'}、内径 ${(rd.d0 * 1000).toFixed(1)}–${(rd.d1 * 1000).toFixed(1)} mm`,
      );
      h += mrow('共鳴管の第 1 共鳴', ro(v.fRes, 'Hz', 4), `鳴る高さの ${plain(v.fRes / t.fMeas, 3, true)} 倍`);
      h += mrow('閉じる圧力 <i>p</i><sub>c</sub>', ro(v.pc, 'Pa', 3), `風箱の ${plain(v.pc / chestOf(s), 3, true)} 倍`);
      h += mrow(
        '先の開き <i>y</i><sub>0</sub>',
        ro(rd.y0, 'm', 3),
        `流れの幅 ${(rd.w * 1000).toFixed(1)} mm、Q ${rd.Q}`,
      );
    }
    h += mrow('立ち上がり', ro(t.rise, 's', 3), '定常の −3 dB まで', true);
    h += mrow('音圧（1 m 先）', ro(t.rms, 'Pa', 3), `${(ampDb(t.rms / 2e-5)).toFixed(1)} dB SPL`);
    h += mrow(
      '調律のずれ',
      `${plain(1200 * Math.log2(t.fMeas / t.f), 2, true)}<span class="u">セント</span>`,
      '調律のあとの残り',
    );
    html('#res', h);
    txt('#pp-note', `${s.name}  ${noteName(key)}  ${fmtR(t.fMeas, 'Hz', 4)}`);
  }

  /* ---------- 音の波形（Web Worker で計算） ---------- */
  const OUT_S = 2,
    NFFT = 32768;
  const wave = new WaveView({ nfft: NFFT, f1: () => pipesOf(S.last.stop, S.last.key)?.[0]?.fMeas ?? 0 });
  const waveJobs = new WaveJobs<Job>({
    view: wave,
    spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    job: (id) => {
      const p = pipesOf(S.last.stop, S.last.key);
      if (!p) return null;
      return { id, pipes: p.map((t) => pipeMsg(t, 0)), wind: windDesc(), fs: audio.fs, dur: OUT_S, offAt: 1.6 };
    },
    /* スペクトラムは定常の部分（0.6 s から） */
    seg: (y, fs) => {
      const s0 = Math.round(0.6 * fs);
      return y.subarray(s0, s0 + NFFT);
    },
  });
  const renderOut = () => waveJobs.render();

  return { keys, RANK_DIVS, shown, drawRank, syncRanks, show, clearShow, ppBar, results, wave, renderOut };
}
