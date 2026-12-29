/** ブラウザの中に表示する水族館のページ */
import { ANIMALS, animalBg, animalSvg } from './animals';
import type { Lang, Page } from './core';

const NAV: readonly [url: string, ja: string, en: string, pages: readonly Page[]][] = [
  ['/', 'トップ', 'Home', ['top']],
  ['/animals', 'いきもの', 'Animals', ['animals', 'jellyfish', '404']],
  ['/events', 'ショー', 'Shows', ['shows']],
  ['/member', '会員', 'Members', ['login', 'member']],
];
/** お知らせ。サーバで書き換えるたびに次へ進む */
const NEWS: readonly [ja: string, en: string][] = [
  ['ペンギンの散歩は 11 時からです。', 'The penguin walk starts at 11:00.'],
  ['ペンギンの散歩は 14 時からです。', 'The penguin walk starts at 14:00.'],
  ['きょうは夜 8 時まで開館します。', 'Open until 20:00 today.'],
  ['赤ちゃんアザラシを公開中です。', 'Meet our new baby seal.'],
];
/** 画像の場所。中の絵は届いた分だけ見せる */
const pic = (k: string, file = k): string =>
  `<div class="htp-s-i" data-img="/img/${file}.png"><div style="background:${animalBg(k)}">${animalSvg(k)}</div></div>`;

export function html(page: Page, lang: Lang, news: number): string {
  const T = (ja: string, en: string): string => (lang === 'ja' ? ja : en),
    two = (img: string, h: string, p: string): string =>
      `<div class="htp-s-two">${img}<div><h4>${h}</h4><p>${p}</p></div></div>`,
    error = (h: string, p: string): string =>
      `<div class="htp-s-err"><b>${page}</b><p>${h}${p && `<br>${p}`}</p></div>`,
    later = T('しばらくしてから再読み込みしてください', 'Please reload later'),
    body = (): string => {
      switch (page) {
        case 'top':
          return `<div class="htp-s-hero">${pic('penguin', 'top')}<p><small>${T('お知らせ', 'News')}</small>${T(...NEWS[news % NEWS.length])}</p></div>`;
        case 'animals': {
          const link = (url: string, img: string, name: string): string =>
              `<button type="button" class="htp-s-t" data-go="${url}"><span>${img}</span>${name}</button>`,
            tile = (k: string): string => {
              const a = ANIMALS.find((x) => x.k === k);
              return `<div class="htp-s-t"><span>${pic(k)}</span>${a ? T(a.nm, a.en) : ''}</div>`;
            };
          return `<div class="htp-s-g">${link('/animals/jellyfish', pic('jellyfish'), T('ミズクラゲ', 'Moon jellyfish'))}${link('/animals/sunfish', `<i>${T('準備中', 'Coming soon')}</i>`, T('マンボウ', 'Sunfish'))}${['clownfish', 'octopus', 'manta', 'seahorse'].map(tile).join('')}</div>`;
        }
        case 'jellyfish':
          return two(
            pic('jellyfish'),
            T('ミズクラゲ', 'Moon jellyfish'),
            T('大水槽の前で会えます。', 'Find it by the big tank.'),
          );
        case 'shows':
          return two(pic('dolphin'), T('イルカのショー', 'Dolphin show'), '11:00 / 13:30 / 15:30');
        case 'login':
          return `<div class="htp-s-form"><h4>${T('会員のログイン', 'Member login')}</h4><p><span>${T('名前', 'Name')}</span><i>umi</i></p><p><span>${T('パスワード', 'Password')}</span><i>••••</i></p><button type="button" class="htp-s-ok" data-post="/login">${T('ログイン', 'Log in')}</button></div>`;
        case 'member':
          return two(
            pic('penguin', 'card'),
            T('umi さんの会員証', 'Member card: umi'),
            T('来館スタンプ 7 個', '7 visit stamps'),
          );
        case '404':
          return error(T('ページが見つかりません', 'Page not found'), '');
        case '500':
          return error(T('サーバでエラーが起きました', 'Server error'), later);
        case '503':
          return error(T('ただいま混み合っています', 'Service unavailable'), later);
      }
    },
    nav =
      page === '500' || page === '503'
        ? ''
        : `<nav>${NAV.map(([url, ja, en, pages]) => `<button type="button" data-go="${url}"${pages.includes(page) ? ' aria-current="page"' : ''}>${T(ja, en)}</button>`).join('')}</nav>`;
  return `<header><b>${T('HTTP 水族館', 'HTTP Aquarium')}</b>${nav}</header>${body()}`;
}
/** HTML の一部が届いたときに、上から順に表示する部品 */
export const PARTS =
  'header,nav,.htp-s-hero,.htp-s-hero p,.htp-s-g>*,.htp-s-two,.htp-s-two>div>*,.htp-s-form>*,.htp-s-err>*';
