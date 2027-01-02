import { BASE } from '../src/data/redirects';
/**
 * 音の出るページの場面（開いてから押すボタンと、測る秒数）。scripts/loudness.ts（ラウドネス）と
 * scripts/audio-golden.ts（音の出力の記録）が同じ場面を使う
 */

/**
 * ページを開いた人が最初にする操作と、測る秒数。click は押すボタンの CSS セレクタで、1 秒おきに順に押す。
 * play は止まっているときだけ押す再生ボタン。key は押したままにするキー（KeyboardEvent の code）。操作がなければ開いたまま測る。
 * keyAt はキーを送る要素の CSS セレクタ（省けば body。図の中だけでキーを聞くページ）。
 * ear は耳で聴いて目標からずらした量 [LU]。低い音が主のページは LUFS が耳より小さめに出る。
 * page は開くページ（省けば場面の名前）、js は開いたあと操作の前に流す式（Promise なら待つ）。
 * press は何もない所を、利用者の操作としてマウスで押す（スクリプトの click() は利用者の操作に数えないページの、最初の操作の代わり）
 */
export type Scene = {
  click?: string[];
  play?: string;
  key?: string;
  keyAt?: string;
  ear?: number;
  dur: number;
  page?: string;
  js?: string;
  press?: boolean;
};
export const SCENES: Record<string, Scene> = {};
const put = (pages: string[], s: Scene) => {
  for (const p of pages) SCENES[p] = s;
};
put(['piano', 'organ', 'guitar', 'violin', 'trumpet', 'fm-synth', 'electric-guitar', 'fm-synthesizer', 'recorder'], {
  click: ['#tp-pp'],
  dur: 30,
});
put(['piano-versions'], { page: 'piano/versions', click: ['#tp-pp'], dur: 30 });
put(['piano-action'], { click: ['#p-mode [data-v=steps]', '#tp-pp'], dur: 20 });
/* ヘッドレスでは開いたときに止まっていることがあるので、止まっていれば押す */
put(['sort', 'list-queue-stack', 'binary-heap', 'b-tree', 'red-black-tree', 'dictionary', 'expression-parsing'], {
  play: '#tp-pp',
  dur: 20,
});
put(['theremin'], { click: ['#tmn-demo'], dur: 25 });
put(['thunder'], { click: ['#th-pp'], dur: 25 });
put(['noise', 'doppler', 'reverb', 'temperament', 'bifurcation', 'biquad', 'fir', 'iir', 'pole-zero', 'jjy'], {
  click: ['#playBtn'],
  dur: 15,
});
/* エンジンはアイドリングと全開で 20 dB ほど違うので、スロットル 50 % で測る */
put(['engine'], { click: ['#runBtn'], key: 'Digit5', ear: 8, dur: 15 });
put(['transmission'], { click: ['#tm-snd', '#tm-auto'], ear: 8, dur: 40 });
put(['texture-filter'], { click: ['#tf-snd'], key: 'ArrowUp', keyAt: '#tf-cv', ear: 8, dur: 30 });
put(['shepard-tone'], { click: ['#sht-play'], dur: 20 });
put(['spatial-audio'], { click: ['#sa-play'], dur: 20 });
put(['pcm', 'mp3', 'adpcm'], { click: ['#ls-pp'], dur: 15 });
put(['wavelet-denoise'], { click: ['#ab-pp'], dur: 15 });
put(['sampling-theorem'], { click: ['#smp-pp'], dur: 15 });
put(['oversampling'], { click: ['#os-pp'], dur: 15 });
put(['vvvf'], { click: ['#vv-auto'], dur: 40 });
put(['chord-progression'], { click: ['#cp-pp'], dur: 30 });
put(['rhythm-machine'], { click: ['#rm-pp'], dur: 30 });
put(['waveform'], { click: ['#wf-pp'], dur: 20 });
put(['audio-corruption'], { click: ['#auc-play'], dur: 15 });
put(['cd'], { click: ['#cd-snd'], dur: 30 });
put(['speaker'], { click: ['#spk-on'], dur: 30 });
put(['capacitor'], { click: ['#cpc-scene [data-v="ci"]', '#cpc-demo [data-v="treble"]', '#cpc-snd'], dur: 20 });
/* つまみは初めに 60 % なので、100 % にして測る */
put(['resistor'], {
  js: "document.querySelector('#rst-scene [data-v=ci]').click(); document.querySelector('#rst-demo [data-v=volume]').click(); document.querySelector('#rst-rig .cb-pot')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))",
  click: ['#rst-snd'],
  dur: 20,
});
put(['microphone'], { click: ['#mph-on'], dur: 30 });
put(['game-sound'], { click: ['#tp-pp'], dur: 30 });
put(['fm-radio'], { click: ['#fr-pp'], dur: 30 });
put(['am-radio'], { click: ['#am-pp'], dur: 30 });
put(['record'], { click: ['#rd-play'], dur: 30 });
put(['cassette-tape'], { click: ['#cas-play'], dur: 30 });
put(['movable-bridge'], { click: ['#mvb-call'], dur: 14 });
put(['level-crossing'], { click: ['#lxg-snd', '#lxg-call'], dur: 40 });
put(['road-curve'], { click: ['#rdc-snd'], dur: 24 });
/* コード進行のページで MIDI ファイル（FMシンセサイザの同梱曲。開発サーバでだけ取れる）を開いて鳴らす */
const openMidi = (f: string, band: boolean) =>
  `(async () => { const r = await fetch('${BASE}src/tools/fm-synthesizer/songs/${f}'); if (!r.ok) throw new Error('${f} が取れません');
  const dt = new DataTransfer(); dt.items.add(new File([await r.arrayBuffer()], '${f}'));
  const inp = document.querySelector('#cp-midi'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
  await new Promise((ok) => setTimeout(ok, 800));${band ? " document.querySelector('#cp-src [data-v=band]').click();" : ''} return 1; })()`;
