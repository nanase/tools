/** 曲のデータの読み直し用の Worker（client.ts が、読み込みに失敗したときだけ作る。lib/music/score-load.ts） */
import { serveScore } from '@lib/music/score-load';
import { loadScore } from './scores/load';

serveScore(loadScore);
