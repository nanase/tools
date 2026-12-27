/**
 * 入力のパネルとモニタのパネル（InputPanel.astro・MonitorPanel.astro）の動作。
 * 入力の状態は AudioIn が持ち、ここは画面との受け渡しだけをする
 */

import { ampDbPlus } from '@lib/num/db';
import { fmt, minus } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { AudioIn, NB, type Src } from './capture';
import { type InKey, TF_PARAM, VOL_PARAM, volParam } from './params';
import { PERIODIC, type Wave } from './signal';

const tms = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const RUN_TITLE: Record<Src, string> = {
  mic: 'マイク入力の開始・停止',
  file: 'ファイルの再生・一時停止',
  test: 'テスト信号の開始・停止',
};
/** 開始のボタンの名前（入力元で決まり、押しても変えない） */
const RUN_LABEL: Record<Src, string> = { mic: 'マイク', file: '再生', test: '再生' };

export interface InputOpts {
  /** 高い標本化周波数のファイルを、描画用に元の周波数のまま持つ（AudioIn の raw） */
  fine?: boolean;
  /** モニタの音量の初期値 [dB]。MonitorPanel の vol と同じ値を渡す */
  vol?: number;
}

export interface InputUi {
  readonly a: AudioIn;
  /** 毎フレーム呼ぶ: レベルと再生位置。fresh は新しい音を受け取ったか */
  tick(fresh: boolean): void;
}

