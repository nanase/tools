/**
 * ギターのページのコードのパネル: 根音と種類を選んでコードを押さえ、押さえ方を選ぶ・かき鳴らす。次によく続くコードを並べ、
 * キーでも選べる。曲の演奏中は、鳴っている弦の音からコードを推定して出す
 */

import type { BodyDesc } from '@lib/acoustics/guitar/engine';
import type { Guitar } from '@lib/acoustics/guitar/model';
import { tuningOf } from '@lib/acoustics/guitar/strings';
import type { Choice } from '@lib/ui/choice';
import { $, $$, esc, setText as txt } from '@lib/ui/dom';
import { store, stored } from '@lib/ui/store';
import type { GuitarAudio } from './audio';
import {
  CHORD_CODES,
  chordName,
  guessChord,
  NEXT_CODES,
  NEXT_KEYS,
  type Next,
  nextChords,
  QUALITIES,
  type Quality,
  qualityOf,
  ROOT_CODES,
  shapeText,
  type Voicing,
  voicings,
} from './chords';
import type { Neck } from './neck';

/** コードのパネルが読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ChordBoxCtx {
  S: { left: number[]; mute: boolean[] };
  /** モデル（設定を変えるたびに作り直す） */
  M: { readonly G: Guitar; readonly BD: BodyDesc };
  audio: GuitarAudio;
  neck: Neck;
  nowS: () => number;
  tun: Choice<string>;
  pluck: (si: number, fret: number | null, gain?: number) => void;
  lift: (si: number, f: number, mute: boolean) => void;
  /** 曲の演奏中か */
  playing: () => boolean;
}

