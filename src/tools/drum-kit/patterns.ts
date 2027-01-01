/** ビートとフィルの譜面。書き方は score.ts */
import type { Beat, Fill, Rows } from './score';

const with2 = (a: Rows, b: Rows): Rows => ({ ...a, ...b });

/* ---------- ロック・ポップ ---------- */
const ROCK: Rows = {
  shut: '6.3. 6.3. 6.3. 6.3.',
  kick: '9... .... 6.9. ....',
  snare: '.... 9... .... 9...',
};
const GHOST = '.... 9..2 .... 9...';
const RIDE: Rows = {
  ride: '6.3. 6.3. 6.3. 6.3.',
  kick: '9..6 .... ..9. ....',
  snare: '.... 9... .... 9...',
};
const BELL = with2(RIDE, { ride: '..3. 6.3. ..3. 6.3.', cup: '6... .... 6... ....' });
const SIXTEEN: Rows = {
  shut: '6343 6343 6343 6343',
  kick: '9... ..6. ..9. ....',
  snare: '.... 9... .... 9...',
};
const SIXTEEN2 = with2(SIXTEEN, { kick: '9..6 ..6. ..9. ....', snare: '.... 9..2 .2.. 9...' });
const OPEN: Rows = {
  shut: '6333 63.3 6333 63..',
  open: '.... ..6. .... ..6.',
  kick: '9... ...6 .9.. ....',
  snare: '.... 9... .... 9...',
};
const HALF: Rows = {
  half: '8. 6. 8. 6.',
  kick: '9. .9 .. ..',
  snare: '.. .. 9. ..',
};
const TOMS: Rows = {
  half: '6.3. 6.3. 6.3. 6.3.',
  kick: '9... .... 9... ....',
  snare: '.... 9... .... 9...',
};
const TRIBAL: Rows = {
  floor: '7.4. 6.4. 7.4. 6.4.',
  kick: '8... 7... 8... 7...',
  snare: '.... 9... .... 9...',
};
const SHUFFLE: Rows = { shut: '6.4 6.4 6.4 6.4', kick: '9.. ..6 9.. ...', snare: '... 9.. ... 9..' };
const SIX: Rows = { shut: '6.3.3. 6.3.3.', kick: '9..... ....6.', snare: '...... 9.....' };
const SIX2 = with2(SIX, { kick: '9...6. ....6.', snare: '.....2 9.....' });
const toRide = ({ shut, ...rest }: Rows): Rows => ({ ...rest, ride: shut });

/* ---------- ダンス・ファンク ---------- */
const FOUR: Rows = {
  shut: '5... 5... 5... 5...',
  open: '..5. ..5. ..5. ..5.',
  kick: '9... 9... 9... 9...',
  snare: '.... 8... .... 8...',
};
const FUNK: Rows = {
  shut: '6353 6353 6353 6353',
  kick: '9.6. ...5 ..9. ....',
  snare: '.... 9..2 .2.. 9.2.',
};
const FUNK2: Rows = {
  shut: '6353 6353 6353 63.3',
  half: '.... .... .... ..6.',
  kick: '9.6. .... ..9. .9..',
  snare: '.... 9..2 .2.2 9...',
};

/* ---------- ジャズ ---------- */
const SWING: Rows = { ride: '6.. 7.4 6.. 7.4', foot: '... 5.. ... 5..', kick: '1.. 1.. 1.. 1..' };
const WALTZ: Rows = { ride: '7.. 6.4 6..', foot: '... 5.. 5..', kick: '6.. ... ...' };

/* ---------- ラテン・レゲエ ---------- */
const BOSSA: Rows = {
  shut: '5343 5343 5343 5343',
  kick: '6..3 6..3 6..3 6..3',
  edge: '6..6 ..6. ..6. .6..',
};
const SAMBA: Rows = {
  ride: '6.46 6.46 6.46 6.46',
  foot: '..6. ..6. ..6. ..6.',
  kick: '7..5 7..5 7..5 7..5',
  edge: '6..6 .6.. 6.6. .6..',
};
const MAMBO: Rows = {
  cup: '8.7. 75.7 .57. 7.57',
  foot: '5... 5... 5... 5...',
  kick: '...6 ..7. ...6 ..7.',
  edge: '.... 6... .... ....',
  high: '.... .... .... 6.6.',
};
const REGGAE: Rows = { shut: '6.4 6.4 6.4 6.4', kick: '... 9.. ... 9..', edge: '... 8.. ... 8..' };

