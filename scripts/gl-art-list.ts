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
  /** 先にぼかす半径 [px]。画素の段が見える図の、線のぎざぎざを消す */
  blur?: number;
}
export const LINE: Line = { lo: 3, hi: 7, min: 50, pass: 4, keep: 7 };
/** 細かいものが多い図の拾い方。はっきりした輪郭だけにする */
const FEW = { lo: 7, hi: 16, keep: 14 };
/** 液晶に映す観覧車の写真の拾い方。空や建物の細かい線を消し、ゴンドラと支柱を残す */
const WHEEL = { lo: 4, hi: 30, min: 60, pass: 2, keep: 8 };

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
  /** 広い画面の絵で線を消す範囲 [左, 上, 右, 下]（0〜1）。図の上に重なる計器がある所 */
  erase?: [number, number, number, number][];
}

export const ARTS: Record<string, Art> = {
  autofocus: { msg: '#af-msg', sel: '#af-pic' },
  abs: {
    msg: '#ab-msg',
    erase: [
      [0, 0.72, 0.35, 1],
      [0.71, 0.61, 1, 1],
    ],
  },
  'ac-adapter': { msg: '#ac-msg' },
  'analog-tv': { msg: '#tv-msg' },
  'ballpoint-pen': { msg: '#pen-a-msg', line: { min: 90 } },
  'ballpoint-pen-knock': {
    msg: '#pen-b-msg',
    page: 'ballpoint-pen',
    js: "document.querySelector('#pen-scene [data-v=knock]').click()",
  },
  battery: { msg: '#bd-msg' },
  'box-muller': { msg: '.bm-msg' },
  capacitor: { msg: '.cpc-msg', line: { min: 14 } },
  'cassette-tape': { msg: '#cas-msg' },
  cd: { msg: '#cd-msg' },
  'circuit-laws': { msg: '#ohm-fail', line: { min: 14 } },
  'cosmic-velocity': { msg: '#uv-msg', sel: '#uv-gl,#uv-cv', line: { lo: 1.5, hi: 4, keep: 4, min: 50 } },
  diode: { msg: '#dio-msg', line: { min: 14 } },
  doppler: { msg: '#dop-msg' },
  'drum-kit': { msg: '#drm-msg' },
  elevator: { msg: '#ev-msg' },
  fet: { msg: '#fet-msg', line: { min: 14 } },
  'film-development': { msg: '#fi-msg', line: { ...FEW, min: 30 } },
  geyser: { msg: '#gy-msg' },
  gps: { msg: '#gps-msg' },
  halo: { msg: '#hv-msg', line: { lo: 1.5, hi: 4, keep: 4 } },
  'image-stabilizer': { msg: '#is-view .is-msg' },
  'image-stabilizer-photo': { msg: '#is-photo .is-msg', page: 'image-stabilizer', sel: '#is-ph' },
  'ir-remote': { msg: '#ir-msg' },
  jupiter: { msg: '#v-msg' },
  lcd: {
    msg: '#lcd-zoom-msg',
    js: "document.querySelector('#lcd-pic [data-v=wheel]').click()",
    after: 2500,
    line: WHEEL,
  },
  'lcd-layers': {
    msg: '#lcd-film-msg',
    page: 'lcd',
    js: "document.querySelector('#lcd-pic [data-v=wheel]').click();document.querySelector('#lcd-fig [data-v=film]').click()",
    after: 2500,
    line: WHEEL,
  },
  lens: { msg: '#lv-msg' },
  'level-crossing': { msg: '#lxg-msg', line: { ...FEW, min: 75 } },
  'light-bulb': { msg: '#lb-msg' },
  mandelbrot: { msg: '#mb-msg' },
  microphone: { msg: '#mph-msg' },
  'milky-way-center': {
    msg: '#mw-msg',
    sel: '#mw-fig canvas',
    js: "document.querySelector('[data-go=orbit]').click()",
    after: 5000,
    line: { min: 26 },
  },
  moon: { msg: '#v-msg', line: { lo: 1.5, hi: 4, keep: 4 } },
  mouse: { msg: '#mus-msg' },
  'movable-bridge': { msg: '#mvb-msg' },
  'music-box': { msg: '#mbx-msg' },
  'music-siren': { msg: '#msr-msg' },
  'music-siren-section': { msg: '#msr-cmsg', page: 'music-siren' },
  'normal-map': { msg: '#nm-msg', line: { lo: 4, hi: 10, keep: 10 } },
  oled: { msg: '#oel-msg', line: { ...FEW, min: 60 } },
  'piano-action': { msg: '#pa-msg' },
  polarization: { msg: '#pol-bench-msg', line: { min: 60 } },
  'polarization-view': { msg: '#pol-view-msg', page: 'polarization', line: { lo: 3, hi: 7, pass: 8, min: 90 } },
  'power-transmission': { msg: '#pwr-msg' },
  raytracing: { msg: '#st-msg', sel: '#st canvas' },
  record: { msg: '#rd-msg' },
  recorder: { msg: '#rc-stage .rc-msg' },
  resistor: { msg: '#rst-msg', line: { min: 14 } },
  'recorder-mouth': { msg: '#rc-zoom .rc-msg', page: 'recorder', line: { min: 60 } },
  'road-curve': { msg: '#rdc-msg' },
  'rolling-shutter': { msg: '#st-msg' },
  roundabout: { msg: '#rab-msg' },
  saturn: { msg: '#v-msg' },
  scales: { msg: '#wsc-msg' },
  shading: { msg: '#st-msg', sel: '.sh-four canvas' },
  shadow: { msg: '#shd-msg' },
  'signal-intersection': { msg: '#sig-msg', line: { ...FEW, min: 60 } },
  'sky-color': { msg: '#sky-msg', sel: '#sky-photo canvas' },
  'snow-crystal': { msg: '#sn-msg', line: FEW },
  'sounding-rocket': { msg: '#srk-msg' },
  speaker: { msg: '#spk-msg' },
  suikinkutsu: { msg: '#sk-msg' },
  'texture-filter': { msg: '#tf-msg', line: { lo: 5, hi: 12, blur: 3, min: 40 } },
  theremin: { msg: '#tmn-msg' },
  'train-signal': { msg: '#trs-msg', line: { ...FEW, lo: 6, min: 70 } },
  transistor: { msg: '#tst-msg', line: { min: 14 } },
  'tubular-bells': { msg: '#tbl-msg', line: { ...FEW, min: 60 } },
  xylophone: { msg: '#xy-msg' },
};
