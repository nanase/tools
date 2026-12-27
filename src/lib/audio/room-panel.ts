/**
 * 残響のパネル（components/RoomPanel.astro）の制御。部屋を選ぶと、残響時間・臨界距離などの値を表示し、
 * 部屋と聴く位置から作った残響の指示（ReverbSpec）を音へ渡す。
 * 聴く位置の行（ParamRow）はページの ParamGroup が持つので、値と無効の切り替えはコールバックで受ける
 */

import { ampDb } from '@lib/num/db';
import { minus, ro } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $, setHtml as html } from '@lib/ui/dom';
import { acoustics, type ReverbSpec, ROOM_OFF_NOTE, reverbSpec, roomOf } from './reverb';

export interface RoomOpts {
  /** 聴く位置 [m]（ページの ParamGroup の値） */
  dist: () => number;
  /** 聴く位置の行を、部屋なしのとき無効にして note を出す（有効なら note は空） */
  setOff: (off: boolean, note: string) => void;
  /** 音へ残響を渡す */
  setRoom: (spec: ReverbSpec) => void;
}

/**
 * 部屋の選択と値の表示を結ぶ。戻り値は、今の部屋と聴く位置で値の表示と音を更新する関数。
 * 聴く位置が変わったとき、音の準備ができたとき、ページの初めに呼ぶ
 */
export function bindRoom(o: RoomOpts): () => void {
  const room = new Choice<string>($('#p-room'), () => view());
  function view(): void {
    const r = roomOf(room.value),
      off = r.v === 'off',
      a = acoustics(r);
    o.setOff(off, off ? ROOM_OFF_NOTE : '');
    const dist = o.dist();
    html('#r-t', off ? '—' : ro(a.t60, 's', 3));
    html('#r-th', off ? '—' : ro(a.t60Hi, 's', 3));
    html('#r-rc', off ? '—' : ro(a.rc, 'm', 3));
    html('#r-dr', off ? '—' : `${minus(ampDb(dist / a.rc).toFixed(1))}<span class="u">dB</span>`);
    o.setRoom(reverbSpec(r, dist));
  }
  return view;
}
