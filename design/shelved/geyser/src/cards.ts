/* 間欠泉のカードの図柄の案。線・ベタ塗り・コマ送りだけで描き、t = 0 が止まっているときの絵 */
import { ART, LOOP } from '../../../../src/lib/cards/card-art';

const r1 = (v: number) => Math.round(v * 10) / 10;
const P = (c: string, d: string) => (d ? `<path class="${c}" d="${d}"/>` : '');
const O = (x: number, y: number, r: number) => `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0Z`;
const FPS = 8;
const fr = (t: number, n: number) => Math.floor(t * FPS + 1e-9) % n;
const rnd = (k: number) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** 1 周のコマごとの噴出の高さ（0〜1）と段階。0: 噴出の盛り、12 コマで下がり、蒸気、静か、溢れ、噴き上がる */
const N1 = 48;
const JET: { h: number; ph: string }[] = [];
for (let k = 0; k < N1; k++) {
  let h = 0, ph = 'q';
  if (k < 10) { h = 1 - (k / 10) * 0.35; ph = 'e'; }
  else if (k < 14) { h = 0.65 - ((k - 10) / 4) * 0.6; ph = 'e'; }
  else if (k < 22) { h = 0; ph = 's'; }
  else if (k < 32) { h = 0; ph = 'q'; }
  else if (k < 40) { h = [0.06, 0.12, 0, 0.1, 0.16, 0.04, 0.2, 0.1][k - 32]; ph = 'o'; }
  else { h = [0.3, 0.55, 0.75, 0.88, 0.95, 1, 1, 1][k - 40]; ph = 'e'; }
  JET.push({ h, ph });
}
const LOOP1 = N1 / FPS;

/** 地表 gy から高さ h（px）の噴出の柱と落ちる水 */
function jet(x: number, gy: number, h: number, w0: number, k: number): string {
  if (h < 1) return '';
  const top = gy - h, wt = w0 * 1.8 + h * 0.08;
  let s = P('fb', `M${r1(x - w0)} ${gy}C${r1(x - w0)} ${r1(gy - h * 0.5)} ${r1(x - wt)} ${r1(top + 4)} ${r1(x - wt * 0.6)} ${r1(top)}Q${x} ${r1(top - 3)} ${r1(x + wt * 0.6)} ${r1(top)}C${r1(x + wt)} ${r1(top + 4)} ${r1(x + w0)} ${r1(gy - h * 0.5)} ${r1(x + w0)} ${gy}Z`);
  let dots = '';
  for (let i = 0; i < 8; i++) {
    const u = (rnd(i) + k * 0.12) % 1, side = i % 2 ? 1 : -1;
    dots += O(x + side * (wt * 0.7 + u * wt * 1.4), top + 3 + u * (h - 3), 1);
  }
  s += P('fb', dots);
  return s;
}
function puffs(x: number, gy: number, k: number, n = 3, big = 1): string {
  let d = '';
  for (let i = 0; i < n; i++) { const u = ((k * 0.15 + i / n) % 1); d += O(x + (rnd(i + 3) - 0.5) * 8 + u * 4, gy - 4 - u * 22 * big, 2 + u * 4 * big); }
  return P('c t', d);
}

/* 案 A 噴き上がる柱: 地表と湯の花の丘、噴出・蒸気・静か・溢れのくり返し */
function artA(t: number): string {
  const k = fr(t, N1), f = JET[k], gy = 41, x = 60;
  let s = P('c', `M4 ${gy}H116`) + P('c t', `M38 ${gy}Q50 ${gy - 4} ${x - 3} ${gy - 3}H${x + 3}Q70 ${gy - 4} 82 ${gy}`);
  s += jet(x, gy - 3, f.h * 36, 4.5, k);
  if (f.ph === 's') s += puffs(x, gy - 3, k, 4, 1);
  if (f.ph === 'q') s += puffs(x, gy - 3, k, 1, 0.4);
  // 目盛りの人（大きさの目安）
  s += P('c t', `M100 ${gy}V${gy - 4}M98 ${gy - 6}h4`) + P('fc', O(100, gy - 8, 1.2));
  return s;
}

