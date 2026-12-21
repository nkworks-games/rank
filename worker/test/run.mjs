// 受付係を手元で試す：表（D1）は node:sqlite で代わりに作り、外への通信（人間確認・GitHub）はにせ物に差しかえる
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
const W = (await import('../src/index.js')).default;
const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const D1 = { prepare(sql) { const st = db.prepare(sql); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) || null; }, async run() { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; }, async all() { return { results: st.all(...a) }; } }; return o; } };
const env = { DEBUG: 1, DB: D1, TURNSTILE_SECRET: 'sec', GH_TOKEN: 'ght', GH_REPO: 'nkworks-games/rank', EXPORT_KEY: 'exp-key', ADMIN_KEY: 'adm-key' };
let clock = Date.UTC(2026, 11, 22, 1, 0, 0); // 日本時間 12/22 10:00
Date.now = () => clock;
const used = new Set(); let dispatches = 0, tsAt = {};
globalThis.fetch = async (url, init) => {
  if (String(url).includes('turnstile')) { const tok = init.body.get('response'); const ok = tok.startsWith('good') && !used.has(tok); used.add(tok); return new Response(JSON.stringify({ success: ok, hostname: 'nkworks-games.com', action: 'rank', challenge_ts: new Date(tsAt[tok] || clock - 30000).toISOString() })); }
  if (String(url).includes('api.github.com')) { dispatches++; return new Response(null, { status: 204 }); }
  throw new Error('net ' + url);
};
let tk = 0; const tok = () => 'good' + (++tk);
const dev = (i) => ('dev' + String(i).padStart(4, '0') + 'abcdefghijklmnop').slice(0, 20);
const cuts = '6k4.1aao.6k4.iio_-ens.zhs.ens.iio_1jk.18r4.-2bc.jag';
const req = (path, o = {}) => new Request('https://nkworks-games.com' + path, o);
const send = (b, h = {}) => W.fetch(req('/api/rank/submit', { method: 'POST', headers: { 'content-type': 'application/json', 'x-nk-rank': '1', ...h }, body: JSON.stringify(b) }), env).then(async (r) => ({ st: r.status, ...(await r.json()) }));
const sub = (i, v, extra = {}) => send({ g: 'kono-kori', v, c: cuts, n: [i % 40, (i * 7) % 40], d: dev(i), t: tok(), ...extra });
const exp = () => W.fetch(req('/api/rank/export', { headers: { authorization: 'Bearer exp-key' } }), env).then((r) => r.json());
const ver = (results) => W.fetch(req('/api/rank/verify', { method: 'POST', headers: { authorization: 'Bearer exp-key' }, body: JSON.stringify({ results }) }), env).then((r) => r.json());
const adm = (b, key = 'adm-key') => W.fetch(req('/api/rank/admin', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: JSON.stringify(b) }), env).then(async (r) => ({ st: r.status, ...(await r.json()) }));
const cron = async () => { let p; await W.scheduled({}, env, { waitUntil: (x) => { p = x; } }); return p; };
let ng = 0; const ok = (name, cond, info = '') => { console.log((cond ? 'OK ' : 'NG ') + name + (info !== '' ? ' ' + JSON.stringify(info) : '')); if (!cond) ng++; };

