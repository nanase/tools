/**
 * 写真と比べる: 写真を 1 枚選ぶと、撮影したときの光源の高度・画角・向きと、写真から見積もった結晶の組み合わせで
 * 空を計算し、写真の隣に並べる。描画は本体とは別の WebGL2 の画面で、パネルを開いている間だけ動かす
 */

import { GL_LOST, watchGL } from '@lib/gfx/context-loss';
import { $, esc } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { store, stored } from '@lib/ui/store';
import { skyNotice } from './notice';
import { PHOTOS, type Photo } from './photos';
import { HaloRenderer } from './render';

const BASE = import.meta.env.BASE_URL;
/** 写真の下の説明と出典 */
const metaOf = (p: Photo) => `${p.date}、${p.place}。${p.lens}。写っているハロ: ${p.halos.join('・')}`;
const attrOf = (p: Photo) =>
  `写真: ${esc(p.author)}「${esc(p.title)}」<a href="${esc(p.page)}" rel="noopener">Wikimedia Commons</a>、` +
  (p.licenseUrl ? `<a href="${esc(p.licenseUrl)}" rel="noopener">${esc(p.license)}</a>` : esc(p.license)) +
  '。縮小して掲載しています。';

/** sea は、地平線の下を海にするか。戻り値は、それが変わったときに呼ぶ描き直し */
export function initCompare(sea: () => boolean): () => void {
  const box = $('#phs'),
    det = box.closest('details');
  if (!det || !PHOTOS.length) return () => {};
  let cur = PHOTOS.find((p) => p.id === stored('photo')) ?? PHOTOS[0];
  box.innerHTML =
    `<div class="chips ph-pick" role="group" aria-label="写真">${PHOTOS.map(
      (p) => `<button type="button" class="chip" data-id="${p.id}" aria-pressed="${p === cur}">${esc(p.name)}</button>`,
    ).join('')}</div>` +
    '<div class="ph-pair edge"><figure><img id="ph-img" alt="" decoding="async"><figcaption id="ph-cap"></figcaption></figure>' +
    '<figure><div class="ph-sim"><canvas id="ph-sim" aria-label="同じ条件で計算した空"></canvas></div><figcaption id="ph-scap"></figcaption></figure></div>' +
    '<p class="ph-meta" id="ph-meta"></p><p class="ph-meta" id="ph-attr"></p>';
  /* 写真ごとに説明と出典の長さが違う。いちばん長いものの高さを取っておき、写真を替えても下を動かさない */
  reserveHeight($('#ph-meta'), PHOTOS.map(metaOf));
  reserveHeight($('#ph-attr'), PHOTOS.map(attrOf), { html: true });
  const cv = $<HTMLCanvasElement>('#ph-sim'),
    img = $<HTMLImageElement>('#ph-img');
  /* R は、シェーダの準備が終わってから渡す（それまでは光源や結晶を渡さず、描かない） */
  let R: HaloRenderer | null = null,
    raf = 0,
    target = 0,
    started = false,
    /** 計算した空を出せない理由。あるうちは、写真を替えても説明の行に出し続ける */
    note = '';
  const show = (p: Photo) => {
    cur = p;
    store('photo', p.id);
    for (const b of box.querySelectorAll<HTMLButtonElement>('.ph-pick button'))
      b.setAttribute('aria-pressed', String(b.dataset.id === p.id));
    img.src = `${BASE}photos/halo/${p.id}.jpg`;
    img.width = p.w;
    img.height = p.h;
    img.alt = `写真: ${p.halos.join('・')}`;
    $('#ph-cap').textContent = '写真';
    $('#ph-scap').textContent =
      note || `計算（${p.moon ? '月' : '太陽'}の高度 ${p.elev}°、結晶は写真から見積もった例）`;
    $('#ph-meta').textContent = metaOf(p);
    $('#ph-attr').innerHTML = attrOf(p);
    cv.style.aspectRatio = `${p.w} / ${p.h}`;
    feed();
  };
  /** 今の写真の光源と結晶を描画へ渡し、ためた光線をやり直す（準備が終わるまでは何もしない） */
  const feed = () => {
    if (!R) return;
    R.setSource({ elev: cur.elev, moon: cur.moon, age: 14.8 });
    R.setCrystals(cur.pops, 0);
    R.setCloud({ tau: cur.tau, rough: 0.63, hc: cur.hc });
    target = 1.5e8;
    kick();
  };
  const frame = () => {
    raf = 0;
    if (!R || !det.open || document.hidden) return;
    const w = cv.clientWidth,
      h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    if (R.rays < target) {
      R.traceRays(1 << 21);
      R.finish();
    }
    R.draw({ proj: cur.proj, fov: cur.fov, az: cur.az, alt: cur.alt, ev: cur.ev, only: false, sea: sea() });
    if (R.rays < target) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  box.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.ph-pick button');
    const p = b && PHOTOS.find((x) => x.id === b.dataset.id);
    if (p) show(p);
  });
  /** 計算した空を出せないとき、説明の行へ理由を出す（文言は本体の空の映像のメッセージに合わせる） */
  const say = (text: string) => {
    note = text;
    $('#ph-scap').textContent = note;
  };
  /* 文脈を失ったら、描くのをやめて理由を出す。本体の映像と同じく、戻ったあとの作り直しはせず読み込み直しを頼む。
     準備の途中に失ったときは、準備の失敗としても届く（同じ文言）。失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない */
  const glLoss = watchGL(
    cv,
    { lost: () => say(GL_LOST), text: say },
    {
      /* 説明の行へ出すだけで、隠すキャンバスも残す絵もない */
      kept: () => false,
      stop: () => {
        R = null;
        cancelAnimationFrame(raf);
        raf = 0;
      },
    },
  );
  const noGl = (e: unknown) => glLoss.fail(e, skyNotice(e, 'compare'));
  /** 初めて開いたときに 1 度だけ、描画を作ってシェーダの準備を始める。終わったら今の写真で描き始める */
  const start = () => {
    if (started) return;
    started = true;
    try {
      const r = new HaloRenderer(cv, 512);
      r.ready.then(() => {
        if (glLoss.lost) return;
        R = r;
        feed();
      }, noGl);
    } catch (e) {
      noGl(e);
    }
  };
  det.addEventListener('toggle', () => {
    if (!det.open) return;
    start();
    show(cur);
  });
  new ResizeObserver(() => kick()).observe(cv);
  show(cur);
  return kick;
}