export function createChordBox(c: ChordBoxCtx) {
  const { S, M, audio, neck, nowS, tun, pluck, lift, playing } = c;

  /** 押さえているコード: 根音・種類・押さえ方の候補と選んでいる番号（形は弦を押さえ直すと変わる） */
  let CH: { root: number; q: Quality; list: Voicing[]; i: number; f: number[] } | null = null;
  /** 最後に選んだ根音と種類（片方だけ選んだときに、もう片方に使う） */
  const chLast = { root: 0, q: QUALITIES[0] };
  const chdBox = $<HTMLDetailsElement>('details.a-chd'),
    chdSnd = $<HTMLButtonElement>('#chdSnd');
  /* 初めは入（押さえたら鳴る）。切ってあれば、保存した値を使う */
  chdSnd.setAttribute('aria-pressed', String(stored('chdSnd') !== false));
  chdSnd.addEventListener('click', () => {
    const on = chdSnd.getAttribute('aria-pressed') !== 'true';
    chdSnd.setAttribute('aria-pressed', String(on));
    store('chdSnd', on);
  });

  /** 次によく続くコードとして並べているもの（キー Z〜, の順） */
  let NX: Next[] = [];
  /** 曲の演奏中に、鳴っている音から推定したコード（押さえているコードがなく、3 本以上の弦が鳴っている間） */
  let EST: { root: number; q: Quality } | null = null;
  /** コードのパネルの表示を、押さえているコード（なければ演奏から推定したコード）に合わせる */
  function chordView(): void {
    const cur = CH ?? EST,
      /* 次によく続くコード: 根音の鍵は、その根音の最も重い種類の重みで色を付けて種類を添え、種類のボタンは同じ根音のままの重み */
      nx = cur ? nextChords(cur.root, cur.q) : [],
      byRoot = new Map<number, Next>();
    for (const x of nx) if (x.root !== cur?.root && !byRoot.has(x.root)) byRoot.set(x.root, x);
    for (const b of $$<HTMLElement>('.ck', $('#ckb'))) {
      const r = Number(b.dataset.v),
        x = byRoot.get(r),
        s = b.querySelector('.ck-s') as HTMLElement;
      b.setAttribute('aria-pressed', String(!!CH && r === CH.root));
      b.classList.toggle('est', !CH && !!EST && r === EST.root);
      b.style.setProperty('--w', x ? x.w.toFixed(2) : '0');
      if (s.textContent !== (x?.q.sfx ?? '')) s.textContent = x?.q.sfx ?? '';
    }
    for (const b of $$<HTMLElement>('.chip', $('#p-cq'))) {
      const x = nx.find((y) => y.root === cur?.root && y.q.v === b.dataset.v);
      b.setAttribute('aria-pressed', String(!!CH && b.dataset.v === CH.q.v));
      b.classList.toggle('est', !CH && !!EST && b.dataset.v === EST.q.v);
      b.style.setProperty('--w', x ? x.w.toFixed(2) : '0');
    }
    showNext(nx.slice(0, NEXT_KEYS.length));
    const n = CH?.list.length ?? 0,
      name = cur ? chordName(cur.root, cur.q) : '';
    $<HTMLButtonElement>('#cvPrev').disabled = !CH || CH.i <= 0;
    $<HTMLButtonElement>('#cvNext').disabled = !CH || CH.i >= n - 1;
    $<HTMLButtonElement>('#chdRel').disabled = !CH;
    txt('#cv-shape', CH && n ? shapeText(CH.f) : '—');
    txt(
      '#chd-name',
      CH
        ? n
          ? `${name}  ${CH.i + 1} / ${n}`
          : `${name}  押さえ方が見つかりません。`
        : EST
          ? `${name}（演奏から推定）`
          : '',
    );
    /* コードがない間も 1 行の高さを残す（出る・消えるで表示の行を動かさない） */
    $('#nk-chd').style.visibility = cur ? '' : 'hidden';
    txt('#nk-chd', CH && n ? `${name}  ${shapeText(CH.f)}` : EST && !CH ? `${name}（推定）` : name || ' ');
  }

  /** 次によく続くコードの行で、大きく出す候補の数（それより後は小さく） */
  const NEXT_BIG = 3;
  /**
   * 次によく続くコードを 1 行に並べる。行に入りきらない候補は外す（行の高さを変えない。キーは並んでいるものだけで使える）。
   * パネルを閉じている間は幅が測れないので、開いたときに並べ直す
   */
  function showNext(list: Next[]): void {
    const row = $('#cnx');
    row.innerHTML = list.length
      ? list
          .map((x, i) => {
            const nm = chordName(x.root, x.q);
            return `<button type="button" class="chip${i >= NEXT_BIG ? ' sm' : ''}" data-i="${i}" style="--w:${x.w.toFixed(2)}" aria-label="${esc(nm)}（キー ${NEXT_KEYS[i]}）">${esc(nm)}<span class="ky">${NEXT_KEYS[i]}</span></button>`;
          })
          .join('')
      : '<span class="cnx-e">コードを押さえると表示されます。</span>';
    NX = list;
    if (!chdBox.open || !list.length) return;
    const right = row.getBoundingClientRect().right,
      kids = [...row.children] as HTMLElement[];
    let k = kids.findIndex((c) => c.getBoundingClientRect().right > right + 0.5);
    if (k < 0) return;
    k = Math.max(1, k);
    for (const c of kids.slice(k)) c.remove();
    NX = list.slice(0, k);
  }
  chdBox.addEventListener('toggle', () => chdBox.open && chordView());
  {
    let rt: ReturnType<typeof setTimeout> | undefined;
    addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(chordView, 100);
    });
  }

  /** 推定に数える弦:弾いてから、第 1 部分音の振幅が初めの 1/10 より大きい間（指を離すまで） */
  const EST_FLOOR = 0.1;
  /** 曲の演奏中に、鳴っている弦の音からコードを推定して出す（変わったときだけ書き直す） */
  function estimate(): void {
    let next: typeof EST = null;
    if (playing() && !CH) {
      const t = nowS(),
        notes = tuningOf(tun.value).notes,
        on: number[] = [];
      for (let si = 0; si < 6; si++) {
        const s = neck.get(si);
        if (!s || t < s.t0 || t >= s.damp) continue;
        const { a, modes: m } = s.pl,
          dt = t - s.t0,
          a0 = Math.hypot(a[0], a[m.N]),
          at = Math.hypot(a[0] * Math.exp(-m.s[0] * dt), a[m.N] * Math.exp(-m.s[m.N] * dt));
        if (a0 > 0 && at > EST_FLOOR * a0) on.push(notes[si] + s.fret);
      }
      if (on.length >= 3) next = guessChord(on);
    }
    if (next?.root === EST?.root && next?.q === EST?.q) return;
    EST = next;
    chordView();
  }

  /** 押さえ方 i に変える（候補の範囲に丸める）。play なら、太い弦から順にかき鳴らす */
  function useVoicing(i: number, play: boolean): void {
    if (!CH) return;
    const v = CH.list[Math.max(0, Math.min(CH.list.length - 1, i))];
    if (!v) {
      chordView();
      return;
    }
    CH.i = CH.list.indexOf(v);
    CH.f = v.f.slice();
    v.f.forEach((f, si) => {
      const mute = f < 0,
        nf = mute ? 0 : f;
      lift(si, nf, mute);
      S.left[si] = nf;
      S.mute[si] = mute;
    });
    neck.setHold({ f: CH.f, barre: v.barre });
    chordView();
    if (play) strumChord();
  }

  /** コード（根音 root、種類 q）を押さえる。いつもの押さえ方（最も良いもの）にする */
  function setChord(root: number, q: Quality): void {
    chLast.root = root;
    chLast.q = q;
    const { list, best } = voicings(tuningOf(tun.value).notes, M.G.frets, root, q);
    CH = { root, q, list, i: best, f: [] };
    if (!list.length) {
      neck.setHold(null);
      chordView();
      return;
    }
    useVoicing(best, chdSnd.getAttribute('aria-pressed') === 'true');
  }

  /** 左手を弦から離して、コードの形をやめる（すべて開放弦にして、押さえていた弦の音を止める） */
  function releaseChord(): void {
    if (!CH) return;
    CH = null;
    for (let si = 0; si < 6; si++) {
      lift(si, 0, S.mute[si]);
      S.left[si] = 0;
      S.mute[si] = false;
    }
    neck.setHold(null);
    chordView();
  }

  /** 弦 si をフレット f で押さえ直した（コードの形を変える） */
  function holdFret(si: number, f: number): void {
    if (!CH || CH.f[si] === f) return;
    CH.f[si] = f;
    neck.setHold({ f: CH.f, barre: CH.list[CH.i]?.barre ?? false });
    chordView();
  }

  /** 調弦やフレットの数が変わったら、押さえているコードを求め直す（鳴らさない） */
  function chordRetune(): void {
    if (!CH) return;
    const { list, best } = voicings(tuningOf(tun.value).notes, M.G.frets, CH.root, CH.q);
    CH.list = list;
    if (list.length) useVoicing(best, false);
    else releaseChord();
  }

  /** 押さえているコードを、太い弦から順にかき鳴らす（鳴らさない弦は飛ばす） */
  const STRUM_MS = 14;
  function strumChord(): void {
    /* 弦はタイマから弾くので、音は押した操作の中で先に動かす */
    void audio.ready();
    let k = 0;
    for (let si = 5; si >= 0; si--) {
      if (S.mute[si]) continue;
      const s = si;
      setTimeout(() => void pluck(s, null, 1), STRUM_MS * k++);
    }
  }

  $('#ckb').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.ck');
    if (b) setChord(Number(b.dataset.v), CH?.q ?? chLast.q);
  });
  $('#cnx').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.chip');
    const x = b ? NX[Number(b.dataset.i)] : undefined;
    if (x) setChord(x.root, x.q);
  });
  $('#p-cq').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.chip');
    if (b) setChord(CH?.root ?? chLast.root, qualityOf(b.dataset.v ?? ''));
  });
  $('#cvPrev').addEventListener(
    'click',
    () => CH && useVoicing(CH.i - 1, chdSnd.getAttribute('aria-pressed') === 'true'),
  );
  $('#cvNext').addEventListener(
    'click',
    () => CH && useVoicing(CH.i + 1, chdSnd.getAttribute('aria-pressed') === 'true'),
  );
  $('#chdRel').addEventListener('click', releaseChord);

  /*
   * コードのパネルを開いている間は、キーでコードを選ぶ（入力欄・指板の図で使うキーは除く）。
   * 押し続けたときの繰り返しは無視する（「コードを鳴らす」で何度も鳴らさない）
   */
  document.addEventListener('keydown', (e) => {
    if (!chdBox.open || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, select, textarea, [contenteditable]')) return;
    const play = chdSnd.getAttribute('aria-pressed') === 'true',
      r = ROOT_CODES.indexOf(e.code),
      qi = CHORD_CODES.indexOf(e.code as (typeof CHORD_CODES)[number]),
      ni = NEXT_CODES.indexOf(e.code as (typeof NEXT_CODES)[number]),
      nx = ni >= 0 ? NX[ni] : undefined,
      arrow = (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !!CH;
    if (r < 0 && qi < 0 && !nx && !arrow && !(e.key === 'Escape' && CH)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (r >= 0) setChord(r, CH?.q ?? chLast.q);
    else if (qi >= 0) setChord(CH?.root ?? chLast.root, QUALITIES[qi]);
    else if (nx) setChord(nx.root, nx.q);
    else if (CH && e.key === 'ArrowUp') useVoicing(CH.i + 1, play);
    else if (CH && e.key === 'ArrowDown') useVoicing(CH.i - 1, play);
    else releaseChord();
  });

  return { chordRetune, releaseChord, holdFret, estimate };
}
