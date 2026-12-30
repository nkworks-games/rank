// 「もう一歩、前へ。」の「一歩うしろ」。確かめ方は mou-ippo.mjs と同じで、立つ場所だけがちがう
import { makeReplay as make } from './mou-ippo.mjs';
export const makeReplay = (site, file) => make(site, file, 1);