/** 選ぶ欄の見出しごとのビート */
export const GROUPS: readonly { name: string; beats: readonly Beat[] }[] = [
  {
    name: 'ロック・ポップ',
    beats: [
      {
        k: 'rock',
        name: '8 ビート',
        bpm: 92,
        cut: 4,
        beats: 4,
        crash: true,
        bars: [
          ROCK,
          with2(ROCK, { snare: GHOST }),
          ROCK,
          with2(ROCK, { snare: GHOST, shut: '6.3. 6.3. 6.3. 6...', open: '.... .... .... ..6.' }),
        ],
      },
      {
        k: 'ride',
        name: 'ライドの 8 ビート',
        bpm: 112,
        cut: 4,
        beats: 4,
        crash: true,
        bars: [RIDE, with2(RIDE, { kick: '9..6 .... ..9. ...6' }), BELL, with2(BELL, { snare: '.... 9... ...2 9.2.' })],
      },
      {
        k: 'sixteen',
        name: '16 ビート',
        bpm: 102,
        cut: 4,
        beats: 4,
        crash: true,
        bars: [
          SIXTEEN,
          SIXTEEN2,
          SIXTEEN,
          with2(SIXTEEN2, { shut: '6343 6343 6343 63..', open: '.... .... .... ..6.' }),
        ],
      },
      {
        k: 'open',
        name: 'オープンハイハット',
        bpm: 96,
        cut: 4,
        beats: 4,
        bars: [OPEN, with2(OPEN, { kick: '9... ...6 .96. ....', snare: '.... 9... .... 9..2' })],
      },
      {
        k: 'half',
        name: 'ハーフタイム',
        bpm: 140,
        cut: 2,
        beats: 4,
        crash: true,
        bars: [
          HALF,
          with2(HALF, { kick: '96 .. .9 .9' }),
          HALF,
          with2(HALF, { kick: '9. .9 .. 99', snare: '.. .. 9. .4' }),
        ],
      },
      {
        k: 'toms',
        name: 'タム回し',
        bpm: 100,
        cut: 4,
        beats: 4,
        db: -5,
        hands: { snare: null, rim: null },
        bars: [
          TOMS,
          {
            snare: '9666 .... .... 9...',
            high: '.... 9666 .... ....',
            floor: '.... .... 9666 ....',
            rim: '.... .... .... ..9.',
            floorRim: '.... .... .... ...9',
          },
          with2(TOMS, { crash: '9... .... .... ....', half: '..3. 6.3. 6.3. 6.3.' }),
          {
            floor: '9.6. .... .... ....',
            low: '.... 9.6. .... ....',
            high: '.... .... 9.66 ....',
            snare: '.... .... .... 9679',
            kick: '..6. ..6. ..6. ....',
          },
        ],
      },
      {
        k: 'tribal',
        name: 'フロアタムのビート',
        bpm: 120,
        cut: 4,
        beats: 4,
        db: -8,
        hands: { floor: 1, high: 0, low: 0 },
        bars: [
          with2(TRIBAL, { high: '.... ..6. .... ..6.' }),
          with2(TRIBAL, { low: '.... ..6. .6.. ....' }),
          with2(TRIBAL, { high: '.... ..6. .... ..6.' }),
          with2(TRIBAL, { high: '.... ..6. .6.. ....', low: '.... .... .... .66.' }),
        ],
      },
      {
        k: 'shuffle',
        name: 'シャッフル',
        bpm: 106,
        cut: 3,
        beats: 4,
        crash: true,
        bars: [
          SHUFFLE,
          with2(SHUFFLE, { kick: '9.. ..6 9.6 ...', snare: '..2 9.. ..2 9..' }),
          SHUFFLE,
          with2(SHUFFLE, { shut: '6.4 6.4 6.4 6..', open: '... ... ... ..6', snare: '..2 9.. ..2 9..' }),
        ],
      },
      {
        k: 'six',
        name: '6/8 のバラード',
        bpm: 52,
        cut: 6,
        beats: 2,
        crash: true,
        bars: [SIX, SIX2, toRide(SIX), with2(toRide(SIX2), { ride: '6.3.3. 6.3...', open: '...... ....5.' })],
      },
    ],
  },
  {
    name: 'ダンス・ファンク',
    beats: [
      {
        k: 'four',
        name: '4 つ打ち',
        bpm: 124,
        cut: 4,
        beats: 4,
        crash: true,
        bars: [
          FOUR,
          with2(FOUR, { shut: '5..3 5..3 5..3 5..3' }),
          FOUR,
          with2(FOUR, { shut: '5..3 5..3 5..3 5..3', kick: '9... 9... 9... 9.6.', snare: '.... 8... .... 8..5' }),
        ],
      },
      {
        k: 'funk',
        name: 'ファンク',
        bpm: 96,
        cut: 4,
        beats: 4,
        bars: [FUNK, FUNK2, FUNK, with2(FUNK2, { kick: '9.6. .... ..9. 9...', snare: '.... 9..2 .2.2 ..92' })],
      },
    ],
  },
  {
    name: 'ジャズ',
    beats: [
      {
        k: 'swing',
        name: 'スウィング',
        bpm: 150,
        cut: 3,
        beats: 4,
        soft: 0.75,
        db: 6,
        bars: [
          with2(SWING, { snare: '... ... ... ..3' }),
          with2(SWING, { snare: '... ..4 ... ...' }),
          with2(SWING, { snare: '..3 ... ... 4..' }),
          with2(SWING, { snare: '... 3.. ..4 ...', kick: '1.. 1.. 1.. ..6' }),
        ],
      },
      {
        k: 'waltz',
        name: 'ジャズワルツ',
        bpm: 142,
        cut: 3,
        beats: 3,
        soft: 0.75,
        db: 7,
        bars: [
          WALTZ,
          with2(WALTZ, { snare: '... ..4 ...' }),
          with2(WALTZ, { kick: '6.. ... ..5' }),
          with2(WALTZ, { snare: '..3 ... 4..' }),
        ],
      },
    ],
  },
  {
    name: 'ラテン・レゲエ',
    beats: [
      {
        k: 'bossa',
        name: 'ボサノヴァ',
        bpm: 84,
        cut: 4,
        beats: 4,
        soft: 0.75,
        db: 7,
        bars: [
          BOSSA,
          with2(BOSSA, { edge: '..6. .6.. 6..6 ..6.' }),
          BOSSA,
          with2(BOSSA, {
            edge: '..6. .6.. 6..6 ..6.',
            shut: '5343 5343 5343 53..',
            half: '.... .... .... ..5.',
          }),
        ],
      },
      {
        k: 'samba',
        name: 'サンバ',
        bpm: 100,
        cut: 4,
        beats: 4,
        bars: [
          SAMBA,
          with2(SAMBA, { edge: '.6.6 ..6. .6.. ....', floor: '.... .... .... 8...' }),
          SAMBA,
          with2(SAMBA, { edge: '.6.6 ..6. .... ....', low: '.... .... .6.6 ....', floor: '.... .... .... 8.6.' }),
        ],
      },
      {
        k: 'mambo',
        name: 'マンボ',
        db: -2,
        bpm: 98,
        cut: 4,
        beats: 4,
        bars: [MAMBO, with2(MAMBO, { high: '.... .... ..6. ....', floor: '.... .... .... 7.6.' })],
      },
      {
        k: 'reggae',
        name: 'レゲエ',
        bpm: 74,
        cut: 3,
        beats: 4,
        bars: [
          REGGAE,
          with2(REGGAE, { edge: '... 8.. ..3 8..' }),
          with2(REGGAE, { shut: '6.4 6.4 6.4 6..', open: '... ... ... ..5' }),
          with2(REGGAE, { edge: '... 8.. ... ...', high: '... ... ... 8..', low: '... ... ... ..6' }),
        ],
      },
    ],
  },
];
export const BEATS: readonly Beat[] = GROUPS.flatMap((g) => g.beats);

