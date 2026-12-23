import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { type Conditions, mountChart } from './chart';
import { mountEditor } from './editor';
import { limitName, N_MAX, PARAMS, type ParamKey, SPANS } from './params';
import { mountPickers } from './pickers';
import { init, onChange } from './state';
import { mountTable } from './table';

initToolPage();
init(['log', 'n', 'nlog', 'n2', '2n'], 'nlog');

let refresh = (): void => {};
const P = new ParamGroup<ParamKey>(PARAMS, (v, k) => {
  /* n は横軸の中に収める */
  if (k === 'nmax' && v.n > v.nmax) P.set('n', v.nmax, { silent: true });
  if (k === 'n' && v.n > v.nmax) P.set('nmax', SPANS.find((q) => q >= v.n) ?? N_MAX, { silent: true });
  refresh();
});
const axis = new Choice<'lin' | 'log'>($('#bo-axis'), () => refresh());
const get = (): Conditions => ({
  n: P.get('n'),
  span: P.get('nmax'),
  rate: Math.log10(P.get('rate')),
  limit: Math.log10(P.get('limit')),
  log: axis.value === 'log',
});

const chart = mountChart(get, (n) => P.set('n', n)),
  table = mountTable(get);
refresh = (): void => {
  setText($('#bo-lim'), limitName(P.get('limit')));
  table();
  chart();
};
mountPickers();
mountEditor();
onChange(chart);
refresh();
