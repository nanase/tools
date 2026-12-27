/**
 * 管と鍵盤の図の配置と絵。教会のオルガンの正面で、左右の塔にペダル、中央の下に第 1 手鍵盤、上に第 2 手鍵盤の管を立てる。
 * 実物の風箱と同じく C の側（全音ずつ）を左、C♯ の側を右に分ける。第 2 手鍵盤は低い管を中央に、ほかは外側に置く。
 * 短い管ほど足を長くする。管と鍵を見比べられるように、C と C♯ の管に音の名前を付ける
 */
import { keySpan } from '@lib/music/keyboard';
import { isBlack } from '@lib/music/note';
import { mulberry32 } from '@lib/num/rng';
import { frontPipe, gradY, type Mat, n1, n2, type Placed, pipeDefs } from './fig-pipe';
import type { PipeGeo } from './keys';
import { type Div, divOf } from './stops';

/** 鍵盤の段: 左右の端・上端・白鍵の長さ・黒鍵の長さ */
interface Row {
  div: Div;
  x0: number;
  x1: number;
  y: number;
  wh: number;
  bh: number;
}

/** 鍵の矩形 [x, y, 幅, 高さ]（白鍵を等しく並べる） */
export function keyRect(r: Row, key: number): [number, number, number, number] {
  const { lo, hi } = divOf(r.div),
    [x, w] = keySpan(lo, hi, key, r.x0, r.x1, r.div === 'P' ? 0.5 : 0.58);
  return [x, r.y, w, isBlack(key) ? r.bh : r.wh];
}

/** 木目の模様（横に流れる線） */
function grain(id: string, w: number, h: number, seed: number, n: number): string {
  const r = mulberry32(seed);
  let d = '';
  for (let i = 0; i < n; i++) {
    const y = r() * h,
      a = (r() - 0.5) * 3;
    d += `M0 ${n1(y)}C${n1(w * 0.3)} ${n1(y + a)} ${n1(w * 0.7)} ${n1(y - a)} ${w} ${n1(y)}`;
  }
  return `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><path class="og-cs-grain" d="${d}"/></pattern>`;
}

/** 正面の鍵: 手鍵盤は象牙と黒檀、ペダルは明るい木と濃い木 */
function keyArt(d: Div, key: number, [x, y, w, h]: [number, number, number, number]): string {
  const p = d === 'P' ? ' og-ped' : '';
  if (isBlack(key))
    return (
      `<rect class="og-kf b${p}" x="${n2(x)}" y="${n1(y)}" width="${n2(w)}" height="${n1(h)}" rx="1.6"/>` +
      `<rect class="og-kf-hi${p}" x="${n2(x + w * 0.16)}" y="${n1(y)}" width="${n2(w * 0.68)}" height="${n1(h - 4.5)}" rx="1.2"/>`
    );
  const g = d === 'P' ? 1.1 : 0.4,
    rx = d === 'P' ? 4 : 1.6;
  return (
    `<path class="og-kf w${p}" d="M${n2(x + g)} ${n1(y)}H${n2(x + w - g)}V${n1(y + h - rx)}q0 ${rx} ${-rx} ${rx}H${n2(x + g + rx)}q${-rx} 0 ${-rx} ${-rx}Z"/>` +
    `<rect class="og-kf-lo${p}" x="${n2(x + g + 1)}" y="${n1(y + h - 3.2)}" width="${n2(w - 2 * g - 2)}" height="2.2" rx="1"/>`
  );
}

export type Scene = ReturnType<typeof sceneOf>;

const W = 1040,
  X0 = 46,
  X1 = 994,
  MID = W / 2;

