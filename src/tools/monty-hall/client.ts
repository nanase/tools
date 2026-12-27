/** モンティ・ホール問題のページのエントリポイント: 条件（lab）→ 舞台・勝率・地図 */
import { initToolPage } from '@lib/page/tool-page';
import { Lab } from './lab';
import { mountMap } from './map';
import { mountRates } from './rates';
import { mountStage } from './stage';

initToolPage();
const lab = new Lab(),
  rates = mountRates(lab);
mountStage(lab, rates.take);
mountMap(lab);
lab.clear();
