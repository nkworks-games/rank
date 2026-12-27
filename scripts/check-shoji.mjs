// 「障子ぶち抜き」の障子の並び・数字・計算が、ランキングを始めた時から変わっていないかを確かめる。
//   node scripts/check-shoji.mjs                 … 公開中のページで確かめる
//   node scripts/check-shoji.mjs 場所/index.html … 手元のファイルで確かめる（ページを直した時は、置く前に必ずこれを動かす）
//   node scripts/check-shoji.mjs 場所/index.html --save … 見本の記録を今のページで作り直す（遊びの中身を変えると決めた時だけ）
// 「ちがう」が出たら、前の記録とくらべられない。ゲームの CONFIG.RANK.VER を1つ増やし、表をゼロから始めるか決めて、見本（games/shoji-buchinuki.sample.json）も作り直す
import fs from 'node:fs'; import { makeReplay } from '../games/shoji-buchinuki.mjs';
const [file, save] = process.argv.slice(2), at = new URL('../games/shoji-buchinuki.sample.json', import.meta.url), S = JSON.parse(fs.readFileSync(at, 'utf8'));
const html = file && fs.readFileSync(file, 'utf8'), std = await makeReplay('https://nkworks-games.com', html), day = await makeReplay('https://nkworks-games.com', html, true); let ng = 0;
const all = [...S.runs.map((e, i) => [e, std, `いつもの障子 見本${i + 1}`]), ...S.days.map((e) => [e, day, `今日の障子 ${e.day}`])], run = (e, r) => r(e.c, e.day || 0, { s: e.s });
if (save === '--save') { for (const [e, r] of all) { e.v = run(e, r); e.mark = r.mark(); } fs.writeFileSync(at, JSON.stringify(S, null, 1) + '\n'); }
for (const [e, r, name] of all) { const v = run(e, r), m = r.mark(), ok = v !== null && v === e.v && m === e.mark; console.log(ok ? 'OK' : 'ちがう', `${name}（${Math.floor(e.v / 1e9)}m・${(e.v % 1e9).toLocaleString('en-US')}円）`, ok ? '' : `${e.v} ${e.mark} / 今 ${v} ${m}`); if (!ok) ng++; }
console.log(ng ? '遊びの中身が変わっています' : '全部OK'); process.exit(ng ? 1 : 0);