/* 案 B 断面: 地下の導管に水が溜まり、泡が上がり、地表から噴き上がる */
function artB(t: number): string {
  const k = fr(t, N1), f = JET[k], gy = 17, x = 60;
  // 水位（導管の上端 gy、底 46）
  const lv = f.ph === 'e' ? gy + (1 - f.h) * 18 : f.ph === 's' ? 40 : f.ph === 'q' ? 40 - ((k - 22) / 10) * 23 : gy;
  const L = `M${x - 4} ${gy}V28H${x - 1.5}V31H${x - 9}V46H${x + 9}V31H${x + 1.5}V28H${x + 4}V${gy}`;
  let s = P('c', `M4 ${gy}H${x - 4}M${x + 4} ${gy}H116`) + P('c', L);
  // 中の水（ベタ塗り）
  const wpath = (y: number) => {
    const pts: string[] = [];
    const seg = [[gy, 28, 4], [28, 31, 1.5], [31, 46, 9]];
    for (const [a, b, w] of seg) { const top = Math.max(a, y); if (top < b) pts.push(`M${x - w} ${r1(top)}H${x + w}V${b}H${x - w}Z`); }
    return pts.join('');
  };
  s += P('fb', wpath(lv));
  // 泡
  if (f.ph === 'e' || f.ph === 'o') {
    let d = '';
    for (let i = 0; i < 6; i++) { const u = (rnd(i) + k * 0.2) % 1, yy = 45 - u * 13; d += O(x - 7 + rnd(i + 9) * 14, yy, 1.2); }
    s += P('fc', d);
  }
  s += jet(x, gy, f.h * 15, 4, k);
  if (f.ph === 's') s += puffs(x, gy, k, 3, 0.6);
  // 熱
  s += P('a t', `M${x - 4} 47.5q1 -1 0 -2M${x} 47.5q1 -1 0 -2M${x + 4} 47.5q1 -1 0 -2`);
  return s;
}

/* 案 C 沸点の図: 縦が深さ、横が温度。沸点の線（ch1）に水温の線（ch2）が近づき、触れると一気に下がる */
function artC(t: number): string {
  const N = 40, k = fr(t, N), x0 = 22, x1 = 104, y0 = 6, y1 = 44;
  const bc = (d: number) => 0.18 + 0.72 * Math.sqrt(d); // 沸点（深さ 0〜1 → 横 0〜1）
  // 水温の線: 0〜29 コマで近づき、30 コマで触れて 31〜39 で冷えた線に戻る。t = 0 は触れる直前
  const ph = (k + 26) % N, near = ph < 30 ? ph / 30 : 0;
  const tw = (d: number) => (ph < 30 ? 0.1 + (bc(d) - 0.1 - 0.05 * (1 - d)) * (0.45 + 0.55 * near) : 0.1 + 0.3 * d * ((ph - 30) / 10));
  let a = '', b = '';
  for (let i = 0; i <= 12; i++) { const d = i / 12, y = y0 + d * (y1 - y0); a += `${i ? 'L' : 'M'}${r1(x0 + bc(d) * (x1 - x0))} ${r1(y)}`; b += `${i ? 'L' : 'M'}${r1(x0 + tw(d) * (x1 - x0))} ${r1(y)}`; }
  let s = P('c t', `M${x0} ${y0}V${y1}H${x1}`) + P('a', a) + P('b', b);
  if (ph >= 27 && ph < 31) s += P('fa', O(x0 + bc(0.08) * (x1 - x0), y0 + 0.08 * (y1 - y0), 2.4));
  // 左に小さな導管
  s += P('c t', 'M8 6V44H14V6');
  const fill = ph < 30 ? 6 : 6 + ((ph - 30) / 10) * 0;
  s += P(ph < 30 ? 'fb' : 'fa', `M9 ${ph < 30 ? fill : 30}H13V43H9Z`);
  return s;
}

/* 案 D 記録: 水面の深さの線（ch1）と噴出の高さのバー（ch2）が右から左へ流れる */
function artD(t: number): string {
  const N = 64, k = fr(t, N), x0 = 4, x1 = 116, per = 28;
  let a = '', bars = '';
  for (let i = 0; i <= 56; i++) {
    const x = x0 + (i / 56) * (x1 - x0), p = (i + k + 11) % per;
    const lv = p < 2 ? 44 : p < 16 ? 44 - ((p - 2) / 14) * 16 : 28 - (p > 24 ? (p % 2) * 1.5 : 0);
    a += `${i ? 'L' : 'M'}${r1(x)} ${r1(lv)}`;
    if (p === 0 || p === 1) bars += `M${r1(x - 1)} 22h2.2V${p ? 6 : 4}h-2.2Z`;
  }
  return P('c t', `M${x0} 22H${x1}`) + P('fb', bars) + P('a', a);
}

/* 案 E 泡: 細い導管の中で、下の泡は上がり、上の冷たい水で縮んで消える。最後は口から溢れる */
function artE(t: number): string {
  const N = 40, k = fr(t, N), x = 60;
  const cold = Math.max(8, 30 - k * 0.7); // 冷たい層の下端が上へ下がっていく
  let s = P('c', `M${x - 7} 4V44H${x + 7}V4`) + P('c', 'M4 4H53M67 4H116');
  s += P('fb', `M${x - 6} 5H${x + 6}V${r1(cold)}H${x - 6}Z`) + P('fa', `M${x - 6} ${r1(cold)}H${x + 6}V43H${x - 6}Z`);
  let d = '';
  for (let i = 0; i < 9; i++) {
    const u = (rnd(i) + k * 0.06) % 1, y = 42 - u * 38, r = y > cold ? 1.2 + (42 - y) * 0.04 : Math.max(0, 2.2 - (cold - y) * 0.25);
    if (r > 0.3) d += O(x - 4 + rnd(i + 5) * 8, y, r);
  }
  s += P('c t', d);
  if (k > 30) s += P('b', `M${x - 6} 4Q${x - 10} 3 ${x - 14} 7M${x + 6} 4Q${x + 10} 3 ${x + 14} 7`);
  return s;
}