export const FILLS: readonly Fill[] = [
  /* 8 分音符 */
  { cut: 2, beats: 1, rows: { snare: '99', floor: '99' } },
  { cut: 2, beats: 2, rows: { snare: '96 ..', high: '.. 9.', floor: '.. .9', kick: '9. 9.' } },
  {
    cut: 2,
    beats: 4,
    rows: { snare: '96 .. .. ..', high: '.. 96 .. ..', low: '.. .. 96 ..', floor: '.. .. .. 99', kick: '9. 9. 9. 9.' },
  },
  /* 16 分音符 */
  { cut: 4, beats: 1, rows: { snare: '6789' } },
  { cut: 4, beats: 2, rows: { snare: '96.. ....', high: '..86 ....', low: '.... 86..', floor: '.... ..96' } },
  { cut: 4, beats: 2, rows: { snare: '96.. 96..', kick: '..99 ..9.', floor: '.... ...9' } },
  {
    cut: 4,
    beats: 4,
    rows: {
      snare: '9666 .... .... ....',
      high: '.... 9666 .... ....',
      low: '.... .... 9666 ....',
      floor: '.... .... .... 9679',
      kick: '9... 9... 9... 9...',
    },
  },
  { cut: 4, beats: 4, rows: { snare: '2323 3434 4656 6789', kick: '6... 6... 6... 8...' } },
  {
    cut: 4,
    beats: 4,
    rows: {
      high: '9..9 ..9. .... ....',
      low: '.... .... 9..9 ....',
      floor: '.66. 66.6 .66. ....',
      snare: '.... .... .... 9.99',
    },
  },
  /* 3 連符 */
  { cut: 3, beats: 1, rows: { snare: '679' } },
  { cut: 3, beats: 2, rows: { snare: '966 ...', floor: '... 966' } },
  { cut: 3, beats: 2, rows: { high: '9.. ...', low: '... 9..', snare: '.6. .6.', kick: '..8 ..8' } },
  { cut: 3, beats: 3, rows: { snare: '9.6 ... ...', low: '... 9.6 ...', floor: '... ... 9.9' } },
  {
    cut: 3,
    beats: 4,
    rows: {
      snare: '966 ... ... ...',
      high: '... 966 ... ...',
      low: '... ... 966 ...',
      floor: '... ... ... 969',
      kick: '8.. 8.. 8.. 8..',
    },
  },
  /* 6/8 */
  { cut: 6, beats: 1, rows: { snare: '345678' } },
  { cut: 6, beats: 1, rows: { snare: '96....', high: '..96..', floor: '....96' } },
  {
    cut: 6,
    beats: 2,
    rows: {
      snare: '9.6.6. ......',
      high: '...... 9.....',
      low: '...... ..8...',
      floor: '...... ....9.',
      kick: '9..... 9.....',
    },
  },
  { cut: 6, beats: 2, rows: { snare: '9666.. ......', high: '....96 66....', floor: '...... ..9696' } },
];
