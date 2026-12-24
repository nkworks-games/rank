// 「勇者が、家に入ってきました。」の遊びの中身が、ランキングを始めた時から変わっていないかを確かめる。
//   node scripts/check-yuusha.mjs                 … 公開中のページで確かめる
//   node scripts/check-yuusha.mjs 場所/index.html … 手元のファイルで確かめる（ページを直した時は、置く前に必ずこれを動かす）
//   node scripts/check-yuusha.mjs 場所/index.html --save … 見本を今のページで作り直す（遊びの中身を変えると決めた時だけ）
// 「ちがう」が出たら、前の記録とくらべられない。ゲームの CONFIG.RANK.VER を1つ増やし、表をゼロから始めるか決めて、見本（games/yuusha-ie.sample.json）も作り直す
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import { makeReplay } from '../games/yuusha-ie.mjs';
const [file, save] = process.argv.slice(2), at = new URL('../games/yuusha-ie.sample.json', import.meta.url), S = JSON.parse(fs.readFileSync(at, 'utf8')), sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const replay = await makeReplay('https://nkworks-games.com', file && fs.readFileSync(file, 'utf8')); let ng = 0; const say = (ok, name, a, b) => { console.log(ok ? 'OK' : 'ちがう', name, ok ? '' : `見本 ${a} / 今 ${b}`); if (!ok) ng++; };
if (save === '--save') { S.rule = sha(replay.rule()); for (const e of S.runs) { e.v = replay(e.c, 0, e); e.mark = replay.mark(); } fs.writeFileSync(at, JSON.stringify(S, null, 1) + '\n'); }
say(S.rule === sha(replay.rule()), '遊びの数字と台本', S.rule, sha(replay.rule()));
S.runs.forEach((e, i) => { const v = replay(e.c, 0, e); say(v === e.v && replay.mark() === e.mark, `見本${i + 1}（記録 ${e.v}）`, e.v + ' ' + e.mark, v + ' ' + replay.mark()); });
console.log(ng ? '遊びの中身が変わっています' : '全部OK'); process.exit(ng ? 1 : 0);