put(['chord-progression-midi'], {
  page: 'chord-progression',
  js: openMidi('fm-groove.mid', false),
  click: ['#cp-pp'],
  dur: 30,
});
put(['chord-progression-midi-band'], {
  page: 'chord-progression',
  js: openMidi('fm-groove.mid', true),
  click: ['#cp-pp'],
  dur: 30,
});
put(['chord-progression-midi-kv525'], {
  page: 'chord-progression',
  js: openMidi('kv525.mid', false),
  click: ['#cp-pp'],
  dur: 30,
});
/* 音は初めから入で、最初の操作で鳴り始める（「音」を押すと切れる）。操作は利用者のものでなければならない */
put(['pendulum-clock'], { press: true, dur: 15 });
/* 音は実際に近い速さでだけ鳴る。速さを変えてから、最初に戻して先頭から鳴らす。読み終えるまでに 5.4 秒かかる */
put(['floppy'], { click: ['#fd-snd', '#p-speed button[data-v="1"]', '#tp-home'], play: '#tp-pp', dur: 5 });
/* カウンタと分周: 図の中のスピーカー（SVG）を押す。速さは保存されるので、Home で 1/32768 にしてから 2 の e 乗まで上げる。
   ×64 で 12 段目（512 Hz の正弦波）、×1 で 13〜15 段目（変わり目の短い音） */
const ctPress = (e: number, ks: number[]) =>
  `(async () => { const sc = document.querySelector('#p-sp .sc'); sc.focus();
  const key = (k) => sc.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  key('Home'); for (let i = 0; i < ${e + 15}; i++) key('ArrowRight');
  await new Promise((ok) => setTimeout(ok, 500));
  for (const k of ${JSON.stringify(ks)}) document.querySelector('[data-snd="' + k + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return 1; })()`;
put(['counter'], { js: ctPress(6, [12]), dur: 15 });
put(['counter-tick'], { page: 'counter', js: ctPress(0, [13, 14, 15]), dur: 15 });
/* 音は初めから入で、最初の操作（図を押す）で鳴り始める。全体の大きさは 場面の通しで決めたので、既定の場面（押しボタン式信号機）だけでは小さめに出る */
put(['state-machine'], { click: ['#sm-sd'], dur: 30 });
put(['music-box'], { click: ['#mbx-pp'], dur: 30 });
put(['music-siren'], { click: ['#msr-pp'], dur: 30 });
put(['scales'], { click: ['#wsc-pp'], dur: 30 });
put(['sounding-rocket'], { click: ['#srk-go'], dur: 30 });
put(['suikinkutsu'], { click: ['#sk-snd'], dur: 30 });
/* 1 つのビートを 3 回ほど繰り返す長さ。叩いて鳴らす音は、ビートと同じ音量になる */
put(['drum-kit'], { click: ['#drm-play'], dur: 30 });
/* 静かに叩くジャズと、4 小節ごとのフィルを入れたビート。選ぶと鳴り始める */
for (const [k, auto] of [
  ['swing', 0],
  ['sixteen', 4],
] as const)
  put([`drum-kit-${k}`], {
    page: 'drum-kit',
    js: `(() => { document.querySelector('#p-auto [data-v="${auto}"]').click();
  const s = document.querySelector('#drm-beat'); s.value = '${k}'; s.dispatchEvent(new Event('change')); })()`,
    dur: 24,
  });
put(['tubular-bells'], { click: ['#tp-pp'], dur: 30 });
/* 楽器ごとに板も曲も違うので、4 つとも測る */
put(['xylophone'], { click: ['#tp-pp'], dur: 30 });
for (const k of ['marimba', 'glock', 'vibes'])
  put([`xylophone-${k}`], { page: 'xylophone', click: [`#xy-kind [data-v="${k}"]`, '#tp-pp'], dur: 30 });
/* 話す人とささやき声で、大きさが変わらないかを見る。設定は次の場面にも残るので、毎回選び直す */
put(['voice'], { click: ['#vo-play'], dur: 4 });
put(['voice-female'], { page: 'voice', click: ['#vo-who [data-v="f"]', '#vo-play'], dur: 4 });
put(['voice-child'], { page: 'voice', click: ['#vo-who [data-v="c"]', '#vo-play'], dur: 4 });
put(['voice-whisper'], { page: 'voice', click: ['#vo-who [data-v="m"]', '#vo-wh', '#vo-play'], dur: 4 });
put(['transistor'], { click: ['#tst-scene [data-v="ci"]', '#tst-demo [data-v="amp"]', '#tst-hear'], dur: 20 });
put(['fet'], { click: ['#fet-scene [data-v="ci"]', '#fet-demo [data-v="amp"]', '#fet-hear'], dur: 20 });