/** 図の場面。compact は狭い画面向け */
export function sceneOf(compact: boolean) {
  const k = compact ? 0.6 : 1,
    rail = 20,
    len = { P: 316 * k, I: 178 * k, II: 128 * k },
    foot = { P: 30 * k, I: 24 * k, II: 20 * k },
    /** 短い管の足を伸ばす割合 */
    ext = { P: 0.22, I: 0.3, II: 0.18 },
    crown = 30,
    b2 = crown + 22 + len.II + foot.II,
    b1 = b2 + rail + 14 + len.I + foot.I,
    base: Record<Div, number> = { II: b2, I: b1, P: b1 },
    /**
     * 管を並べる範囲 [左, 右]。ペダルは左右の塔に分ける。狭い画面では中央へ寄せて、開いたときに見える所
     * （幅 412 px で 318〜722）に 2 つの手鍵盤の管を収める
     */
    TL = compact ? ([118, 306] as const) : ([16, 204] as const),
    CI = compact ? ([322, W - 322] as const) : ([220, W - 220] as const),
    CII = compact ? ([336, W - 336] as const) : ([276, W - 276] as const),
    /** 狭い画面では左端のラベルが見えないので、鍵盤の上に名前を書く */
    cap = compact ? 13 : 0,
    /** ペダルのラベル。狭い画面では、長い名前が第 1 手鍵盤のラベルに届かないように左へずらす */
    tagP = TL[0] + (compact ? -34 : 12),
    ky = b1 + rail + 13 + cap,
    row = (div: Div, y: number, wh: number, bh: number): Row => ({ div, x0: X0, x1: X1, y: ky + y, wh, bh }),
    rows = [row('II', 0, 54, 33), row('I', 61 + cap, 54, 33), row('P', 131 + 2 * cap, 58, 30)],
    H = rows[2].y + 58 + 12,
    tTop = b1 - foot.P - len.P - 27;
  return {
    w: W,
    h: H,
    rows,
    pipesEnd: b1 + rail,
    /** 管の列の名前の位置（左揃え） */
    title: (d: Div) => ({ x: d === 'P' ? tagP + 22 : MID - 108, y: base[d] + 14.4 }),
    /** ラベル（II・I・P）の中心: 管の列と鍵盤 */
    tag: (d: Div): { pipes: [number, number]; keys: [number, number] } => {
      const r = rows[['II', 'I', 'P'].indexOf(d)],
        y = base[d] + rail / 2;
      return { pipes: [d === 'P' ? tagP : MID - 130, y], keys: [22, r.y + r.wh / 2] };
    },
    /** 列の管を置く（鍵ごと） */
    place(d: Div, pipes: PipeGeo[][]): Placed[][] {
      const { lo } = divOf(d),
        all = pipes.flat(),
        sl = len[d] / Math.max(0.3, ...all.map((g) => g.l)),
        dm = Math.max(1e-3, ...all.map((g) => g.d)),
        half = d === 'P' ? TL[1] - TL[0] : (d === 'I' ? CI[1] - CI[0] : CII[1] - CII[0]) / 2,
        out: Placed[][] = pipes.map(() => []);
      /* 左右それぞれで、太さに比例した幅を割り当てて詰める */
      const side = [0, 1].map((s) =>
        pipes.map((ps, i) => ({ ps, i })).filter((q) => (q.i + lo) % 2 === s && q.ps.length),
      );
      const MIN = 0.16,
        cell = (ps: PipeGeo[]) => ps.reduce((a, g) => a + Math.max(MIN, g.d / dm), 0),
        /* 第 2 手鍵盤は、最も低い管を真ん中に置く */
        c0 = d === 'II' && side[0].length ? cell(side[0][0].ps) / 2 : 0,
        need = Math.max(...side.map((q, s) => q.reduce((a, { ps }) => a + cell(ps), s ? c0 : -c0)), 1e-3),
        unit = (half - 5) / need;
      side.forEach((q, s) => {
        let at = d === 'II' ? (s ? c0 : -c0) * unit : 2.5;
        for (const { ps, i } of q) {
          const lm = Math.max(...ps.map((g) => g.l)) * sl;
          for (const g of ps) {
            const c = Math.max(MIN, g.d / dm) * unit,
              u = at + c / 2,
              w = Math.max(1.5, Math.min(c * 0.93, (g.d / dm) * unit * 0.93)),
              l = g.l * sl,
              /* 第 2 手鍵盤は中央から外へ、ほかは外から中央へ低い順に並べる */
              x =
                d === 'II'
                  ? MID + (s ? u : -u)
                  : d === 'P'
                    ? s
                      ? W - TL[0] - u
                      : TL[0] + u
                    : s
                      ? CI[1] - u
                      : CI[0] + u;
            at += c;
            out[i].push({
              x,
              base: base[d],
              mouth: base[d] - foot[d] - (len[d] - lm) * ext[d],
              len: l,
              w,
              w0: g.kind === 'cone' ? Math.max(1.2, (w * (g.d0 ?? g.d / 8)) / g.d) : w,
              g,
            });
          }
        }
      });
      return out;
    },
    /** 管の列の絵と、C・C♯ の管の上の音の名前 */
    rank(d: Div, placed: Placed[][], mat: Mat): string {
      const { lo } = divOf(d);
      let names = '';
      /* 詰まった所は、隣の名前と重なる分を省く */
      const last = [-99, -99];
      placed.forEach((ps, i) => {
        const pc = (i + lo) % 12;
        if (pc > 1 || !ps.length) return;
        /* 高い隣の管に重ならないように、低い側へ少し寄せる。第 2 手鍵盤の C♯2 は、中央の C2 の名前も避ける */
        const low = (pc === 0) === (d !== 'II') ? 1 : -1,
          at = ps.reduce((a, p) => a + p.x, 0) / ps.length + low * (pc ? 3 : 1),
          x = d === 'II' && pc ? Math.max(at, MID + 16) : at;
        if (Math.abs(x - last[pc]) < (pc ? 18 : 13)) return;
        last[pc] = x;
        const y = Math.min(...ps.map((p) => p.mouth - p.len)) - (mat === 'wood' ? 9 : 4);
        names += `<text class="og-n" x="${n1(x)}" y="${n1(y)}" text-anchor="middle">${pc ? 'C♯' : 'C'}${Math.floor((i + lo) / 12) - 1}</text>`;
      });
      return `<g class="og-pp">${placed.flatMap((ps) => ps.map((p) => frontPipe(p, mat))).join('')}</g>${names}`;
    },
    /** 管の後ろの絵 */
    back(): string {
      let h = `<defs>${pipeDefs()}${gradY('og-cs-in', [
        [0, 'var(--in-t)'],
        [1, 'var(--in-b)'],
      ])}${gradY('og-cs-rail', [
        [0, 'var(--cs-h)'],
        [0.12, 'var(--cs-m)'],
        [0.85, 'var(--cs-m)'],
        [1, 'var(--cs-d)'],
      ])}${gradY('og-wl', [
        [0, 'var(--wl-t)'],
        [1, 'var(--wl-b)'],
      ])}${grain('og-cs-gr', 340, 60, 7, 16)}</defs>`;
      /* 石の壁 */
      h += `<rect class="og-wl" width="${W}" height="${b1}"/>`;
      let j = '';
      for (let y = 26, i = 0; y < b1; y += 34, i++) {
        j += `M0 ${n1(y)}H${W}`;
        for (let x = i % 2 ? 40 : 84; x < W; x += 88) j += `M${x} ${n1(y)}v34`;
      }
      h += `<path class="og-wl-l" d="${j}"/>`;
      /* 塔と中央の箱（まわりの木と暗い内側） */
      const box = (x0: number, x1: number, y0: number, y1: number, t = 7) =>
        `<rect class="og-cs-body" x="${x0 - t}" y="${n1(y0)}" width="${x1 - x0 + 2 * t}" height="${n1(y1 - y0)}"/>` +
        `<rect class="og-cs-in" x="${x0}" y="${n1(y0)}" width="${x1 - x0}" height="${n1(y1 - y0)}"/>`;
      h += box(CII[0], CII[1], crown, b2) + box(CI[0], CI[1], b2 + rail, b1);
      h += box(TL[0], TL[1], tTop, b1) + box(W - TL[1], W - TL[0], tTop, b1);
      return h;
    },
    /** 管の手前の絵 */
    front(): string {
      let h = '';
      const bar = (x: number, y: number, w: number, t: number) =>
        `<rect class="og-cs-rail" x="${x}" y="${n1(y)}" width="${w}" height="${t}"/><rect fill="url(#og-cs-gr)" x="${x}" y="${n1(y)}" width="${w}" height="${t}"/>`;
      /* 冠: 中央は三角の破風、塔は段の付いた軒 */
      h += `<path class="og-cs-veil" d="M${CII[0] - 16} ${crown}L${MID} 3L${CII[1] + 16} ${crown}Z"/><path class="og-cs-edge" d="M${CII[0] - 16} ${crown}L${MID} 3L${CII[1] + 16} ${crown}"/>`;
      h += bar(CII[0] - 16, crown - 1, CII[1] - CII[0] + 32, 9);
      for (const x of [TL[0], W - TL[1]]) {
        h += bar(x - 11, tTop - 12, TL[1] - TL[0] + 22, 8) + bar(x - 7, tTop - 4, TL[1] - TL[0] + 14, 8);
      }
      /* 第 2 手鍵盤の下の胴（第 1 手鍵盤の軒を兼ねる） */
      h += bar(CI[0] - 7, b2, CI[1] - CI[0] + 14, rail);
      /* 演奏台 */
      h += `<rect class="og-cs-body" y="${n1(b1)}" width="${W}" height="${n1(H - b1)}"/><rect fill="url(#og-cs-gr)" y="${n1(b1)}" width="${W}" height="${n1(H - b1)}"/>`;
      h += bar(0, b1, W, rail);
      for (const r of rows)
        h += `<rect class="og-cs-bed" x="${X0 - 3}" y="${n1(r.y - 4)}" width="${X1 - X0 + 6}" height="${r.wh + 7}" rx="2"/>`;
      if (cap)
        for (const r of rows)
          h += `<text class="og-cap" x="${MID}" y="${n1(r.y - 6.5)}" text-anchor="middle">${divOf(r.div).name}</text>`;
      return h;
    },
    /** 鍵 1 つの絵 */
    key: keyArt,
  };
}
