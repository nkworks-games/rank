// 「新品のソファ、何％届く？」の家・数字・計算が、ランキングを始めた時から変わっていないかを確かめる。
//   node scripts/check-sofa.mjs                 … 公開中のページで確かめる
//   node scripts/check-sofa.mjs 場所/index.html … 手元のファイルで確かめる（ページを直した時は、置く前に必ずこれを動かす）
//   node scripts/check-sofa.mjs 場所/index.html --save … 見本の記録を今のページで作り直す（遊びの中身を変えると決めた時だけ）
// 「ちがう」が出たら、前の記録とくらべられない。ゲームの CONFIG.RANK.VER を1つ増やし、表をゼロから始めるか決めて、見本（games/shinpin-sofa.sample.json）も作り直す
import fs from 'node:fs'; import { makeReplay } from '../games/shinpin-sofa.mjs';
const [file, save] = process.argv.slice(2), at = new URL('../games/shinpin-sofa.sample.json', import.meta.url), S = JSON.parse(fs.readFileSync(at, 'utf8'));
const replay = await makeReplay('https://nkworks-games.com', file && fs.readFileSync(file, 'utf8')); let ng = 0;
if (save === '--save') { for (const e of S.runs) { e.v = replay(e.c); e.mark = replay.mark(); } fs.writeFileSync(at, JSON.stringify(S, null, 1) + '\n'); }
S.runs.forEach((e, i) => { const v = replay(e.c), m = replay.mark(), ok = v !== null && v === e.v && m === e.mark; console.log(ok ? 'OK' : 'ちがう', `見本${i + 1}（${e.v / 100}％）`, ok ? '' : `${e.v} ${e.mark} / 今 ${v} ${m}`); if (!ok) ng++; });
console.log(ng ? '遊びの中身が変わっています' : '全部OK'); process.exit(ng ? 1 : 0);
