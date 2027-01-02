/** scripts/gl-art.ts が作る線画の一覧。名前は、ページのメッセージに付けた glArt の名前と同じにする */

/** 線の拾い方 */
export interface Line {
  /** 輪郭と数える色の変化の下限と、線の始まりになる変化 [Lab]。上げると線が減る */
  lo: number;
  hi: number;
  /** これより短い線を消す [px] */
  min: number;
  /** ぼかす回数と、輪郭として残す色の差の目安 [Lab]。上げると細かい模様が消える */
  pass: number;
  keep: number;
}
export const LINE: Line = { lo: 7, hi: 16, min: 26, pass: 4, keep: 14 };

export interface Art {
  /** 図の代わりに出すメッセージ。これが占める場所を絵にする */
  msg: string;
  /** ページの id。省くと名前と同じ */
  page?: string;
  /** 絵にするキャンバス。省くと、WebGL で描くキャンバスすべて */
  sel?: string;
  /** 撮る前にページの中で動かすもの。after は、その後に待つ時間 [ms] */
  js?: string;
  after?: number;
  /** ページを開いてから待つ時間 [ms] */
  wait?: number;
  theme?: 'light' | 'dark';
  line?: Partial<Line>;
  /** 狭い画面の絵だけの拾い方 */
  narrow?: Partial<Line>;
  /** 線を消す範囲 [左, 上, 右, 下]（0〜1） */
  erase?: [number, number, number, number][];
}

export const ARTS: Record<string, Art> = {
  autofocus: { msg: '#af-msg', sel: '#af-pic', line: { lo: 3, hi: 8, min: 40, keep: 7 } },
  abs: { msg: '#ab-msg' },
  'ac-adapter': { msg: '#ac-msg' },
  'analog-tv': { msg: '#tv-msg', line: { lo: 3, hi: 7, keep: 7 } },
  'ballpoint-pen': { msg: '#pen-a-msg' },
  'ballpoint-pen-knock': {
    msg: '#pen-b-msg',
    page: 'ballpoint-pen',
    js: "document.querySelector('#pen-scene [data-v=knock]').click()",
  },
  battery: { msg: '#bd-msg' },
  'box-muller': { msg: '.bm-msg', line: { lo: 3, hi: 7, keep: 7 } },
  capacitor: { msg: '.cpc-msg' },
  'cassette-tape': { msg: '#cas-msg' },
  cd: { msg: '#cd-msg', line: { lo: 3, hi: 7, keep: 7 } },
  'circuit-laws': { msg: '#ohm-fail' },
  'cosmic-velocity': { msg: '#uv-msg', sel: '#uv-gl,#uv-cv', line: { lo: 1.5, hi: 4, keep: 4, min: 50 } },
  diode: { msg: '#dio-msg' },
  doppler: { msg: '#dop-msg' },
  'drum-kit': { msg: '#drm-msg' },
  elevator: { msg: '#ev-msg', line: { lo: 3, hi: 7, keep: 7 } },
  'film-development': { msg: '#fi-msg' },
  geyser: { msg: '#gy-msg', line: { lo: 3, hi: 7, keep: 7 } },
  gps: { msg: '#gps-msg' },
  halo: { msg: '#hv-msg', line: { lo: 1.5, hi: 4, keep: 4 } },
  'image-stabilizer': { msg: '#is-view .is-msg' },
  'image-stabilizer-photo': { msg: '#is-photo .is-msg', page: 'image-stabilizer', sel: '#is-ph' },
  'ir-remote': { msg: '#ir-msg' },
  jupiter: { msg: '#v-msg', line: { lo: 3, hi: 7, keep: 7 } },
  lcd: { msg: '#lcd-zoom-msg', line: { lo: 10, hi: 24, min: 50, keep: 20 } },
  'lcd-layers': { msg: '#lcd-film-msg', page: 'lcd', js: "document.querySelector('#lcd-fig [data-v=film]').click()" },
  lens: { msg: '#lv-msg' },
  'level-crossing': { msg: '#lxg-msg', line: { min: 75 } },
  'light-bulb': { msg: '#lb-msg' },
  mandelbrot: { msg: '#mb-msg' },
  microphone: { msg: '#mph-msg', line: { lo: 3, hi: 7, keep: 7 } },
  'milky-way-center': { msg: '#mw-msg', line: { lo: 1.5, hi: 4, keep: 4, min: 44 } },
  moon: { msg: '#v-msg', line: { lo: 1.5, hi: 4, keep: 4 } },
  mouse: { msg: '#mus-msg' },
  'movable-bridge': { msg: '#mvb-msg' },
  'music-box': { msg: '#mbx-msg' },
  'music-siren': { msg: '#msr-msg' },
  'music-siren-section': { msg: '#msr-cmsg', page: 'music-siren' },
  'normal-map': { msg: '#nm-msg' },
  oled: { msg: '#oel-msg' },
  polarization: { msg: '#pol-bench-msg' },
  'polarization-view': { msg: '#pol-view-msg', page: 'polarization' },
  'power-transmission': { msg: '#pwr-msg' },
  raytracing: { msg: '#st-msg', sel: '#st canvas', line: { lo: 3, hi: 7, keep: 7 } },
  record: { msg: '#rd-msg' },
  recorder: { msg: '#rc-stage .rc-msg' },
  'recorder-mouth': { msg: '#rc-zoom .rc-msg', page: 'recorder' },
  'road-curve': { msg: '#rdc-msg' },
  'rolling-shutter': { msg: '#st-msg' },
  roundabout: { msg: '#rab-msg' },
  saturn: { msg: '#v-msg' },
  scales: { msg: '#wsc-msg' },
  shading: { msg: '#st-msg', sel: '.sh-four canvas' },
  shadow: { msg: '#shd-msg' },
  'signal-intersection': { msg: '#sig-msg', line: { min: 60 } },
  'sky-color': { msg: '#sky-msg', sel: '#sky-photo canvas', line: { lo: 3, hi: 7, keep: 7 } },
  'snow-crystal': { msg: '#sn-msg' },
  'sounding-rocket': { msg: '#srk-msg', line: { lo: 3, hi: 7, keep: 7 } },
  speaker: { msg: '#spk-msg', line: { lo: 3, hi: 7, keep: 7 } },
  suikinkutsu: { msg: '#sk-msg' },
  'texture-filter': { msg: '#tf-msg' },
  theremin: { msg: '#tmn-msg' },
  'train-signal': { msg: '#trs-msg', line: { lo: 6, hi: 18, min: 70 } },
  transistor: { msg: '#tst-msg' },
  'tubular-bells': { msg: '#tbl-msg' },
  xylophone: { msg: '#xy-msg' },
};
