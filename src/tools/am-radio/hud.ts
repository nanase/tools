/** 景色の左上の数値の並び。値は readout.ts が決める */
import { $, setText } from '@lib/ui/dom';
import type { Readout } from './readout';
import { signed } from './text';

function put(id: string, text: string, warn = false): void {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('w', warn);
}

export function showReadout(r: Readout, fkHz: number): void {
  setText('#am-r-f', `${fkHz} kHz`);
  put('#am-r-e', r.E.toFixed(1));
  put('#am-r-c', signed(r.cnr), r.cnrWarn);
  put('#am-r-s', signed(r.Es, 1));
  put('#am-r-sw', r.sky, r.skyWarn);
  const none = r.du === Number.POSITIVE_INFINITY;
  put('#am-r-i', none ? '–' : signed(r.du), r.duWarn);
  $('#am-r-iu').style.visibility = none ? 'hidden' : 'visible';
  setText('#am-r-iw', r.duKind);
  put('#am-r-q', r.sinad === null ? '–' : signed(r.sinad), r.sinadWarn);
  put('#am-r-qw', r.grade ?? '', r.gradeWarn);
}
