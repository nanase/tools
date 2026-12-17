/**
 * しくみの工程（図は viewBox 0 0 200 100 の SVG の中身）。押すと動く部品には ss-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）。anim は動きの 1 周の秒数
 */
export const STEPS: readonly { h: string; svg: string; p: string; anim: number }[] = [
  {
    h: '視直径',
    svg: '<circle cx="24" cy="50" r="4" class="ea"/><path class="a ss-k-ray" pathLength="1" d="M28 48 L160 22"/><path class="a ss-k-ray" pathLength="1" d="M28 52 L160 78"/><circle cx="160" cy="50" r="28" class="ve"/><text class="ss-k-late" x="94" y="54" text-anchor="middle">角度</text>',
    p: '地球から惑星の両端を見たときの角度を視直径といいます。',
    anim: 3.5,
  },
  {
    h: '近いと大きい',
    svg: '<circle cx="40" cy="46" r="6" class="ve"/><circle cx="130" cy="46" r="32" class="ve ss-k-near"/><text x="40" y="76" text-anchor="middle">遠い</text><text class="ss-k-late" x="130" y="96" text-anchor="middle">近い</text>',
    p: '金星が地球に最も近いときの視直径は、最も遠いときの約 6 倍です。',
    anim: 4,
  },
  {
    h: '太陽の向きだけ光る',
    svg: '<circle cx="186" cy="50" r="8" class="sun"/><circle cx="110" cy="50" r="20" class="dk"/><path class="ve ss-k-lit" d="M110 30 A20 20 0 0 1 110 70 A9 20 0 0 0 110 30Z"/><circle cx="26" cy="50" r="5" class="ea"/><g class="ss-k-beam"><path class="a" d="M178 50 H138"/><path class="ah" d="M132 50 l8 -4 v8z"/></g>',
    p: '金星が地球に近づくほど、太陽に照らされた部分は細い三日月の形に見えます。',
    anim: 4,
  },
  {
    h: '太陽の近くは見えない',
    svg: '<circle cx="70" cy="50" r="30" class="lt ss-k-glow"/><circle cx="70" cy="50" r="10" class="sun"/><circle cx="90" cy="40" r="5" class="ve"/><circle cx="168" cy="50" r="6" class="ma"/><text class="ss-k-late" x="90" y="94" text-anchor="middle">見えない</text><text x="168" y="80" text-anchor="middle">見える</text>',
    p: '地球から見て太陽に近い惑星は、太陽の光に紛れて見えなくなります。',
    anim: 4,
  },
];
