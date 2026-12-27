/**
 * 部品の見本ページ（src/gallery/）を動かす共通部分。各ページの script が呼ぶ。
 * - 保存した値を読まず、書かない（lib/ui/store.ts の noStore）。ほかのページの設定（settings:<パス>）にも触れない
 * - 配色はサイト全体の保存した値（theme）を読んで同じ配色で開くが、切り替えても保存しない（lib/page/site.ts の holdTheme）
 * - 部品と組の制御（Choice・Toggle・ParamGroup）を作り、状態は制御の set・note・setOff で付ける
 *   （部品の初めの状態は属性で決まるが、数値の欄の値と、無効・メッセージの形は制御が描く）
 * - ページの共通の動き（パネルの開閉・吹き出し・セグメントボタンの塗り）は initToolPage
 */
import { holdTheme } from '@lib/page/site';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $$ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import type { ParamDef } from '@lib/ui/param-def';
import { noStore } from '@lib/ui/store';
import { Toggle } from '@lib/ui/toggle';

export interface Gallery {
  /** 行の id（p-<k>）か群の id → Choice */
  choices: Map<string, Choice<string>>;
  params: ParamGroup | null;
}

/**
 * 見本のページを動かす。defs は ParamRow の行の定義、series は SeriesSwitch の要素。
 * ChoiceRow の行（.prow.chr）と、行の外のセグメントボタンの群（.seg[role=group]）はすべて Choice にし、
 * LED 付きの切り替え（.tg[aria-pressed]）はすべて Toggle にする
 */
export function initGallery(defs: readonly ParamDef[] = [], series: HTMLElement | null = null): Gallery {
  noStore();
  holdTheme();
  const choices = new Map<string, Choice<string>>();
  for (const root of $$<HTMLElement>('main .prow.chr, main .seg[role="group"]:not(.prow .seg)')) {
    if (!root.querySelector('button[data-v]')) continue;
    choices.set(root.id, new Choice<string>(root));
  }
  for (const b of $$<HTMLElement>('main button.tg[aria-pressed]')) new Toggle(b);
  const params = defs.length ? new ParamGroup(defs, () => undefined, series, { save: false }) : null;
  initToolPage();
  return { choices, params };
}

/** id の Choice。無ければ例外（見本の .astro と script の食い違い） */
export function choiceOf(g: Gallery, id: string): Choice<string> {
  const c = g.choices.get(id);
  if (!c) throw new Error(`見本に ${id} の選択肢がありません`);
  return c;
}
