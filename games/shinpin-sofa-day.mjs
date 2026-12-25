// 「新品のソファ、何％届く？」の今日の部屋。その日の家で運び直す（中身は shinpin-sofa.mjs と同じ）
import { makeReplay as make } from './shinpin-sofa.mjs';
export const makeReplay = (site, file) => make(site, file, true);
