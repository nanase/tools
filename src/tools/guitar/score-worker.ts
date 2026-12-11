/** 曲のデータの読み直し用の Worker（play.ts が、読み込みに失敗したときだけ作る。lib/music/score-load.ts） */
import { serveScore } from '@lib/music/score-load';
import { pieceOf } from './score';

serveScore(async (v) => pieceOf(v).load?.());
