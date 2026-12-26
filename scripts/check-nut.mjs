// 「ナット削り」の削れ方が、ランキングを始めた時から変わっていないかを確かめる。
//   node scripts/check-nut.mjs                 … 公開中のページで確かめる
//   node scripts/check-nut.mjs 場所/index.html … 手元のファイルで確かめる（ページを直した時は、置く前に必ずこれを動かす）
//   node scripts/check-nut.mjs 場所/index.html --save … 見本の記録を今のページで作り直す（削れ方を変えると決めた時だけ）
// 「ちがう」が出たら、前の記録とくらべられない。ゲームの CONFIG.RANK.VER を1つ増やし、表をゼロから始めるか決めて、見本（games/nut-kezuri.sample.json）も作り直す
import fs from 'node:fs'; import { makeReplay } from '../games/nut-kezuri.mjs';
const [file, save] = process.argv.slice(2), at = new URL('../games/nut-kezuri.sample.json', import.meta.url), S = JSON.parse(fs.readFileSync(at, 'utf8'));
const html = file && fs.readFileSync(file, 'utf8'), site = 'https://nkworks-games.com', maru = await makeReplay(site, html), hoso = await makeReplay(site, html, 'hoso'); let ng = 0;
for (const e of S.runs) {
  const m = maru(e.c), mark = maru.mark(), h = hoso(e.c); if (save === '--save') Object.assign(e, { maru: m, hoso: h, mark });
  const ok = m === e.maru && h === e.hoso && mark === e.mark; console.log(ok ? 'OK' : 'ちがう', e.name, m ? `丸さ ${m / 100}％` : '切れた', h ? `細さ ${((1100000 - h) / 10000).toFixed(4)}mm` : '細さの表は対象外', ok ? '' : `見本 ${e.maru} ${e.hoso} ${e.mark} / 今 ${m} ${h} ${mark}`); if (!ok) ng++;
}
if (save === '--save') fs.writeFileSync(at, JSON.stringify(S, null, 1) + '\n');
console.log(ng ? '削れ方が変わっています' : '全部OK'); process.exit(ng ? 1 : 0);
