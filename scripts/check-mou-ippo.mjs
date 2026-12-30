// 「もう一歩、前へ。」の数字・計算が、ランキングを始めた時から変わっていないかを確かめる。
//   node scripts/check-mou-ippo.mjs                 … 公開中のページで確かめる
//   node scripts/check-mou-ippo.mjs 場所/index.html … 手元のファイルで確かめる（ページを直した時は、置く前に必ずこれを動かす）
//   node scripts/check-mou-ippo.mjs 場所/index.html --save … 見本の記録を今のページで作り直す（遊びの中身を変えると決めた時だけ。版を上げた時は、見本の動きの先頭の番号も直す）
// 「ちがう」が出たら、前の記録とくらべられない。ゲームの CONFIG.RANK.VER を1つ増やし、表をゼロから始めるか決めて、見本（games/mou-ippo.sample.json）も作り直す
import fs from 'node:fs'; import { makeReplay } from '../games/mou-ippo.mjs';
const [file, save] = process.argv.slice(2), at = new URL('../games/mou-ippo.sample.json', import.meta.url), S = JSON.parse(fs.readFileSync(at, 'utf8')), html = file && fs.readFileSync(file, 'utf8');
const R = [await makeReplay('https://nkworks-games.com', html, 0), await makeReplay('https://nkworks-games.com', html, 1)]; let ng = 0;
if (save === '--save') { for (const e of S.runs) { e.v = R[e.st](e.c); e.mark = R[e.st].mark(); } fs.writeFileSync(at, JSON.stringify(S, null, 1) + '\n'); }
S.runs.forEach((e, i) => { const v = R[e.st](e.c), m = R[e.st].mark(), ok = v !== null && v === e.v && m === e.mark; console.log(ok ? 'OK' : 'ちがう', `見本${i + 1} ${e.name}（${(e.v / 100).toFixed(2)}秒）`, ok ? '' : `${e.v} ${e.mark} / 今 ${v} ${m}`); if (!ok) ng++; });
console.log(ng ? '遊びの中身が変わっています' : '全部OK'); process.exit(ng ? 1 : 0);