// 形のチェック
ok('GETでは送れない', (await W.fetch(req('/api/rank/submit'), env)).status === 400);
ok('目印のない送信は断る', (await send({ g: 'kono-kori', v: 9000, c: cuts, n: [1, 2], d: dev(1), t: tok() }, { 'x-nk-rank': '0' })).st === 400);
ok('4KBをこえる送信は断る', (await send({ g: 'kono-kori', v: 9000, c: cuts, n: [1, 2], d: dev(1), t: tok(), pad: 'x'.repeat(5000) })).st === 413);
ok('知らないゲームは断る', (await send({ g: 'nope', v: 9000, c: cuts, n: [1, 2], d: dev(1), t: tok() })).why === 'game');
ok('人間確認の券がないと断る', (await sub(1, 9000, { t: 'bad' })).why === 'human');
ok('ありえない記録（100％こえ）は断る', (await sub(1, 10001)).why === 'value');
ok('切り方の形がちがうと断る', (await sub(1, 9000, { c: 'zz_zz' })).why === 'value');
ok('名前の番号が範囲外だと断る', (await sub(1, 9000, { n: [40, 0] })).why === 'name');
// 線（始めた日は仮の線 80.00％）
ok('仮の線より下は送れない', (await sub(2, 7999)).why === 'line');
const r1 = await sub(1, 9500);
ok('線をこえた記録はのる（本人には確かめ前でも見える）', r1.ok && r1.saved && r1.today.mine && r1.today.mine.r === 1, r1.today.mine);
ok('ほかの人の公開には、確かめ前の記録は出ない', (await exp()).games['kono-kori'].today.length === 0);
// 同じ券は2回使えない
const t1 = tok(); await sub(3, 9000, { t: t1 }); ok('同じ券の2回目は断る', (await sub(3, 9100, { t: t1 })).why === 'human');
// 1端末1記録
ok('同じ端末の低い記録は残さない', (await sub(1, 9400)).saved === false);
ok('同じ端末の高い記録に入れかえる', (await sub(1, 9600)).saved === true);
// 書き出しと再生の結果
let e = await exp();
const pend = e.games['kono-kori'].pending; ok('自動処理には確かめ前の記録が切り方つきで渡る', pend.length >= 2 && pend.every((x) => x.c === cuts), pend.length);
e = await ver(pend.map((x) => ({ g: 'kono-kori', d: x.d, t: x.t, ok: x.d !== dev(3), v: x.v })));
ok('再生で合った記録は公開に出る', e.games['kono-kori'].today.some((x) => x.v === 9600));
ok('再生で合わなかった記録は消える', !e.games['kono-kori'].today.some((x) => x.v === 9000) && e.games['kono-kori'].pending.length === 0);
ok('公開に端末の番号そのものは出さない', !JSON.stringify(e).includes(dev(1)));
// タイマー
const c1 = await cron(); const c2 = await cron();
ok('変わった時だけ GitHub を呼ぶ', c1 === 'sent' && c2 === 'clean' && dispatches === 1, [c1, c2, dispatches]);
// 100件以上になったら、今日の100位が線（同点は送れない）
const whys = {}; for (let i = 10; i < 115; i += 15) (await Promise.all(Array.from({ length: 15 }, (_, k) => sub(i + k, 8000 + (i + k) * 10)))).forEach((r) => { const k = r.ok ? (r.saved ? 'saved' : 'notsaved') : r.why; whys[k] = (whys[k] || 0) + 1; }); console.log('送った結果', JSON.stringify(whys)); // 15件ずつ同時に送る
e = await exp(); await ver(e.games['kono-kori'].pending.map((x) => ({ g: 'kono-kori', d: x.d, t: x.t, ok: true, v: x.v })));
e = await exp(); const L = e.games['kono-kori'].line, T = e.games['kono-kori'].today;
ok('同時に送っても全部のる（版番号でやり直す）', T.length === 100 && e.games['kono-kori'].pending.length === 0, T.length);
ok('線は今日の100位', L === T[99].v, [L, T[99].v]);
ok('100位と同じ記録は送らない', (await sub(500, L)).why === 'line');
ok('100位をこえればのる', (await sub(501, L + 1)).saved === true);
// 管理ページ
ok('管理：合言葉がちがうと断る', (await adm({ op: 'list', g: 'kono-kori' }, 'x')).st === 401);
ok('管理：一覧が見られる', (await adm({ op: 'list', g: 'kono-kori' })).today.length > 100);
await adm({ op: 'ban', g: 'kono-kori', d: dev(501) });
ok('管理：消して出禁にした端末の記録は消える', !(await adm({ op: 'list', g: 'kono-kori' })).today.some((x) => x.d === dev(501)));
ok('管理：出禁の端末は送れない', (await sub(501, 9999)).why === 'ban');
ok('管理ページは合言葉なしでは何も見せない', !(await (await W.fetch(req('/api/rank/admin'), env)).text()).includes('9600'));
ok('書き出しは合言葉なしでは見られない', (await W.fetch(req('/api/rank/export'), env)).status === 401);
// 日付の切りかえ（日本時間0時）と、正午ルール
clock = Date.UTC(2026, 11, 22, 15, 1, 0); // 日本時間 12/23 0:01
await cron(); e = await exp(); let G = e.games['kono-kori'];
ok('0時で今日が空になる', G.today.length === 0 && G.day === 20261223, G.day);
ok('今日が空の朝は、昨日の300番目（足りなければいちばん下）が線', G.line === 8100, G.line);
ok('線より下は送れない（朝）', (await sub(600, 8000)).why === 'line');
clock = Date.UTC(2026, 11, 23, 3, 0, 0); // 日本時間 12/23 12:00
e = await exp(); ok('正午で100件ないなら線なし', e.games['kono-kori'].line === 0, e.games['kono-kori'].line);
ok('正午すぎは低い記録でものる', (await sub(601, 3000)).saved === true);
const all = (await exp()).games['kono-kori'].all; ok('歴代には昨日の記録が残る', all.length >= 100 && all[0].v >= 9600, all.length);
console.log(ng ? `\n${ng} 件 NG` : '\n全部OK');
process.exit(ng ? 1 : 0);