export function initInput(opt: InputOpts = {}): InputUi {
  const a = new AudioIn();
  a.fine = !!opt.fine;
  a.vol = opt.vol ?? VOL_PARAM.v;
  const pnl = $('.a-in');
  const ratio = document.getElementById('p-tr');

  const g = new ParamGroup<InKey>([TF_PARAM, volParam(a.vol)], (v, k) => {
    if (k === 'tf') {
      a.test = { ...a.test, f: v.tf };
      a.testChanged();
    } else if (k === 'vol') a.setVol(v.vol);
  });
  const src = new Choice<Src>($('#p-src'), (v) => a.setSrc(v));
  const tw = new Choice<Wave>($('#p-tw'), (v) => {
    a.test = { ...a.test, wave: v };
    a.testChanged();
    sync();
  });
  if (ratio) {
    new Choice<string>(ratio, (v) => {
      const [x, y] = v.split(':').map(Number);
      a.test = { ...a.test, ra: [x, y] };
      a.testChanged();
    });
    new Choice<string>($('#p-tph'), (v) => {
      a.test = { ...a.test, ph: Number(v) };
      a.testChanged();
    });
  }

  /** モニタを使えない状態（マイク）か。初めは使える状態から合わせる */
  let monOff = false;
  const snd = $<HTMLDetailsElement>('.a-snd');
  /* 畳んで開けなくしている間は、見出しを押しても開かない（開閉の動き（tool-page.ts）より先に止める） */
  snd.addEventListener(
    'click',
    (e) => {
      if (!snd.classList.contains('lock') || !(e.target as Element).closest('summary')) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  /* 使える間に閉じたら保存し、次に使える状態になったときも閉じておく（既定は開く） */
  snd.addEventListener('toggle', () => {
    if (monOff) return;
    if (snd.open) forget('o:hd-snd');
    else store('o:hd-snd', false);
  });
  /** パネルの表示を入力の状態に合わせる */
  function sync(): void {
    const s = a.src,
      on = s === 'mic' ? a.micOn : s === 'file' ? a.playing : a.run;
    src.set(s);
    const rb = $<HTMLButtonElement>('#runBtn');
    rb.disabled = s === 'file' && !a.buf;
    rb.setAttribute('aria-pressed', String(on));
    rb.title = RUN_TITLE[s];
    const lb = rb.lastChild;
    if (lb) lb.textContent = RUN_LABEL[s];
    txt('#in-msg', s === 'mic' ? a.micMsg : '');
    $('#in-tab').dataset.src = s;
    const fm = $('#m-file');
    fm.className = `msg${a.fileMsg ? ' er' : ''}`;
    const info = () =>
      a.buf
        ? `${a.file} · ${tms(a.buf.duration)} · ${fmt((a.raw ?? a.buf).sampleRate, 'Hz', 4)} · ${a.buf.numberOfChannels >= 2 ? 'ステレオ' : 'モノラル'}`
        : 'まだ選んでいません';
    txt('#m-file', a.loading ? '読み込み中…' : a.fileMsg || info());
    /* ファイルの行を出していない入力元では、読み込み中と失敗をパネルの上に出す */
    const note = s === 'file' ? '' : a.loading ? 'ファイルを読み込み中…' : a.fileUnseen ? a.fileMsg : '';
    $('#in-fileAway').className = `msg in-msg${!a.loading && a.fileUnseen ? ' er' : ''}`;
    txt('#in-fileAway', note);
    $<HTMLInputElement>('#seek').disabled = !a.buf;
    const test = s === 'test',
      per = PERIODIC.has(a.test.wave);
    tw.set(a.test.wave);
    $('#p-tf').hidden = !test || !per;
    if (ratio) ratio.hidden = $('#p-tph').hidden = !test || !per;
    /* モニタ: 入力元がマイクの間はパネルを閉じて開けないようにする。ほかの入力元に変えたら開く（閉じて保存していれば閉じたまま） */
    const mic = s === 'mic';
    if (mic !== monOff) {
      monOff = mic;
      snd.classList.toggle('lock', mic);
      $('summary', snd).setAttribute('aria-disabled', String(mic));
      snd.open = !mic && stored('o:hd-snd') !== false;
    }
    $('#monBtn').setAttribute('aria-pressed', String(a.monOn));
    g.note('vol', test && a.monOn && a.testMute ? 'この環境ではテスト信号を鳴らせません。' : '');
  }
  a.onChange = sync;

  $('#runBtn').addEventListener('click', () => a.toggle());
  $('#monBtn').addEventListener('click', () => a.setMon(!a.monOn));

  /* ファイル: 選ぶ・パネルへ落とす・再生位置 */
  const fin = $<HTMLInputElement>('#fileIn'),
    seek = $<HTMLInputElement>('#seek');
  let seeking = false;
  const open = (f: File | undefined) => {
    if (f) void a.open(f);
  };
  $('#fileBtn').addEventListener('click', () => fin.click());
  fin.addEventListener('change', () => {
    open(fin.files?.[0]);
    fin.value = '';
  });
  pnl.addEventListener('dragover', (e) => {
    e.preventDefault();
    pnl.classList.add('drop');
  });
  pnl.addEventListener('dragleave', (e) => {
    if (!pnl.contains(e.relatedTarget as Node | null)) pnl.classList.remove('drop');
  });
  pnl.addEventListener('drop', (e) => {
    e.preventDefault();
    pnl.classList.remove('drop');
    open(e.dataTransfer?.files[0]);
  });
  seek.addEventListener('input', () => {
    seeking = true;
  });
  seek.addEventListener('change', () => {
    seeking = false;
    if (a.buf) a.seek((+seek.value / 1000) * a.buf.duration);
  });

  /* レベル（直近 50 ms のピーク。下がるときはゆっくり）。1 本だけのパネル（チューナー）では CH1 と CH2 の大きいほう */
  const pk = [0, 0],
    mono = !document.getElementById('lv1');
  let epoch = a.epoch;
  function tick(fresh: boolean): void {
    if (epoch !== a.epoch) {
      epoch = a.epoch;
      pk.fill(0);
    }
    if (fresh) {
      const n = Math.min(NB, Math.round(a.fs * 0.05));
      [a.L, a.R].forEach((x, c) => {
        let m = 0;
        for (let i = NB - n; i < NB; i++) {
          const q = Math.abs(x[i]);
          if (q > m) m = q;
        }
        pk[c] = Math.max(m, pk[c] * 0.9);
      });
      if (mono) pk[0] = Math.max(pk[0], pk[1]);
    }
    for (const c of mono ? [0] : [0, 1]) {
      const d = ampDbPlus(pk[c], 1e-12),
        q = Math.max(0, Math.min(1, (d + 60) / 60)),
        bar = $(`#lv${c}`);
      bar.style.width = `${(q * 100).toFixed(1)}%`;
      bar.classList.toggle('hot', d > -3);
      txt(`#lt${c}`, pk[c] > 0 ? `${d < -99 ? '−∞' : minus(d.toFixed(1))} dBFS` : '—');
    }
    if (a.buf) {
      const p = a.pos;
      txt('#m-pos', `${tms(p)} / ${tms(a.buf.duration)}`);
      if (!seeking) {
        seek.value = String(Math.round((p / a.buf.duration) * 1000));
        seek.style.setProperty('--p', (p / a.buf.duration).toFixed(4));
      }
    }
  }

  sync();
  return { a, tick };
}