const CANDS = [
  { id: 'a', name: '案 A 噴き上がる柱', desc: '地表から水が噴き上がり、下がって蒸気だけになり、口から溢れてまた噴き上がります。右の小さな人は大きさの目安です。止めた絵は噴出の盛りです。', loop: LOOP1, art: artA },
  { id: 'b', name: '案 B 断面', desc: '地面の下の導管に水が溜まり、泡が上がって地表から噴き上がります。狭窄部と底の熱も描きます。', loop: LOOP1, art: artB },
  { id: 'c', name: '案 C 沸点の図', desc: '縦が深さ、横が温度です。水温の線が沸点の線へ近づき、触れた所で印が出て、冷えた線に戻ります。', loop: 40 / FPS, art: artC },
  { id: 'd', name: '案 D 記録', desc: '水面の線が溜まっては噴出で下がり、噴出の高さのバーがほぼ同じ間隔で流れます。', loop: 64 / FPS, art: artD },
  { id: 'e', name: '案 E 消える泡', desc: '底の熱い水の泡が上がり、上の冷たい水で縮んで消えます。冷たい層が薄くなると口から溢れます。', loop: 40 / FPS, art: artE },
];
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const NEI = [['mxd', 'マクスウェルの悪魔', '熱力学法則に反するとされた悪魔の破綻を再現します。'], ['gb', '変速機', 'CT125 の遠心クラッチと 4 段の変速機の動きを追います。'], ['bf', '分岐図', 'ロジスティック写像が周期倍分岐をくり返してカオスに至る様子を見ます。']] as const;
const DESC = '地下の水が沸騰して噴き上がるしくみを再現します。';
const svg = (id: string) => `<svg class="ic" viewBox="0 0 120 48" aria-hidden="true" data-c="${id}"></svg>`;
const unit = (id: string, title: string, d: string) => `<a class="unit" href="#" onclick="return false"><div class="scr">${svg(id)}</div><h3>${title}</h3><p>${d}</p></a>`;
$('#cands').innerHTML = CANDS.map((c) => `<div class="ca"><p class="ca-n">${c.name}</p>${unit(c.id, '間欠泉', DESC)}<p class="ca-d">${c.desc}</p></div>`).join('');
const sel = $('#sel');
sel.innerHTML = CANDS.map((c, i) => `<button type="button" data-v="${c.id}" aria-pressed="${i === 0}">${c.name.split(' ').slice(0, 2).join(' ')}</button>`).join('');
let cur = 'a';
const drawRow = () => { $('#row').innerHTML = unit(NEI[0][0], NEI[0][1], NEI[0][2]) + unit(cur, '間欠泉', DESC) + unit(NEI[1][0], NEI[1][1], NEI[1][2]) + unit(NEI[2][0], NEI[2][1], NEI[2][2]); };
drawRow();
sel.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  cur = b.dataset.v as string;
  for (const q of sel.querySelectorAll('button')) q.setAttribute('aria-pressed', String(q === b));
  drawRow(); paint(lastT);
});
let run = true, lastT = 0;
const mv = $('#mv');
mv.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  run = b.dataset.v === '1';
  for (const q of mv.querySelectorAll('button')) q.setAttribute('aria-pressed', String(q === b));
  if (!run) paint(0);
});
function paint(sec: number): void {
  for (const s of document.querySelectorAll<SVGElement>('svg[data-c]')) {
    const id = s.dataset.c as string, c = CANDS.find((q) => q.id === id), t = run ? sec : 0;
    s.innerHTML = c ? c.art(t % c.loop) : (ART[id]?.(t % (LOOP[id] ?? 4)) ?? '');
  }
}
let last = -1;
function loop(now: number): void {
  const sec = now / 1000;
  if (run && sec - last > 1 / 24) { last = sec; lastT = sec; paint(sec); }
  requestAnimationFrame(loop);
}
paint(0);
requestAnimationFrame(loop);
$('#rv-th').onclick = () => {
  const c = document.documentElement, dark = c.dataset.theme ? c.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  c.dataset.theme = dark ? 'light' : 'dark';
};
(globalThis as unknown as Record<string, unknown>).__c = { CANDS, paint, setRun: (v: boolean) => (run = v) };
