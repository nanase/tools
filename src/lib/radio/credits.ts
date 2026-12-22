/** 音源の出典。ページの「音源の出典」に出す。加工の手順は src/tools/fm-radio/SOURCES.md */
import type { LicenseId } from '@lib/page/credits';
import type { TrackId } from './tracks';

export interface Credit {
  id: TrackId;
  title: string;
  /** だれの演奏・朗読か */
  by: string;
  /** 音源を置いているページと、その名前 */
  url: string;
  from: string;
  lic: LicenseId;
  /** 形式を変える前の加工 */
  edit: string;
}

const COMMONS = 'https://commons.wikimedia.org/wiki/File:';

export const CREDITS: readonly Credit[] = [
  {
    id: 'jazz',
    title: 'さくら（Sakura）',
    by: '米国空軍バンド エアメン・オブ・ノートの演奏（米国連邦政府の著作物）',
    url: `${COMMONS}Sakura_-_Airmen_of_Note_-_United_States_Air_Force_Band.mp3`,
    from: 'Wikimedia Commons',
    lic: 'pd',
    edit: '音量を 5 dB 下げました。',
  },
  {
    id: 'techno',
    title: 'High Technologic Beat Explosion',
    by: 'Loyalty Freak Music の曲',
    url: `${COMMONS}Loyalty_Freak_Music_-_02_-_High_Technologic_Beat_Explosion.ogg`,
    from: 'Wikimedia Commons',
    lic: 'cc0',
    edit: '加工はしていません。',
  },
  {
    id: 'piano',
    title: 'ゴルトベルク変奏曲 第 1 変奏',
    by: 'J. S. バッハの曲、Kimiko Ishizaka の演奏（Open Goldberg Variations）',
    url: `${COMMONS}Kimiko_Ishizaka_-_02_-_Variatio_1_a_1_Clav.ogg`,
    from: 'Wikimedia Commons',
    lic: 'cc0',
    edit: '加工はしていません。',
  },
  {
    id: 'voice',
    title: 'ごん狐 第 1 章',
    by: '新美南吉の作品、LibriVox の ekzemplaro の朗読',
    url: 'https://archive.org/details/gongitsune_um_librivox',
    from: 'Internet Archive',
    lic: 'cc0',
    edit: '前置きの 14 秒を省き、70 Hz より低い音を落としました。',
  },
];
