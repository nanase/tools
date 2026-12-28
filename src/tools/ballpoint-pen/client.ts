/** ボールペンのページのエントリポイント。場面の切り替えと、操作のボタンをつなぐ */
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';
import type { BallKey, InkKey } from './ink';
import { KnockScene } from './knock';
import { WriteScene } from './write';

type Scene = 'write' | 'knock';

initToolPage();

let scene: Scene = 'write',
  seen = true;
const write = new WriteScene();
/** ノックの図は、初めて切り替えたときに用意する */
let knock: KnockScene | null = null;

const slow = new Toggle($('#pen-slow'), {
    onChange: (on) => {
      write.setSlow(on);
      knock?.setSlow(on);
    },
  }),
  cut = new Toggle($('#pen-cut'), { onChange: (on) => knock?.setCut(on) }),
  sound = new Toggle($('#pen-snd'), {
    onChange: (on) => {
      if (!knock) return;
      knock.sound.on = on;
      knock.sound.wake();
    },
  });

/** 見えている場面だけを動かす */
function sync(): void {
  if (scene === 'knock' && !knock) {
    knock = new KnockScene();
    knock.setSlow(slow.on);
    knock.setCut(cut.on);
    knock.sound.on = sound.on;
  }
  write.show(seen && scene === 'write');
  knock?.show(seen && scene === 'knock');
  for (const el of $$('[data-scene]')) el.toggleAttribute('data-off', el.dataset.scene !== scene);
}
new Choice<Scene>($('#pen-scene'), (v) => {
  scene = v;
  sync();
});
new IntersectionObserver((es) => {
  seen = es.at(-1)?.isIntersecting ?? true;
  sync();
}).observe($('#pen-fig'));

new Choice<InkKey>($('#pen-ink'), (v) => write.setInk(v));
new Choice<BallKey>($('#pen-ball'), (v) => write.setBall(v));
new Choice<'down' | 'up'>($('#pen-face'), (v) => write.setUp(v === 'up'));
$('#pen-clear').addEventListener('click', () => write.clear());

/* ノックのボタン。押している間だけノック棒を押し込む */
{
  const btn = $<HTMLButtonElement>('#pen-knock');
  const press = (): void => {
      btn.toggleAttribute('data-down', true);
      knock?.press();
    },
    release = (): void => {
      if (!btn.hasAttribute('data-down')) return;
      btn.removeAttribute('data-down');
      knock?.release();
    },
    isKey = (e: KeyboardEvent): boolean => e.key === ' ' || e.key === 'Enter';
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    btn.setPointerCapture(e.pointerId);
    press();
  });
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  /* キーの操作から出る click は止め、押している間をここで扱う */
  btn.addEventListener('keydown', (e) => {
    if (!isKey(e)) return;
    e.preventDefault();
    if (!e.repeat) press();
  });
  btn.addEventListener('keyup', (e) => {
    if (!isKey(e)) return;
    e.preventDefault();
    release();
  });
  btn.addEventListener('blur', release);
  /* 読み上げソフトなどは click だけを送る（detail が 0）。1 回ノックする */
  btn.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    press();
    release();
  });
}
