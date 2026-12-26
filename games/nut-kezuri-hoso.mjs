// 「ナット削り」の細さの表。丸さと同じように削り直して、いちばん細い所を出す（中身は nut-kezuri.mjs と同じ）
import { makeReplay as make } from './nut-kezuri.mjs';
export const makeReplay = (site, file) => make(site, file, 'hoso');
