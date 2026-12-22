// 「この氷、どこで切る？」の今日の氷。その日の形で再生する（中身は kono-kori.mjs と同じ）
import { makeReplay as make } from './kono-kori.mjs';
export const makeReplay = (site) => make(site, true);
