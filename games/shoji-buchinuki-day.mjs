// 「障子ぶち抜き」の今日の障子。その日の並びで走り直す（中身は shoji-buchinuki.mjs と同じ）
import { makeReplay as make } from './shoji-buchinuki.mjs';
export const makeReplay = (site, file) => make(site, file, true);
