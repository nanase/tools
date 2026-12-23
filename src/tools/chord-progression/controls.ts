/**
 * バンドの枠と設定の行: メンバーのミュート・音色のメニュー・スタイル・拍子・テンポ・くり返し・メトロノーム、
 * MIDI ファイルを開いているときの操作の出し入れ
 */

import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { store } from '@lib/ui/store';
import { MEMBER_NAMES, MEMBERS, type MemberId } from './band';
import { type ArtId, preload, showArt } from './band-art';
import { changed } from './edit';
import { ICON } from './icons';
import { BPM } from './params';
import { clickGroup } from './play';
import { GTR_ORDER, type GtrId, KEYS_ORDER, type KeysId, type Meter, STYLE_NAMES, type StyleId } from './song';
import { audio, mplay, player, remember, S } from './state';
import { VOICES } from './theory';
import { draw, keyBtn, plistEl, renderParts, srcEl } from './view';

const bpmGroup = new ParamGroup<'bpm'>(
  [BPM],
  (v, k) => {
    if (!k || S.M) return;
    remember();
    S.song.bpm = v.bpm;
    changed();
  },
  null,
  { save: false },
);

/* ---------- バンド ---------- */
const memberSub: Record<MemberId, () => string> = {
  drums: () => STYLE_NAMES[S.song.style],
  bass: () => 'エレキベース',
  keys: () => VOICES[S.song.keys],
  gtr: () => VOICES[S.song.gtr],
  cho: () => '持続音',
};
/** 音色を選べるメンバーと、その選択肢 */
const VOICE_OPTS: Partial<Record<MemberId, readonly (KeysId | GtrId)[]>> = { keys: KEYS_ORDER, gtr: GTR_ORDER };
/** 押すとミュート・戻す */
function toggle(m: MemberId): void {
  S.on[m] = !S.on[m];
  store('on', S.on);
  syncBand();
  player.resync();
}
const artOf = (m: MemberId): ArtId => (m === 'keys' ? S.song.keys : m === 'gtr' ? S.song.gtr : m);
const bandEl = $('#cp-band'),
  memberEl = {} as Record<MemberId, HTMLButtonElement>,
  artEl = {} as Record<MemberId, HTMLElement>,
  /** メンバーの枠（鳴ったときに動かす） */
  cardEl = {} as Record<MemberId, HTMLElement>,
  /** 枠の下段: 鍵盤とギターは音色のボタン、ほかは文字 */
  subEl = {} as Record<MemberId, HTMLElement>,
  voiceBtn: Partial<Record<MemberId, HTMLButtonElement>> = {};
