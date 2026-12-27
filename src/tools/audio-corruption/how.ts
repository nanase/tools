/** 「しくみ」の図 6 枚。値を 24 個に減らした簡略モデル（toy.ts）のデータを端から読み、値ができていく様子を描く */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { alpha, type Ink, inks, SANS } from './paint';
import { type Cell, cells, harm, type Kind, LEN, M, MARK, read, TOP, type Toy } from './toy';

type G = CanvasRenderingContext2D;
const W = 220,
  H = 146,
  PAD = 8,
  /** データのマスの上の端と高さ、値の図の上の端と下の端 */
  CY = 20,
  CH = 15,
  Y1 = 60,
  Y0 = H - 9,
  VW = (W - PAD * 2) / LEN;
let ink: Ink;
const Y = (v: number): number => Y0 - (v / TOP) * (Y0 - Y1),
  X = (i: number): number => PAD + (i + 0.5) * VW;
/** 壊すマス */
const AT: Readonly<Record<Kind, number>> = { pcm: 18, adpcm: 10, mp3: 16 };

function curve(g: G, y: readonly (number | null)[], a: number, b: number): void {
  g.beginPath();
  for (let i = a; i < b; i++) {
    const q = Y(y[i] ?? 0);
    if (i === a) g.moveTo(X(i), q);
    else {
      const m = (X(i - 1) + X(i)) / 2;
      g.bezierCurveTo(m, Y(y[i - 1] ?? 0), m, q, X(i), q);
    }
  }
  g.stroke();
}
function fig(k: Kind, op: Toy): HowFig {
  const base: Cell[] = cells(k),
    good = read(k, base).y,
    c = harm(base, op, AT[k], k),
    r = read(k, c),
    n = base.length,
    cw = (W - PAD * 2) / n,
    first = Math.floor(AT[k] / (k === 'pcm' ? 2 : 1)),
    bad = (i: number): boolean => {
      if (op === 'del' && k !== 'mp3' && i >= first) return true;
      const v = r.y[i];
      return v === null || Math.abs(v - (good[i] ?? 0)) > 1.4;
    };
  return {
    dur: 5,
    draw(g, p) {
      const head = Math.min(1, p / 0.94) * n;
      let last = -1;
      for (let i = 0; i < LEN; i++) if (head >= r.when[i]) last = i;
      g.font = `600 10px ${SANS}`;
      g.textBaseline = 'alphabetic';
      g.fillStyle = ink.ink3;
      g.fillText('データ', PAD, 13);
      g.fillText('音', PAD + 4, 53);
      /* マス */
      c.forEach((q, i) => {
        g.fillStyle = q.hit
          ? ink.hit
          : q.v === MARK
            ? ink.ink
            : q.head
              ? ink.ink2
              : alpha(ink.ok, i < head ? 0.6 : 0.24);
        g.fillRect(PAD + i * cw + 0.4, CY - (q.hit ? 2 : 0), cw - 0.8, CH + (q.hit ? 4 : 0));
      });
      if (k === 'pcm') {
        g.fillStyle = ink.ink3;
        for (let i = 0; i < LEN; i++) g.fillRect(PAD + i * 2 * cw + 1, CY + CH + 3, cw * 2 - 2, 1);
      }
      /* 読むときの区切り */
      g.fillStyle = ink.ink3;
      for (const i of k === 'adpcm' ? [0, 8, 16] : k === 'mp3' ? [0, 6, 12, 18] : [])
        for (let y = CY + CH + 5; y < Y0; y += 5) g.fillRect(PAD + i * VW - 0.5, y, 1, 2.5);
      g.fillRect(PAD, Y0, W - PAD * 2, 1);
      /* 読んでいる所 */
      if (p < 1 && last >= 0 && head < n) {
        const [a, b] = r.used[last],
          x = k === 'mp3' ? PAD + (last - (last % M)) * VW : PAD + last * VW,
          e = x + (k === 'mp3' ? M : 1) * VW;
        g.fillStyle = alpha(bad(last) ? ink.bad : ink.ok, 0.22);
        g.beginPath();
        g.moveTo(PAD + a * cw, CY + CH);
        g.lineTo(PAD + b * cw, CY + CH);
        g.lineTo(e, Y1 - 4);
        g.lineTo(e, Y0);
        g.lineTo(x, Y0);
        g.lineTo(x, Y1 - 4);
        g.fill();
      }
      /* 元の値 */
      g.fillStyle = g.strokeStyle = alpha(ink.ink3, 0.75);
      g.lineWidth = 1.3;
      if (k === 'mp3') curve(g, good, 0, LEN);
      else for (let i = 0; i < LEN; i++) g.fillRect(PAD + i * VW + 0.6, Y(good[i] ?? 0) - 0.7, VW - 1.2, 1.4);
      for (let i = 0; i <= last; i++) {
        const v = r.y[i],
          x = PAD + i * VW;
        if (v === null) continue;
        const col = bad(i) ? ink.bad : ink.ok;
        if (k === 'pcm') {
          g.fillStyle = col;
          g.fillRect(x + 1, Y(v), VW - 2, Y0 - Y(v));
        } else if (k === 'adpcm') {
          g.fillStyle = col;
          const u = i % 8 ? Y(r.y[i - 1] ?? 0) : Y0;
          g.fillRect(x - (i % 8 ? 0.8 : -1), Math.min(u, Y(v)), i % 8 ? 1.6 : 2.6, Math.abs(u - Y(v)));
          g.fillRect(x, Y(v) - 1.5, VW, 3);
        }
      }
      if (k === 'mp3')
        for (let s = 0; s <= last; s += M) {
          g.strokeStyle = ink.ok;
          for (let i = s; i < s + M; i++) if (bad(i)) g.strokeStyle = ink.bad;
          g.lineWidth = 2.4;
          curve(g, r.y, s, Math.min(LEN, s + M + 1));
        }
    },
  };
}
export function mountHow(host: HTMLElement): void {
  mountHowAnim(
    host,
    (['val', 'del'] as const).flatMap((op) => (['pcm', 'adpcm', 'mp3'] as const).map((k) => fig(k, op))),
    {
      w: W,
      h: H,
      zoom: 1.4,
      prepare() {
        ink = inks();
      },
    },
  );
}
