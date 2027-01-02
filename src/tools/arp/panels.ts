/** 図の横の表示: 今のフレームの項目と、2 つのテーブル */
import { f1 } from '@lib/gfx/iso';
import { BCAST, type Frame, HOSTS, type Id, LAN, type Ports, type Table, type Tone, TTL, type World } from './core';

export const NAME: Readonly<Record<Tone, string>> = { req: 'ARP リクエスト', rep: 'ARP リプライ', data: 'データ' };

/** フレームがないときに行の高さだけを取るための値。画面には見せない */
const BLANK: Frame = { tone: 'req', dst: BCAST, src: '', spa: '', tpa: '' };
/** フレームの項目。all ですべての項目を出す */
export function frameRows(f: Frame | undefined, w: World, all: boolean): string {
  const { tone, dst, src, spa, tpa, tha } = f ?? BLANK,
    row = (k: string, v: string): string => `<dt>${k}</dt><dd>${v}</dd>`,
    mac = (m: string, none: string): string => {
      if (!m) return none;
      const id = LAN.find((i) => w.macOf(i) === m),
        who = m === BCAST ? '全員' : id && HOSTS[id].name;
      return who ? `${m}<small>${who}</small>` : m;
    },
    to = row('宛先 MAC', mac(dst, '次の中継先のアドレス')),
    from = row('送信元 MAC', mac(src, 'ルータのインターネット側のアドレス')),
    ip = row('送信元 IP', spa);
  /* リプライは、答えになる送信元のアドレスを先に見せる */
  const [main, rest] =
    tone === 'rep'
      ? [ip + from, to + row('ターゲット IP', tpa)]
      : [to + row(tone === 'req' ? '調べる IP' : '宛先 IP', tpa), from + ip];
  if (!all || !f) return main;
  return (
    main +
    rest +
    row('種類（EtherType）', tone === 'data' ? '0x0800（IPv4）' : '0x0806（ARP）') +
    (tone === 'data'
      ? ''
      : row('オペレーション', tone === 'req' ? '1（リクエスト）' : '2（リプライ）') + row('ターゲット MAC', tha ?? ''))
  );
}

const EMPTY = '<p class="arq-no">まだ登録がありません。</p>';
const line = (c: string, cells: readonly string[], more = ''): string =>
  `<div class="arq-r${c}">${cells.map((s) => `<span>${s}</span>`).join('')}${more}</div>`;
/** ARP テーブル。fresh は色を付ける行の IP アドレス */
export const arpTable = (t: Table, now: number, fresh?: string): string =>
  line(' arq-rh', ['IP アドレス', 'MAC アドレス', '残り時間']) +
  ([...t]
    .filter(([, r]) => r.exp > now)
    .map(([ip, r]) =>
      line(
        ip === fresh ? ' arq-on' : '',
        [ip, r.mac, `${Math.ceil(r.exp - now)} 秒`],
        `<u style="--p:${f1(((r.exp - now) / TTL) * 100)}%"></u>`,
      ),
    )
    .join('') || EMPTY);
/** 機器がつながるスイッチのポート番号 */
export const portOf = (id: Id): number => LAN.indexOf(id) + 1;
export const swTable = (t: Ports): string =>
  line(' arq-rs arq-rh', ['MAC アドレス', 'ポート番号']) +
  ([...t].map(([m, i]) => line(' arq-rs', [m, `${portOf(i)}（${HOSTS[i].name}）`])).join('') || EMPTY);
