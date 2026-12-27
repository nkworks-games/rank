// 表の中身を受け取り → 確かめ前の記録を再生して確かめ → 結果を返し → 公開用のファイルを作る
// 変わっていなければ（rev が同じなら）出さない。GitHub Actions から呼ぶ。合言葉は環境変数 EXPORT_KEY
import fs from 'node:fs';
const SITE = process.env.RANK_SITE || 'https://nkworks-games.com', OUT = process.env.RANK_OUT || 'site';
// 受付係への身分証：GitHub Actions の中では GitHub が出す身分証（OIDC）。手元の試験では EXPORT_KEY
let KEY = process.env.EXPORT_KEY;
if (process.env.ACTIONS_ID_TOKEN_REQUEST_URL) KEY = (await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL + '&audience=nkw-rank', { headers: { authorization: 'bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } }).then((r) => r.json())).value;
const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); console.log(`${k}=${v}`); };
const api = (p, body) => fetch(SITE + '/api/rank/' + p, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json', 'user-agent': 'nkw-rank-actions' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });
let data = await api('export');
// updated＝表を読み始めた時刻（受付係の時計）。これより前に届いた記録は、この回で全部確かめ終わる。後に届いた記録は、まだ確かめ前なので、本人の画面では「確認中」のまま見せる。
// 読んだ後の時刻にすると、その間に届いた記録が、次の書き出しまで本人の画面からも消えて、「確認で合わなかった」と見えてしまう
const updated = data.now || Date.now(), results = [], left = new Set(); // left＝この回で確かめきれなかったゲーム（ファイルに chk: 0 と書いて、部品に知らせる）
const AT_ONCE = 24; // 動きを丸ごと送るゲーム（pending に s がある）が、1回に受け取れる数。受付係（worker）の AT_ONCE と同じ
for (const [g, d] of Object.entries(data.games)) {
  if (!d.pending.length) continue;
  let replay = null;
  try { replay = await (await import(`../games/${g}.mjs`)).makeReplay(SITE); } catch (e) { console.log(`再生の準備ができない（${g}）：${e.message}。確かめ前のまま残す`); left.add(g); continue; }
  if (d.pending.length >= AT_ONCE && 's' in d.pending[0]) left.add(g); // まだ残りがあるかもしれない
  for (const e of d.pending) { const v = replay(e.c, e.day || 0, e); results.push({ g, d: e.d, t: e.t, ok: v !== null && v === e.v, v }); if (v !== e.v) console.log(`合わない記録を消す（${g}）：送られた ${e.v} / 再生 ${v}`); }
}
for (const g of new Set(results.map((r) => r.g))) { data = await api('verify', { results: results.filter((r) => r.g === g) }); } // 1ゲームずつ返す（受付係が1回に表を読み書きできるのは50回まで。まとめて返すと、表が増えた時にこえる）
for (const r of results) if ((data.games[r.g].pending || []).some((e) => e.d === r.d && e.t === r.t)) left.add(r.g); // 結果を書きこめなかった
let pub = null; try { pub = await fetch(SITE + '/rank/index.json?m=' + Date.now()).then((r) => (r.ok ? r.json() : null)); } catch { pub = null; } // いま公開中の物（書き出す前に読む）
fs.mkdirSync(OUT, { recursive: true });
// 同じ名前のファイルは、配る側（GitHub）で10分間、中身を変えても古いまま返る。そこで、分ごとに名前を変えた写し（ゲームID/分の番号.json）を、20分先の分まで作っておく。部品（client/nk-rank.js）は、いまの分の物を読む
const AHEAD = 20, m0 = Math.floor(updated / 60000);
for (const [g, d] of Object.entries(data.games)) {
  const text = JSON.stringify({ g, day: d.day, line: d.line, today: d.today, all: d.all, ...(d.yday ? { yday: d.yday } : {}), updated, rev: data.rev, ...(left.has(g) ? { chk: 0 } : {}) });
  fs.writeFileSync(`${OUT}/${g}.json`, text); fs.mkdirSync(`${OUT}/${g}`, { recursive: true });
  for (let m = m0 - 1; m <= m0 + AHEAD; m++) fs.writeFileSync(`${OUT}/${g}/${m}.json`, text);
}
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify({ rev: data.rev, updated, games: Object.keys(data.games) }));
const force = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
out('skip', !force && pub && pub.rev === data.rev ? 'true' : 'false');
console.log(`再生して確かめた ${results.length} 件（消した ${results.filter((r) => !r.ok).length} 件）・rev ${data.rev}`);
