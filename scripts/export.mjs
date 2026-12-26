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
const results = [];
for (const [g, d] of Object.entries(data.games)) {
  if (!d.pending.length) continue;
  let replay = null;
  try { replay = await (await import(`../games/${g}.mjs`)).makeReplay(SITE); } catch (e) { console.log(`再生の準備ができない（${g}）：${e.message}。確かめ前のまま残す`); continue; }
  for (const e of d.pending) { const v = replay(e.c, e.day || 0, e); results.push({ g, d: e.d, t: e.t, ok: v !== null && v === e.v, v }); if (v !== e.v) console.log(`合わない記録を消す（${g}）：送られた ${e.v} / 再生 ${v}`); }
}
for (const g of new Set(results.map((r) => r.g))) data = await api('verify', { results: results.filter((r) => r.g === g) }); // 1ゲームずつ返す（受付係が1回に表を読み書きできるのは50回まで。まとめて返すと、表が増えた時にこえる）
let pub = null; try { pub = await fetch(SITE + '/rank/index.json?m=' + Date.now()).then((r) => (r.ok ? r.json() : null)); } catch { pub = null; } // いま公開中の物（書き出す前に読む）
fs.mkdirSync(OUT, { recursive: true });
const updated = Date.now();
for (const [g, d] of Object.entries(data.games)) fs.writeFileSync(`${OUT}/${g}.json`, JSON.stringify({ g, day: d.day, line: d.line, today: d.today, all: d.all, ...(d.yday ? { yday: d.yday } : {}), updated, rev: data.rev }));
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify({ rev: data.rev, updated, games: Object.keys(data.games) }));
const force = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
out('skip', !force && pub && pub.rev === data.rev ? 'true' : 'false');
console.log(`再生して確かめた ${results.length} 件（消した ${results.filter((r) => !r.ok).length} 件）・rev ${data.rev}`);
