/** 図の色。明るい画面と暗い画面の色を組で持ち、図の中の <style> にして入れる */
import { palette } from '@lib/gfx/iso';

/** 面を塗り分ける材質。上・+X・+Y の面の 3 色。ステートマシンの場面の絵と同じ調子にそろえる */
const MAT: Record<string, readonly [string, string]> = {
  sw: ['#dfdbd1 #cfcabe #b7b0a2', '#3d4043 #34373a #2b2e31'],
  hg: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  w0: ['#f4ecd9 #eadfc6 #d3c6ab', '#4a4539 #37332a #2c2922'],
  w1: ['#e9efe2 #dbe4d3 #c3ceba', '#3d463d #2c342d #242a25'],
  w2: ['#e6edf2 #d6e0e8 #bdcad4', '#3c454d #2b333a #23292f'],
  wh: ['#ece9e2 #dedad0 #c6c1b5', '#484b4e #33363a #2a2d30'],
  fo: ['#d6b48a #b8946a #9c7a54', '#54463a #453a30 #382f27'],
  fh: ['#cfcbc1 #b5b0a5 #9a958a', '#44474a #37393c #2c2e30'],
  wd: ['#c9a57a #b38e63 #9a774f', '#6d5a46 #5a4a39 #493c2e'],
  wh2: ['#f7f7f4 #e2e2dd #c7c8c3', '#c3c6c4 #a9acab #8d908f'],
  mt: ['#eceef0 #d3d8dc #b8bfc5', '#a4abb0 #8b9298 #727980'],
  dk: ['#4b5055 #3c4145 #2f3337', '#33383c #282c30 #1e2124'],
  bl: ['#6196d6 #457bbb #346097', '#4d7aaf #3d6394 #304e77'],
  rd1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  yl: ['#f8da5e #ebc53c #cba522', '#c2a63f #a99031 #887326'],
  sd: ['#fbe9b4 #f3d98c #e2c06b', '#8a7a4c #7a6a3f #685a34'],
  lt: ['#fff3c4 #ffd75a #f5bf3a', '#fff0bd #ffd766 #f2bd46'],
  tc: ['#cf8a62 #b9734d #9c5e3d', '#8a5a42 #764a36 #613c2b'],
  cu: ['#e39a62 #cf7f47 #b06634', '#c27a48 #a9663a #8b522d'],
  sf: ['#7fa8b4 #668f9c #507683', '#4c6d78 #3e5b65 #324b54'],
  qt: ['#9cc0dc #7fa6c6 #658bab', '#4e6c84 #405a70 #344a5d'],
};
/** 1 色で塗る物 */
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#1f2a24'],
  rd: ['#72777c', '#2f3337'],
  sh: ['#5d6267', '#222528'],
  shf: ['#a98a62', '#3a3028'],
  shg: ['#bdb8ab', '#303336'],
  mk: ['#f3f3ed', '#a6abae'],
  jt: ['#cbc6ba', '#323538'],
  fj: ['#c5a277', '#4a3e33'],
  win: ['#bcd8e4', '#1d2c38'],
  ty: ['#26292c', '#0e1012'],
  tl: ['#b8372e', '#7c2a23'],
  pf: ['#fdfcf6', '#b7bbb8'],
  pf2: ['#eceae0', '#9ba09e'],
  ho: ['#22282d', '#0b0e10'],
  cur: ['#e8a48c', '#7a5145'],
  cur2: ['#d58d74', '#664238'],
  rug: ['#d98d6f', '#6e4737'],
  rug2: ['#eab79c', '#8a5e4b'],
  lf: ['#6ba45a', '#3e6641'],
  lf2: ['#4f8745', '#30523a'],
  b1: ['#d9574a', '#a84a40'],
  b2: ['#3f7fc4', '#35679e'],
  b3: ['#e3a53a', '#b08434'],
  b4: ['#4f9a6b', '#3e7a55'],
  b5: ['#8a6bb1', '#6b5389'],
  sk: ['#efc6a0', '#b8957a'],
  hr: ['#3b2b22', '#1d1714'],
  pn: ['#3d4552', '#566072'],
  hd: ['#f2f1ea', '#a9adab'],
  skb: ['#8fc7e6', '#79b1d1'],
  mta: ['#6ba45a', '#578a4b'],
  mtb: ['#4f8745', '#40703a'],
  sun: ['#ffd97a', '#f0c866'],
  lcd: ['#cfe0c8', '#9db69a'],
  lcdt: ['#1b2620', '#0e1510'],
  rod: ['#6b4a3a', '#3b2b25'],
  hot: ['#ff7a2c', '#ff8a3f'],
  wv: ['#3f9fd0', '#7cc6ea'],
};

/** 図の中の <style>。root は図を包む要素のセレクタ */
export const sceneCss = (root: string): string =>
  palette(root, MAT, ONE) +
  Object.keys(ONE)
    .map((k) => `${root} .${k}{fill:var(--${k});stroke:none}`)
    .join('');
