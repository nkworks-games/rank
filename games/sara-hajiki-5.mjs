// 皿はじきの「ULTRA」。4 はゲームの CONFIG.LEVELS の no（中身は sara-hajiki.mjs と同じ）
import { makeReplay as make } from './sara-hajiki.mjs';
export const makeReplay = (site) => make(site, 4);
