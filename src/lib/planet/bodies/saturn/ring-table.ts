/**
 * 土星の環の表（public/saturn/rings.bin）をページで読む。表の中身と引き方は rings.ts
 */
import { fetchBytes } from '@lib/page/data';

/** 環の表を読む（base はサイトの BASE_URL）。応答が失敗なら例外 */
export const loadRingTable = (base: string): Promise<Uint8Array> => fetchBytes(`${base}saturn/rings.bin`);