/* メンバーの枠: 上はミュートのボタン、水平線の下は今の音色。鍵盤とギターの下段は押すと音色のメニューを開く */
for (const m of MEMBERS) {
  const w = document.createElement('div'),
    b = document.createElement('button');
  w.className = 'cp-memw';
  b.type = 'button';
  b.className = 'cp-mem';
  b.dataset.m = m;
  b.addEventListener('click', () => toggle(m));
  b.innerHTML = `<i class="cp-inst" aria-hidden="true"></i><span>${MEMBER_NAMES[m]}</span>`;
  artEl[m] = b.firstElementChild as HTMLElement;
  w.appendChild(b);
  if (VOICE_OPTS[m]) {
    const v = document.createElement('button');
    v.type = 'button';
    v.className = 'cp-vb';
    v.setAttribute('aria-haspopup', 'menu');
    v.setAttribute('aria-expanded', 'false');
    v.addEventListener('click', () => (vmenuFor === m ? closeVoiceMenu() : openVoiceMenu(m)));
    voiceBtn[m] = v;
    subEl[m] = v;
  } else {
    subEl[m] = document.createElement('div');
    subEl[m].className = 'cp-msub';
  }
  w.appendChild(subEl[m]);
  bandEl.appendChild(w);
  memberEl[m] = b;
  cardEl[m] = w;
}
function syncBand(): void {
  for (const m of MEMBERS) {
    const b = memberEl[m];
    b.setAttribute('aria-pressed', String(S.on[m]));
    b.title = `${MEMBER_NAMES[m]}（押すと${S.on[m] ? 'ミュート' : '戻す'}）`;
    showArt(artEl[m], artOf(m));
    cardEl[m].classList.toggle('off', !S.on[m]);
    const v = voiceBtn[m],
      sub = memberSub[m]();
    if (v) {
      v.setAttribute('aria-label', `${MEMBER_NAMES[m]}の音色: ${sub}`);
      v.innerHTML = `<span>${sub.replace('ックギター', 'ック<br>ギター')}</span><svg viewBox="0 0 10 7" aria-hidden="true"><path d="M1 1.5L5 5.5L9 1.5"/></svg>`;
    } else subEl[m].textContent = sub;
  }
}
/* ---------- 音色のメニュー ---------- */
const vmenu = document.createElement('div');
vmenu.className = 'cp-vmenu';
vmenu.setAttribute('role', 'menu');
vmenu.hidden = true;
bandEl.appendChild(vmenu);
let vmenuFor: MemberId | null = null;
const curVoice = (m: MemberId): string => (m === 'keys' ? S.song.keys : S.song.gtr);
function openVoiceMenu(m: MemberId): void {
  const opts = VOICE_OPTS[m],
    btn = voiceBtn[m];
  if (!opts || !btn) return;
  closeVoiceMenu();
  preload(opts);
  vmenuFor = m;
  vmenu.setAttribute('aria-label', `${MEMBER_NAMES[m]}の音色`);
  vmenu.innerHTML = opts
    .map(
      (v) =>
        `<button type="button" role="menuitemradio" data-v="${v}" aria-checked="${v === curVoice(m)}">${ICON[v]}<span>${VOICES[v]}</span></button>`,
    )
    .join('');
  vmenu.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  /* ボタンの下に置き、バンドの枠からはみ出さないように左右を寄せる */
  const br = bandEl.getBoundingClientRect(),
    r = btn.getBoundingClientRect(),
    w = vmenu.offsetWidth;
  vmenu.style.top = `${r.bottom - br.top + 4}px`;
  vmenu.style.left = `${Math.max(0, Math.min(br.width - w, r.left - br.left + r.width / 2 - w / 2))}px`;
  (vmenu.querySelector<HTMLElement>('[aria-checked="true"]') ?? vmenu.querySelector<HTMLElement>('button'))?.focus();
}
function closeVoiceMenu(focus = false): void {
  if (!vmenuFor) return;
  const btn = voiceBtn[vmenuFor];
  vmenuFor = null;
  vmenu.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
  if (focus) btn?.focus();
}
vmenu.addEventListener('click', (ev) => {
  const it = (ev.target as Element).closest<HTMLElement>('[data-v]'),
    m = vmenuFor;
  if (!it || !m) return;
  const v = it.dataset.v ?? '';
  closeVoiceMenu(true);
  if (v === curVoice(m)) return;
  songSet(() => {
    if (m === 'keys') S.song.keys = v as KeysId;
    else S.song.gtr = v as GtrId;
  });
});
vmenu.addEventListener('keydown', (ev) => {
  const items = [...vmenu.querySelectorAll<HTMLElement>('[data-v]')],
    i = items.indexOf(document.activeElement as HTMLElement);
  if (ev.key === 'Escape') {
    ev.preventDefault();
    closeVoiceMenu(true);
  } else if (ev.key === 'Tab') closeVoiceMenu();
  else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  } else if (ev.key === 'Home' || ev.key === 'End') {
    ev.preventDefault();
    items[ev.key === 'Home' ? 0 : items.length - 1]?.focus();
  }
});
document.addEventListener('pointerdown', (ev) => {
  const t = ev.target as Element;
  if (vmenuFor && !vmenu.contains(t) && !t.closest('.cp-vb')) closeVoiceMenu();
});
player.onHit = mplay.onHit = (m, at) => {
  const now = audio.now() ?? 0;
  setTimeout(
    () => {
      const show = (on: boolean) => {
        cardEl[m].classList.toggle('hit', on);
      };
      show(true);
      setTimeout(() => show(false), 90);
    },
    Math.max(0, (at - now) * 1000),
  );
};
/* 曲ごとの選択肢（保存は曲と一緒にするので、選択肢としては保存しない） */
for (const id of ['#p-style', '#p-meter']) $(id).setAttribute('data-nosave', '');
const styleCh = new Choice<StyleId>($('#p-style'), (v) => songSet(() => (S.song.style = v)));
const meterCh = new Choice<string>($('#p-meter'), (v) => songSet(() => (S.song.meter = Number(v) as Meter)));
function songSet(fn: () => void): void {
  remember();
  fn();
  changed();
  syncBand();
}
const loopBtn = $<HTMLButtonElement>('#cp-loop');
export function syncLoop(): void {
  loopBtn.setAttribute('aria-pressed', String(S.loop));
  loopBtn.querySelector('.led')?.classList.toggle('on', S.loop);
}
loopBtn.addEventListener('click', () => {
  S.loop = !S.loop;
  store('loop', S.loop);
  syncLoop();
  draw();
});
const metBtn = $<HTMLButtonElement>('#cp-met');
export function syncMet(): void {
  metBtn.setAttribute('aria-pressed', String(S.met));
  metBtn.querySelector('.led')?.classList.toggle('on', S.met);
  clickGroup.setOff('clk', !S.met, 'メトロノームを止めている間は使いません');
}
metBtn.addEventListener('click', () => {
  S.met = !S.met;
  store('met', S.met);
  syncMet();
  player.resync();
  mplay.rebar();
});
/** 曲を入れ替えたあと、選択肢と数値の行を曲に合わせる */
export function syncControls(): void {
  styleCh.set(S.song.style);
  meterCh.set(String(S.song.meter));
  bpmGroup.set('bpm', S.song.bpm, { silent: true });
  syncBand();
}

/** MIDI ファイルを開いているか・原曲かバンドかで、操作の出し入れを合わせる */
export function syncMidi(): void {
  const on = !!S.M,
    orig = !!S.M && !S.M.band;
  $('#cp-page').classList.toggle('cp-midi', on);
  srcEl.hidden = !on;
  plistEl.hidden = !on;
  bandEl.hidden = orig;
  $('#p-style').hidden = orig;
  $('#hd-band').textContent = orig ? '演奏' : 'バンド';
  const chip = $<HTMLButtonElement>('#cp-midin');
  chip.hidden = !on;
  chip.textContent = S.M?.m.name ?? '';
  for (const b of srcEl.querySelectorAll<HTMLElement>('[data-v]'))
    b.setAttribute('aria-pressed', String((b.dataset.v === 'band') === !!S.M?.band));
  for (const el of document.querySelectorAll<HTMLElement>('.cp-lgM')) el.hidden = !on;
  for (const el of document.querySelectorAll<HTMLElement>('.cp-lgE')) el.hidden = on;
  keyBtn.classList.toggle('ro', on);
  keyBtn.title = on ? '推した調' : '曲の調';
  const sig = S.M?.m.smf.sig[0];
  bpmGroup.setOff('bpm', on, S.M ? `${Math.round(S.M.m.smf.bpm)}（MIDI ファイル）` : '');
  meterCh.setOff(on, S.M ? `${sig ? `${sig[1]}/${sig[2]}` : '4/4'}（MIDI ファイル）` : '');
  if (on) renderParts();
}
