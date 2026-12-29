import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { showTalk } from './talk-view';
import { showVersions } from './versions';

initToolPage();
showTalk();
showVersions();
/* 見る目的が違うので、片方だけを表示する */
new Choice<'talk' | 'ver'>($('#htp-scene'), (v) => {
  $('#htp-talk').hidden = v !== 'talk';
  $('#htp-ver').hidden = v !== 'ver';
});
