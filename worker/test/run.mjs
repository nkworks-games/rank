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
const dayNow = () => { const d = new Date(clock + 9 * 3600e3); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
const DG = 'kono-kori-day';
const sub = (i, v, extra = {}) => send({ g: DG, day: dayNow(), v, c: cuts, n: [i % 40, (i * 7) % 40], d: dev(i), t: tok(), ...extra });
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
ok('仮の線より下は送れない', (await sub(2, 6999)).why === 'line');
const r1 = await sub(1, 9500);
ok('線をこえた記録はのる（本人には確かめ前でも見える）', r1.ok && r1.saved && r1.today.mine && r1.today.mine.r === 1, r1.today.mine);
ok('ほかの人の公開には、確かめ前の記録は出ない', (await exp()).games[DG].today.length === 0);
// 同じ券は2回使えない
const t1 = tok(); await sub(3, 9000, { t: t1 }); ok('同じ券の2回目は断る', (await sub(3, 9100, { t: t1 })).why === 'human');
// 1端末1記録
ok('同じ端末の低い記録は残さない', (await sub(1, 9400)).saved === false);
ok('同じ端末の高い記録に入れかえる', (await sub(1, 9600)).saved === true);
// 書き出しと再生の結果
let e = await exp();
const pend = e.games[DG].pending; ok('自動処理には確かめ前の記録が切り方つきで渡る', pend.length >= 2 && pend.every((x) => x.c === cuts), pend.length);
e = await ver(pend.map((x) => ({ g: DG, d: x.d, t: x.t, ok: x.d !== dev(3), v: x.v })));
ok('再生で合った記録は公開に出る', e.games[DG].today.some((x) => x.v === 9600));
ok('再生で合わなかった記録は消える', !e.games[DG].today.some((x) => x.v === 9000) && e.games[DG].pending.length === 0);
ok('公開に端末の番号そのものは出さない', !JSON.stringify(e).includes(dev(1)));
// タイマー
const c1 = await cron(); const c2 = await cron();
ok('変わった時だけ GitHub を呼ぶ', c1 === 'sent' && c2 === 'clean' && dispatches === 1, [c1, c2, dispatches]);
// 100件以上になったら、今日の100位が線（同点は送れない）
const whys = {}; for (let i = 10; i < 115; i += 15) (await Promise.all(Array.from({ length: 15 }, (_, k) => sub(i + k, 8000 + (i + k) * 10)))).forEach((r) => { const k = r.ok ? (r.saved ? 'saved' : 'notsaved') : r.why; whys[k] = (whys[k] || 0) + 1; }); console.log('送った結果', JSON.stringify(whys)); // 15件ずつ同時に送る
e = await exp(); await ver(e.games[DG].pending.map((x) => ({ g: DG, d: x.d, t: x.t, ok: true, v: x.v })));
e = await exp(); const L = e.games[DG].line, T = e.games[DG].today;
ok('同時に送っても全部のる（版番号でやり直す）', T.length === 100 && e.games[DG].pending.length === 0, T.length);
ok('線は今日の100位', L === T[99].v, [L, T[99].v]);
ok('100位と同じ記録は送らない', (await sub(500, L)).why === 'line');
ok('100位をこえればのる', (await sub(501, L + 1)).saved === true);
// 管理ページ
ok('管理：合言葉がちがうと断る', (await adm({ op: 'list', g: DG }, 'x')).st === 401);
ok('管理：一覧が見られる', (await adm({ op: 'list', g: DG })).today.length > 100);
await adm({ op: 'ban', g: DG, d: dev(501) });
ok('管理：消して出禁にした端末の記録は消える', !(await adm({ op: 'list', g: DG })).today.some((x) => x.d === dev(501)));
ok('管理：出禁の端末は送れない', (await sub(501, 9999)).why === 'ban');
ok('管理ページは合言葉なしでは何も見せない', !(await (await W.fetch(req('/api/rank/admin'), env)).text()).includes('9600'));
ok('書き出しは合言葉なしでは見られない', (await W.fetch(req('/api/rank/export'), env)).status === 401);
// 日付の切りかえ（日本時間0時）と、正午ルール
clock = Date.UTC(2026, 11, 22, 15, 1, 0); // 日本時間 12/23 0:01
await cron(); e = await exp(); let G = e.games[DG];
ok('0時で今日が空になる', G.today.length === 0 && G.day === 20261223, G.day);
ok('お題が変わった朝は、仮の線（70％）から', G.line === 7000, G.line);
ok('線より下は送れない（朝）', (await sub(600, 6999)).why === 'line');
clock = Date.UTC(2026, 11, 23, 3, 0, 0); // 日本時間 12/23 12:00
e = await exp(); ok('正午で100件ないなら線なし', e.games[DG].line === 0, e.games[DG].line);
ok('正午すぎは低い記録でものる', (await sub(601, 3000)).saved === true);
// 今日の氷：日付・昨日の1位
clock = Date.UTC(2026, 11, 23, 4, 0, 0);
ok('日付がちがう記録は断る（前の日・あした・なし）', (await sub(700, 9000, { day: 20261222 })).why === 'day' && (await sub(700, 9000, { day: 20261224 })).why === 'day' && (await sub(700, 9000, { day: undefined })).why === 'day');
const cutB = '6k4.1aao.6k4.iio_-ens.zhs.ens.iio_1jk.18r4.-2bc.jab';
await sub(701, 9712, { c: cutB }); await sub(702, 9999); e = await exp();
ok('確かめ前の記録には、お題の日がついている', e.games[DG].pending.filter((x) => x.v > 9000).every((x) => x.day === 20261223), e.games[DG].pending.length);
ok('公開中のファイルに、今日の切り方は出さない', !JSON.stringify([e.games[DG].today, e.games[DG].all]).includes('jab'));
clock = Date.UTC(2026, 11, 23, 15, 0, 30); await cron(); e = await exp();
ok('0時をまたいでも、昨日の確かめ前の記録が残る', e.games[DG].pending.some((x) => x.d === dev(701) && x.day === 20261223), e.games[DG].pending.length);
e = await ver(e.games[DG].pending.map((x) => ({ g: DG, d: x.d, t: x.t, ok: x.v !== 9999, v: x.v })));
ok('昨日の1位は、確かめ済みの中のいちばん上（ごまかしは入らない）', e.games[DG].yday && e.games[DG].yday.v === 9712 && e.games[DG].yday.c === cutB && e.games[DG].yday.day === 20261223, e.games[DG].yday);
ok('昨日の1位に、端末の番号は出さない', !('d' in e.games[DG].yday));
ok('今日の氷に歴代はない', e.games[DG].all.length === 0);
// 定番の氷：歴代だけ
const std = (i, v, x = {}) => send({ g: 'kono-kori', v, c: cuts, n: [1, 2], d: dev(i), t: tok(), ...x });
ok('定番：仮の線より下は送れない', (await std(1, 7999)).why === 'line');
const s1 = await std(1, 9600); ok('定番：歴代にのる。今日の表はない', s1.ok && s1.saved && s1.all.mine.r === 1 && s1.today.list.length === 0 && s1.today.mine === null, s1.all.mine);
ok('定番：低い記録は残さない', (await std(1, 9500)).saved === false);
clock += 3 * 864e5; await cron(); e = await exp();
ok('定番：日がかわっても、確かめ前の記録も歴代も残る', e.games['kono-kori'].pending.length === 1 && !('day' in e.games['kono-kori'].pending[0]));
e = await ver([{ g: 'kono-kori', d: dev(1), t: e.games['kono-kori'].pending[0].t, ok: true, v: 9600 }]); ok('定番：確かめたら歴代に出る', e.games['kono-kori'].all[0].v === 9600 && e.games['kono-kori'].today.length === 0 && e.games['kono-kori'].line === 8000);
await Promise.all(Array.from({ length: 12 }, (_, k) => std(800 + k, 8100 + k))); for (let i = 0; i < 95; i++) await std(900 + i, 8200 + i);
e = await exp(); e = await ver(e.games['kono-kori'].pending.map((x) => ({ g: 'kono-kori', d: x.d, t: x.t, ok: true, v: x.v })));
ok('定番：100件をこえたら100位が線', e.games['kono-kori'].all.length === 100 && e.games['kono-kori'].line === e.games['kono-kori'].all[99].v, e.games['kono-kori'].line);
clock += 864e5; await cron(); ok('2回で終わった切り方ものせられる・4回はだめ', (await sub(950, 7600, { c: cutB.split('_').slice(0, 2).join('_') })).saved === true && (await sub(951, 7600, { c: cutB + '_' + cutB.split('_')[0] })).why === 'value');
ok('線を断る時に、線の数字を返す（スマホが覚える）', (await sub(952, 6500)).line === 7000);
// 皿はじき：打数が少ないほど上・同じ打数なら速い方が上・歴代だけ
const SG = 'sara-hajiki-3', mv = (hits, wait) => Array.from({ length: hits }, (_, i) => (i ? wait : 0).toString(36) + '.' + (-900 + i).toString(36) + '.' + (30).toString(36)).join('_');
const sv = (hits, wait) => hits * 100000 + Math.round((hits - 1) * wait * 100 / 240) + 20;
const sara = (i, hits, wait = 60, x = {}) => send({ g: SG, v: sv(hits, wait), c: mv(hits, wait), n: [1, 2], d: dev(i), t: tok(), ...x });
ok('皿：打数と、打った列の数が合わないと断る', (await sara(1, 12, 60, { v: sv(11, 60) })).why === 'value');
ok('皿：時間が、打った列と合わないと断る', (await sara(1, 12, 60, { v: 1200010 })).why === 'value');
ok('皿：人にできない速さの連打は断る', (await sara(1, 12, 5)).why === 'value');
ok('皿：ありえない少なさ（4打）は断る', (await sara(1, 4)).why === 'value');
ok('皿：打った列がない・形がちがうと断る', (await sara(1, 12, 60, { c: undefined })).why === 'value' && (await sara(1, 12, 60, { c: '<b>' })).why === 'value');
ok('皿：始まりの線（ふつうは48打）より多い打数はのらない', (await sara(1, 49)).why === 'line' && (await sara(1, 48)).saved === true);
const z1 = await sara(2, 12, 60), z2 = await sara(3, 12, 50), z3 = await sara(4, 11, 100);
ok('皿：打数が少ない方が上', z3.all.mine.r === 1, z3.all.mine);
ok('皿：同じ打数なら速い方が上', z2.all.mine.r === 1 && z1.all.mine.r === 1 && (await sara(2, 13)).saved === false, [z1.all.mine.r, z2.all.mine.r]);
await sara(2, 12, 40);
e = await exp(); const sp = e.games[SG].pending; ok('皿：確かめ前は公開に出ず、打った列つきで自動処理へ渡る', e.games[SG].all.length === 0 && sp.length === 4 && sp.every((x) => x.c.split('_').length === Math.floor(x.v / 1e5)), sp.length);
e = await ver(sp.map((x) => ({ g: SG, d: x.d, t: x.t, ok: x.d !== dev(4), v: x.v })));
ok('皿：再生で合わない1位は消え、残りが順番どおり出る（自己ベストだけ残る）', e.games[SG].all.length === 3 && e.games[SG].all[0].v === sv(12, 40) && e.games[SG].all[1].v === sv(12, 50) && e.games[SG].pending.length === 0, e.games[SG].all.map((x) => x.v));
ok('皿：確かめた後は、打った列を表から消す（表を太らせない）', !JSON.stringify((await adm({ op: 'list', g: SG })).all).includes('"c"'));
ok('皿：ふつう・チャレンジ・ULTRA は別の表で、それだけがある', e.games['sara-hajiki-4'].all.length === 0 && e.games['sara-hajiki-4'].line === 6099999 && e.games['sara-hajiki-5'].line === 10099999 && Object.keys(e.games).filter((k) => k.startsWith('sara')).join() === 'sara-hajiki-3,sara-hajiki-4,sara-hajiki-5');
{ const u = await send({ g: 'sara-hajiki-5', v: sv(100, 60), c: mv(100, 60), n: [1, 2], d: dev(4100), t: tok() }), v = await send({ g: 'sara-hajiki-4', v: sv(100, 60), c: mv(100, 60), n: [1, 2], d: dev(4101), t: tok() }); ok('皿：ULTRA だけ、100打までの記録を受けつける', u.saved === true && !v.saved, [u, v]); }
for (let i = 0; i < 110; i++) await sara(2000 + i, 14, 40 + i);
e = await exp(); e = await ver(e.games[SG].pending.map((x) => ({ g: SG, d: x.d, t: x.t, ok: true, v: x.v }))); const sl = e.games[SG].line, lastW = 40 + 97; // 上に12打の2人がいるので、14打の98人目が100位
ok('皿：100件をこえたら100位が線。同じ記録は送れず、少しでも上ならのる', sl === sv(14, lastW) && (await sara(2500, 14, lastW)).why === 'line' && (await sara(2501, 14, lastW - 1)).saved === true, sl);
{ let q = 0; const p0 = env.DB.prepare; env.DB.prepare = (sql) => { q++; return p0(sql); };
  for (const k of [3, 4, 5]) await send({ g: 'sara-hajiki-' + k, v: sv(12, 33), c: mv(12, 33), n: [1, 2], d: dev(3000 + k), t: tok() });
  await sub(960, 9900); await std(960, 9990); e = await exp(); const busy = Object.entries(e.games).filter(([, x]) => x.pending.length).length;
  const res = Object.entries(e.games).flatMap(([g, x]) => x.pending.map((y) => ({ g, d: y.d, t: y.t, ok: true, v: y.v }))); q = 0; await ver(res);
  ok('5つの表ぜんぶに確かめ待ちがあっても、表の読み書きは1回50まで', busy === 5 && q <= 45, [busy, q]); env.DB.prepare = p0; }
// 勇者が、家に入ってきました。：今日と歴代の両方・動きつき・整理券の時間
{ const SG = 'shinpin-sofa', DG = SG + '-day', b36 = (x) => x.toString(36), code = (n, k = 900, body = 'A'.repeat(6000)) => `1.${b36(n)}.${b36(k)}.${body}`; clock += 864e5; clock = Math.floor(clock / 864e5) * 864e5 + 2 * 3600e3; await cron(); // 日本時間 11:00
  const jd = () => { const d = new Date(clock + 9 * 3600e3); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
  const go = (i, v, extra = {}) => send({ g: SG, v, c: code(6000), n: [i % 40, 3], d: dev(700 + i), t: tok(), ...extra }), day = (i, v, extra = {}) => go(i, v, { g: DG, day: jd(), ...extra }), big = (g = SG) => db.prepare('SELECT COUNT(*) n FROM replays WHERE game = ?').get(g).n;
  const pass = (g, list, bad = () => false) => ver(list.map((p) => ({ g, d: p.d, t: p.t, ok: !bad(p), v: p.v })));
  ok('ソファ：動きがない・形がちがう・短すぎる・長すぎる記録は断る', (await Promise.all([{ c: undefined }, { c: '1.zz' }, { c: code(60) }, { c: code(72001) }, { c: code(6000, 13000) }, { c: code(6000, 900, 'あ') }].flatMap((x, i) => [go(i, 8000, x), day(i, 8000, x)]))).every((r) => r.why === 'value'));
  ok('ソファ：100％こえ・整数でない記録は断る', (await go(1, 10001)).why === 'value' && (await go(1, 87.5)).why === 'value' && (await day(1, 10001)).why === 'value'); ok('ソファ：20KBをこえる送信は断る', (await go(1, 8000, { c: code(6000, 900, 'A'.repeat(20000)) })).st === 413 && (await day(1, 8000, { c: code(6000, 900, 'A'.repeat(20000)) })).st === 413);
  ok('ソファ：いつもの家は40％から、今日の部屋は毎日30％から', (await go(1, 3999)).why === 'line' && (await day(1, 2999)).why === 'line');
  const a = await go(1, 8766), b = await go(2, 8123); ok('ソファ：いつもの家は、歴代だけにのる', a.saved && a.all.mine.r === 1 && b.all.mine.v === 8123 && a.today.mine === null && !a.today.list.length, [a.today, b.all.mine]);   // 順位は、確かめ済みの人だけで数える（ほかのゲームと同じ）
  ok('ソファ：表には動きを入れず、別の置き場に置く', big() === 2 && !db.prepare("SELECT data FROM boards WHERE game = ? AND kind = 'all'").get(SG).data.includes('AAAA'));
  let x = (await exp()).games[SG]; ok('ソファ：自動処理に、動きつきで渡る', x.pending.length === 2 && x.pending.every((p) => p.c === code(6000) && !p.day) && !x.all.length);
  x = (await pass(SG, x.pending, (p) => p.v !== 8766)).games[SG]; ok('ソファ：合った記録だけ公開され、確かめた動きは消える', x.all.length === 1 && x.all[0].v === 8766 && big() === 0);
  ok('今日の部屋：日付がない・前の日・次の日の記録は断る', (await day(1, 8000, { day: undefined })).why === 'day' && (await day(1, 8000, { day: jd() - 1 })).why === 'day' && (await day(1, 8000, { day: jd() + 1 })).why === 'day' && big(DG) === 0);
  const d1 = jd(), c1 = code(6000, 900, 'B'.repeat(5000)), c2 = code(6000, 900, 'C'.repeat(5000)), p = await day(1, 7011, { c: c1 }), q = await day(2, 7466, { c: c2 }); await day(3, 9900); ok('今日の部屋：今日だけにのり、いつもの家の表とまざらない', p.saved && q.today.mine.v === 7466 && !q.all.list.length && p.day === d1 && (await exp()).games[SG].all.length === 1);
  x = (await exp()).games[DG]; ok('今日の部屋：自動処理に、部屋の日と動きつきで渡る。確かめ前は公開に出ない', x.pending.length === 3 && x.pending.every((e) => e.day === d1 && e.c.length > 4000) && !x.today.length && x.yday === null);
  x = (await pass(DG, x.pending, (e) => e.v === 9900)).games[DG]; ok('今日の部屋：合わない1位は消える。動きは、1位の分だけ残す', x.today.map((e) => e.v).join() === '7466,7011' && big(DG) === 1 && db.prepare('SELECT c FROM replays WHERE game = ?').get(DG).c === c2);
  const c3 = code(6000, 900, 'D'.repeat(5000)); await day(4, 8001, { c: c3, d: dev(704) }); clock = Math.floor((clock + 9 * 3600e3) / 864e5) * 864e5 - 9 * 3600e3 + 864e5 + 60e3; await cron(); // 日本時間 0:01。0時の直前の1位は、まだ確かめ前
  x = (await exp()).games[DG]; ok('今日の部屋：0時をすぎたら今日は空から。きのうの分も、きのうの日付で確かめに渡る', !x.today.length && x.day === jd() && x.day !== d1 && x.pending.length === 1 && x.pending[0].day === d1 && x.yday.v === 7466 && x.yday.c === c2 && x.yday.day === d1);
  x = (await pass(DG, x.pending)).games[DG]; ok('今日の部屋：きのうの1位が決まり、運び方つきで公開される', x.yday.v === 8001 && x.yday.c === c3 && x.yday.day === d1 && Array.isArray(x.yday.n));
  await day(5, 5000); x = (await pass(DG, (await exp()).games[DG].pending)).games[DG]; ok('今日の部屋：今日の記録を確かめても、きのうの1位の運び方は消えない', x.yday.c === c3 && x.today.length === 1);
  clock += 864e5; await cron(); x = (await exp()).games; ok('今日の部屋：次の日には1日ずれる。いつもの家の歴代はずっと残る', x[DG].yday.v === 5000 && !x[DG].today.length && x[SG].all.length === 1);
  clock += 4 * 864e5; await cron(); await day(6, 5100); await pass(DG, (await exp()).games[DG].pending); ok('今日の部屋：使わなくなった古い動きは、いつか消える', big(DG) === 1, big(DG));
}
// 煩悩が消えない：今日と歴代の両方・押し方の文字つき（形はナット削りと同じ。始まりの向きは、いつも0）
const BK = 'bonno-kienai', BKC = '1.0.21v.16.A0FCjB2ClEEpB4CjEGnB4ChEErB2ChEGpB2C_DCtB2C_DInB4C9DInB4C7DGpB4C5DCtB4CG', bkV = (n, far = 5842) => n * 1e6 + 999999 - far;
const bkGo = (i, v, extra = {}) => send({ g: BK, v, c: BKC, n: [i % 40, 6], d: dev(9000 + i), t: tok(), ...extra });
{ ok('煩悩：押し方がない・形がちがう・長すぎる・刻みの数がおかしい記録は断る', (await Promise.all([{ c: undefined }, { c: '1.<b>' }, { c: BKC + 'B'.repeat(1200) }, { c: '1.0.2.16.' + 'B'.repeat(40) }, { c: '1.0.zzzz.16.' + 'B'.repeat(40) }, { c: '1.0.21v.16.BBB' }, { c: '1.0.21v.16.あ' }].map((x) => bkGo(1, bkV(100), x)))).every((r) => r.why === 'value'));
  ok('煩悩：ありえない数は断る（0個・181個・整数でない）', (await Promise.all([bkGo(1, bkV(0)), bkGo(1, bkV(181)), bkGo(1, 100.5e6 + .5), bkGo(1, -5)])).every((r) => r.why === 'value'));
  const a = await bkGo(1, bkV(138)), b = await bkGo(2, bkV(138, 5000)), c = await bkGo(3, bkV(60)); ok('煩悩：今日と歴代の両方にのる', [a, b, c].every((r) => r.saved && r.today.mine && r.all.mine && r.today.mine.k === 0));
  ok('煩悩：低い記録は残さない。上の記録だけ入れかわる', (await bkGo(1, bkV(120))).saved === false && (await bkGo(3, bkV(109))).saved === true);
  { const y = (await exp()).games[BK].pending; await bkGo(4, bkV(138, 5842)); await bkGo(5, bkV(108)); const z = await exp(), all = await ver(z.games[BK].pending.filter((e) => [dev(9004), dev(9005)].includes(e.d)).map((e) => ({ g: BK, d: e.d, t: e.t, ok: true, v: e.v }))); ok('煩悩：確かめ終わった分だけが、公開の表に出る', y.length > 0 && all.games[BK].all.map((e) => e.v).join() === [bkV(138), bkV(108)].join(), all.games[BK].all.map((e) => e.v)); }
  let x = await exp(); const P = x.games[BK].pending; ok('煩悩：確かめる分に、押し方の文字がつく', P.length > 0 && P.every((e) => e.c === BKC));
  x = await ver(P.map((e) => ({ g: BK, d: e.d, t: e.t, ok: e.d !== dev(9001), v: e.v }))); ok('煩悩：合わない記録は消える。同じ数なら、地面に近かった方が上。押し方は表から消える', x.games[BK].all.map((e) => e.v).join() === [bkV(138, 5000), bkV(138), bkV(109), bkV(108)].join() && x.games[BK].today.length === 4 && !x.games[BK].pending.length && !db.prepare("SELECT data FROM boards WHERE game = 'bonno-kienai'").all().some((r) => r.data.includes('"c"')), x.games[BK].all.map((e) => e.v));
}
// ナット削り：丸さと細さの2つの表・歴代だけ・押し方の文字つき
const NM = 'nut-kezuri', NH = NM + '-hoso', NC = '1.3t.3ck.w.' + 'gCHLxCHBfDJB'.repeat(6); // 押し方の文字（形だけ本物と同じ）
const nutGo = (g, i, v, extra = {}) => send({ g, v, c: NC, n: [i % 40, 5], d: dev(6000 + i), t: tok(), ...extra });
{ const long = (n) => '1.3t.3ck.zz.' + 'B'.repeat(n);
  ok('ナット：押し方がない・形がちがう・長すぎる・刻みの数がおかしい記録は断る', (await Promise.all([{ c: undefined }, { c: '1.<b>' }, { c: long(3700) }, { c: '1.k0.3ck.w.' + 'B'.repeat(40) }, { c: '1.3t.2.w.' + 'B'.repeat(40) }, { c: '1.3t.zzzz.w.' + 'B'.repeat(40) }, { c: '1.3t.3ck.w.BBB' }, { c: '1.3t.3ck.w.あ' }].flatMap((x) => [nutGo(NM, 1, 9000, x), nutGo(NH, 1, 1096000, x)]))).every((r) => r.why === 'value'));
  ok('ナット：ありえない丸さ・細さは断る（99.9％こえ・0.3mmより細い・整数でない）', (await Promise.all([nutGo(NM, 1, 9991), nutGo(NM, 1, 90.5), nutGo(NH, 1, 1097001), nutGo(NH, 1, 9000), nutGo(NM, 1, 1096000)])).every((r) => r.why === 'value'));
  ok('ナット：始まりの線は、丸さ70％・細さ2.0000mm', (await nutGo(NM, 1, 6999)).why === 'line' && (await nutGo(NH, 1, 1079999)).why === 'line');
  ok('ナット：8KBをこえる送信は断る。4KBをこえる長い押し方は通る', (await nutGo(NM, 1, 9000, { pad: 'x'.repeat(8000) })).st === 413 && (await nutGo(NM, 90, 7001, { c: long(3500), pad: 'x'.repeat(1500) })).saved === true);
  const a = await nutGo(NM, 1, 9738), b = await nutGo(NH, 1, 1096582), c = await nutGo(NM, 2, 9120), d = await nutGo(NH, 3, 1096999); ok('ナット：丸さと細さは別の表の、歴代だけにのる', a.saved && b.saved && c.all.mine.v === 9120 && d.saved && !a.today.list.length && a.today.mine === null);
  ok('ナット：低い記録は残さない', (await nutGo(NM, 1, 9700)).saved === false && (await nutGo(NH, 1, 1096000)).saved === false);
  let x = await exp(); ok('ナット：確かめ前は公開に出ず、押し方つきで自動処理へ渡る', !x.games[NM].all.length && !x.games[NH].all.length && x.games[NM].pending.length === 3 && x.games[NH].pending.length === 2 && x.games[NH].pending.every((p) => p.c === NC));
  for (const g of [NM, NH]) x = await ver(x.games[g].pending.map((p) => ({ g, d: p.d, t: p.t, ok: p.v !== 1096999, v: p.v })));
  ok('ナット：合った記録だけが、上から順に出る。押し方は表から消える', x.games[NM].all.map((e) => e.v).join() === '9738,9120,7001' && x.games[NH].all.map((e) => e.v).join() === '1096582' && !x.games[NM].pending.length && !db.prepare("SELECT data FROM boards WHERE game = 'nut-kezuri'").get().data.includes('"c"'));
  for (let i = 0; i < 120; i++) await nutGo(NM, 100 + i, 9000 + i); x = await exp(); x = await ver(x.games[NM].pending.map((p) => ({ g: NM, d: p.d, t: p.t, ok: true, v: p.v })));
  ok('ナット：100件をこえたら100位が線。同じ記録は送れない', x.games[NM].all.length === 100 && x.games[NM].line === x.games[NM].all[99].v && (await nutGo(NM, 400, x.games[NM].line)).why === 'line' && (await nutGo(NM, 401, x.games[NM].line + 1)).saved === true, x.games[NM].line);
  x = await exp(); await ver(x.games[NM].pending.map((p) => ({ g: NM, d: p.d, t: p.t, ok: true, v: p.v }))); }
// 障子ぶち抜き：いつもの障子（歴代だけ・整理券つき）と、今日の障子（今日だけ・整理券なし）。どちらも動きつき
const BS = 'shoji-buchinuki', BD = BS + '-day', bs36 = (x) => x.toString(36), bsCode = (n, { r = 0, a = 0, f = 0, k = 200, body = 'q'.repeat(900) } = {}) => `1.${bs36(n)}.${bs36(r)}.${bs36(a)}.${f}.${bs36(k)}.${body}`, bsV = (m, y = 1200000) => m * 1e9 + y;
const bsGo = (i, v, o = {}) => { const m = Math.floor(v / 1e9), { n = Math.ceil(m / 18 * 120), late = 0, r = 0, ...x } = o, t = tok(); tsAt[t] = clock - ((n - r) / 120 + 6 + late) * 1000; return send({ g: BS, v, c: bsCode(n, { r, a: r ? 777 : 0 }), n: [i % 40, 8], d: dev(8000 + i), t, ...x }); };
const bsDay = (i, v, o = {}) => { const m = Math.floor(v / 1e9), { n = Math.ceil(m / 18 * 120), ...x } = o; return send({ g: BD, day: dayNow(), v, c: bsCode(n), n: [i % 40, 9], d: dev(8000 + i), t: tok(), ...x }); };
// 観客の波でサーフィン（今日と歴代の両方・動きつき・整理券の時間・はじめの4分まで）
const MI = 'mou-ippo', MB = 'mou-ippo-ushiro', miCode = (n, { k = 900, st = 0, body = 'A'.repeat(3000) } = {}) => `1.${bs36(n)}.${bs36(k)}.${st}0gb${body}`, miGo = (i, v, { g = MI, n = 2900, c, ...x } = {}) => send({ g, v, c: c === undefined ? miCode(n, { st: g === MB ? 1 : 0, ...x }) : c, n: [1, 2], d: dev(8000 + i), t: tok() });
const WG = 'kankyaku-surfin', wgCode = (n, { r = 0, a = 0, k = 200, seats = '0rs1k2', last = '4t1c', body = 'q'.repeat(3000) } = {}) => `1.${bs36(n)}.${bs36(r)}.${bs36(a)}.${bs36(k)}.${seats}.${last}.${body}`;
const wgGo = (i, v, o = {}) => { const { n = Math.min(28800, Math.ceil(v / 3 / 22 * 120)), late = 0, r = 0, rest = .08, code = {}, ...x } = o, t = tok(); tsAt[t] = clock - ((n - r) / 120 * (1 + rest) + 6 + late) * 1000; return send({ g: WG, v, c: wgCode(n, { r, a: r ? 777 : 0, ...code }), n: [i % 40, 12], d: dev(9000 + i), t, ...x }); };
{ const YG = 'yuusha-ie', b36 = (x) => x.toString(36), code = (n, r = 0, body = 'A'.repeat(4800)) => `1.${b36(n)}.${b36(r)}.${b36(r ? 12345 : 0)}.${b36(2000)}.${body}`; clock += 864e5; clock = Math.floor(clock / 864e5) * 864e5 + 2 * 3600e3; await cron(); // 日本時間 11:00
  const ticks = (v) => (v >= 100000 ? 10800 : Math.ceil(v * 1.2)) + 60, send2 = (i, v, x = {}) => { const { late = 0, n = ticks(v), r = 0, ...y } = x, t = tok(); tsAt[t] = clock - ((n - r) / 120 + 6 + late) * 1000; return send({ g: YG, v, c: code(n, r), n: [i % 40, (i * 7) % 40], d: dev(i), t, ...y }); };
  const rows = () => db.prepare("SELECT * FROM replays WHERE game = 'yuusha-ie'").all(), seed = async (t) => new DataView(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nkw-seed:' + t))).getUint32(0);
  ok('勇者：始まりの線（30秒）より下は送れない', (await send2(1, 2999)).why === 'line' && rows().length === 0);
  const a1 = await send2(1, 7821); ok('勇者：5KBの動きつきで受けつけ、今日と歴代の両方にのる', a1.saved && a1.today.mine.r === 1 && a1.all.mine.r === 1 && rows().length === 1, [a1.today.mine, a1.all.mine]);
  const a2 = await send2(2, 101004), a3 = await send2(3, 153019), a4 = await send2(4, 153020); await send2(5, 8999); { const L = JSON.parse(db.prepare("SELECT data FROM boards WHERE game = 'yuusha-ie' AND kind = 'today'").get().data).map((e) => e.v); ok('勇者：逃げきった人が上。壺の％、紙一重の回数の順', a2.saved && a3.saved && a4.saved && L.join() === '153020,153019,101004,8999,7821', L); }
  ok('勇者：早すぎる送信（作り物）は断る', (await send2(6, 7821, { late: -10 })).why === 'time');
  ok('勇者：遊びながら整理券をもらった回も受けつける（その後の長さで見る）', (await send2(7, 7000, { r: 240 })).saved === true && (await send2(8, 7000, { r: 240, late: 40 })).why === 'time');
  ok('勇者：時間をのばした回（2倍の遅さ）は断る', (await send2(6, 153000, { late: 90 })).why === 'time');
  ok('勇者：刻みの数と記録が合わないと断る', (await send2(6, 7821, { n: 5000 })).why === 'value' && (await send2(6, 7821, { n: 12000 })).why === 'value');
  ok('勇者：ありえない記録は断る（逃げきらずに95秒・壺0％で逃げきり・紙一重999回・101％）', (await Promise.all([9500, 100010, 153999, 201000].map((v) => send2(6, v, { n: 10860 })))).every((r) => r.why === 'value'));
  ok('勇者：動きがない・形がちがう・番号の遅れすぎは断る', (await send2(6, 7821, { c: undefined })).why === 'value' && (await send2(6, 7821, { c: '1.<b>' })).why === 'value' && (await send2(6, 7821, { c: code(9500, 2401) })).why === 'value');
  ok('勇者：20KBをこえる送信は断る。ほかのゲームは4KBのまま', (await send2(6, 7821, { c: code(9500, 0, 'A'.repeat(20000)) })).st === 413 && (await send({ g: 'kono-kori', v: 9000, c: 'z'.repeat(6000), n: [1, 2], d: dev(1), t: tok() })).st === 413);
  const T9 = tok(); tsAt[T9] = clock - 90000; await send({ g: YG, v: 7900, c: code(9540), n: [1, 2], d: dev(9), t: T9 }); let x = await exp(); const P = x.games[YG].pending;
  ok('勇者：確かめ前は公開に出ず、動きと整理券の番号つきで自動処理へ渡る', x.games[YG].today.length === 0 && P.length === 7 && P.every((e) => e.c.length > 4000) && P.find((e) => e.d === dev(9)).s === (await seed(T9)), P.length);
  x = await ver(P.map((e) => ({ g: YG, d: e.d, t: e.t, ok: e.d !== dev(4), v: e.v })));
  ok('勇者：合わない1位は両方の表から消え、残りが順番どおり出る。動きは消える', x.games[YG].today[0].v === 153019 && x.games[YG].all[0].v === 153019 && x.games[YG].today.length === 6 && rows().length === 0 && !JSON.stringify(x).includes('AAAA'), x.games[YG].today.map((e) => e.v));
  ok('勇者：公開用の番号は、前と同じ作り方', x.games[YG].today[0].h === [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nkw-rank:' + dev(3))))].slice(0, 5).map((q) => q.toString(16).padStart(2, '0')).join(''));
  await send2(3, 160001); await send2(3, 170001); db.exec("DELETE FROM replays WHERE k LIKE '" + dev(3) + "%'"); x = await exp(); ok('勇者：動きがなくなった記録は、空で渡る（次で消える）', x.games[YG].pending.length === 1 && x.games[YG].pending[0].c === ''); await ver([{ g: YG, d: dev(3), t: x.games[YG].pending[0].t, ok: false, v: null }]);
  for (let i = 0; i < 40; i++) await send2(100 + i, 5000 + i); x = await exp(); ok('勇者：確かめる動きは1回24件まで。上の順位から', x.games[YG].pending.length === 24 && x.games[YG].pending[0].v === 5039 && JSON.stringify(x).length < 200000, [x.games[YG].pending.length, JSON.stringify(x).length]);
  await ver(x.games[YG].pending.map((e) => ({ g: YG, d: e.d, t: e.t, ok: true, v: e.v }))); x = await exp(); ok('勇者：残りは次の回で渡る', x.games[YG].pending.length === 16 && rows().length === 16);
  await ver(x.games[YG].pending.map((e) => ({ g: YG, d: e.d, t: e.t, ok: true, v: e.v }))); await send2(200, 8800); await send2(200, 8900); clock += 4 * 864e5; await cron(); await send2(201, 8000); x = await exp();
  await ver(x.games[YG].pending.map((e) => ({ g: YG, d: e.d, t: e.t, ok: true, v: e.v }))); ok('勇者：入れかわって使わなくなった古い動きも、いつか消える', rows().length === 0, rows().length);
  ok('勇者：日がかわると今日は空から、歴代は残る', x.games[YG].today.length === 0 && x.games[YG].all.length > 40, x.games[YG].all.length);
  let q = 0, big = 0; const p0 = env.DB.prepare; env.DB.prepare = (sql) => { q++; return p0(sql); };
  for (const k of [3, 4, 5]) await send({ g: 'sara-hajiki-' + k, v: sv(12, 30), c: mv(12, 30), n: [1, 2], d: dev(3100 + k), t: tok() }); await sub(970, 9905); await std(970, 9991); { const d = new Date(clock + 9 * 3600e3), jd = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), c = `1.4mo.p0.${'A'.repeat(5000)}`; await send({ g: 'shinpin-sofa', v: 8600, c, n: [1, 2], d: dev(3200), t: tok() }); await send({ g: 'shinpin-sofa-day', v: 8600, c, n: [1, 2], d: dev(3200), t: tok(), day: jd }); } await nutGo(NM, 500, 9801); await nutGo(NH, 500, 1096700); await bsGo(500, bsV(900)); await bsDay(500, bsV(900)); await wgGo(500, 9000); await miGo(500, 1990); await miGo(500, 1880, { g: MB }); await bkGo(500, bkV(150)); q = 0; await send2(300, 154000); big = q; x = await exp(); const e6 = q - big;
  const res = Object.entries(x.games).flatMap(([g, y]) => y.pending.map((z) => ({ g, d: z.d, t: z.t, ok: true, v: z.v }))), busy = Object.values(x.games).filter((y) => y.pending.length).length; let worst = 0; for (const g of new Set(res.map((r) => r.g))) { q = 0; await ver(res.filter((r) => r.g === g)); worst = Math.max(worst, q); } env.DB.prepare = p0; // 書き出しの道具と同じく、1ゲームずつ返す
  ok('16のゲームぜんぶに確かめ待ちがあっても、表の読み書きは1回50まで', busy === 16 && big <= 15 && e6 <= 40 && worst <= 45, { 表: busy, 受け取り: big, 書き出し: e6, 確かめ: worst }); }
// 障子ぶち抜きの確かめ（送り方は上の bsGo・bsDay）
{ db.exec("DELETE FROM boards WHERE game LIKE 'shoji-%'"); clock += 864e5; clock = Math.floor(clock / 864e5) * 864e5 + 2 * 3600e3; await cron(); const V = bsV(427), all = async (o) => (await Promise.all(o.flatMap((x) => [bsGo(1, V, x), bsDay(1, V, x)])));
  ok('障子：動きがない・形がちがう・長すぎる記録は断る', (await all([{ c: undefined }, { c: '1.<b>' }, { c: bsCode(72001) }, { c: bsCode(3000, { k: 3001 }) }, { c: bsCode(3000, { f: 2 }) }, { c: bsCode(3000, { body: 'あ' }) }])).every((x) => x.why === 'value'));
  ok('障子：ありえない速さ・整数でない・6m以下の記録は断る', (await Promise.all([bsGo(1, V, { n: 900 }), bsDay(1, V, { n: 900 }), bsGo(1, V + .5), bsGo(1, 6e9, { n: 200 }), bsGo(1, 3e13, { n: 70000 })])).every((x) => x.why === 'value'));
  ok('障子：今日の障子では、整理券の並び・はじめのおまけは使えない', (await bsDay(1, V, { c: bsCode(3000, { r: 5, a: 9 }) })).why === 'value' && (await bsDay(1, V, { c: bsCode(3000, { a: 9 }) })).why === 'value' && (await bsDay(1, V, { c: bsCode(3000, { f: 1 }) })).why === 'value');
  ok('障子：始まりの線は、いつもの障子100m・今日の障子50m', (await bsGo(1, bsV(91, 9e6))).why === 'line' && (await bsDay(1, bsV(49, 9e6))).why === 'line');
  ok('障子：早すぎる送信・時間をのばした回は断る（いつもの障子だけ）', (await bsGo(1, V, { late: -12 })).why === 'time' && (await bsGo(1, V, { late: 90 })).why === 'time' && (await bsGo(1, V, { r: 600, late: 40 })).why === 'time');
  ok('障子：20KBをこえる送信は断る', (await bsGo(1, V, { c: bsCode(3000, { body: 'A'.repeat(20000) }) })).st === 413);
  const a = await bsGo(1, V), b = await bsGo(2, bsV(427, 1200001), { r: 600 }), c = await bsGo(3, bsV(441, 5000), { r: 1, late: 28 }); ok('障子：いつもの障子は、歴代だけにのる。遊びながら整理券をもらった回も受けつける', a.saved && b.saved && c.saved && !a.today.list.length && a.today.mine === null);
  ok('障子：距離が先、同じ距離なら請求額の大きい方が上', JSON.parse(db.prepare("SELECT data FROM boards WHERE game = ? AND kind = 'all'").get(BS).data).map((e) => e.v).join() === [bsV(441, 5000), bsV(427, 1200001), V].join());
  let x = await exp(); const P = x.games[BS].pending; ok('障子：確かめ前は公開に出ず、動きと整理券の番号つきで自動処理へ渡る', !x.games[BS].all.length && P.length === 3 && P.every((e) => e.c.length > 900 && e.s > 0 && !e.day)); x = await ver(P.map((e) => ({ g: BS, d: e.d, t: e.t, ok: e.v !== bsV(441, 5000), v: e.v })));
  ok('障子：合わない1位は消え、動きも消える', x.games[BS].all.map((e) => e.v).join() === [bsV(427, 1200001), V].join() && !db.prepare('SELECT COUNT(*) n FROM replays WHERE game = ?').get(BS).n);
  ok('障子：今日の障子は、日付がない・前の日の記録を断る', (await bsDay(1, V, { day: undefined })).why === 'day' && (await bsDay(1, V, { day: dayNow() - 1 })).why === 'day'); const d1 = dayNow(); await bsDay(1, V); await bsDay(2, bsV(203));
  x = await exp(); ok('障子：今日の障子は、日付つきで渡る', x.games[BD].pending.length === 2 && x.games[BD].pending.every((e) => e.day === d1)); x = await ver(x.games[BD].pending.map((e) => ({ g: BD, d: e.d, t: e.t, ok: true, v: e.v }))); ok('障子：今日の障子は、今日だけにのる', x.games[BD].today.map((e) => e.v).join() === [V, bsV(203)].join() && !x.games[BD].all.length);
  clock += 864e5; await cron(); x = await exp(); ok('障子：次の日は空から。きのうの1位は残り、歴代はそのまま', !x.games[BD].today.length && x.games[BD].line === 50e9 && x.games[BD].yday.v === V && x.games[BS].all.length === 2); }
// もう一歩、前へ。の確かめ（送り方は上の miGo）
{ db.exec("DELETE FROM boards WHERE game LIKE 'mou-ippo%'"); clock += 864e5; clock = Math.floor(clock / 864e5) * 864e5 + 2 * 3600e3; await cron(); const rows = () => db.prepare("SELECT COUNT(*) n FROM replays WHERE game LIKE 'mou-ippo%'").get().n; db.exec("DELETE FROM replays WHERE game LIKE 'mou-ippo%'"); // 日本時間 11:00
  ok('的：動きがない・形がちがう・長すぎる記録は断る', (await Promise.all([{ c: null }, { c: '1.<b>' }, { n: 4201 }, { n: 90 }, { k: 0 }, { k: 9000 }, { body: 'あ' }].map((x) => miGo(1, 1900, x)))).every((x) => x.why === 'value'));
  ok('的：22秒をこえる・1秒より少ない・整数でない記録は断る', (await Promise.all([2201, 99, 1900.5].map((v) => miGo(1, v)))).every((x) => x.why === 'value'));
  ok('的：始まりの線は8秒', (await miGo(1, 799)).why === 'line' && (await miGo(1, 799, { g: MB })).why === 'line' && rows() === 0);
  const a = await miGo(1, 1700), b = await miGo(2, 1956), c = await miGo(3, 1800, { g: MB }); ok('的：一歩まえは今日と歴代の両方、一歩うしろは歴代だけにのる', a.saved && b.saved && c.saved && b.today.mine.r === 1 && b.all.mine.r === 1 && c.today.mine === null && c.all.mine.r === 1 && rows() === 3);
  let x = await exp(); ok('的：確かめ前は公開に出ず、動きつきで自動処理へ渡る', !x.games[MI].today.length && !x.games[MB].all.length && x.games[MI].pending.length === 2 && x.games[MI].pending.every((e) => e.c.length > 3000)); await ver(x.games[MB].pending.map((e) => ({ g: MB, d: e.d, t: e.t, ok: true, v: e.v }))); x = await ver(x.games[MI].pending.map((e) => ({ g: MI, d: e.d, t: e.t, ok: e.v !== 1956, v: e.v })));
  ok('的：合わない1位は両方の表から消え、動きも消える', x.games[MI].today.map((e) => e.v).join() === '1700' && x.games[MI].all.map((e) => e.v).join() === '1700' && x.games[MB].all.map((e) => e.v).join() === '1800' && rows() === 0);
  clock += 864e5; await cron(); x = await exp(); ok('的：次の日は、今日だけ空から', !x.games[MI].today.length && x.games[MI].all.length === 1 && x.games[MB].all.length === 1); }
// 観客の波でサーフィンの確かめ（送り方は上の wgGo）
{ db.exec("DELETE FROM boards WHERE game = 'kankyaku-surfin'"); clock += 864e5; clock = Math.floor(clock / 864e5) * 864e5 + 2 * 3600e3; await cron(); const V = 5400, rows = () => db.prepare('SELECT COUNT(*) n FROM replays WHERE game = ?').get(WG).n; // 日本時間 11:00
  ok('波：動きがない・形がちがう・4分をこえる・席が31人・動きの数が多すぎる記録は断る', (await Promise.all([{ c: undefined }, { c: '1.<b>' }, { c: wgCode(28801) }, { code: { seats: '0rs'.repeat(31) } }, { code: { seats: '0r' } }, { code: { k: 20000 } }, { code: { body: 'あ' } }, { code: { last: '' } }].map((x) => wgGo(1, V, x)))).every((x) => x.why === 'value'));
  ok('波：ありえない人数は断る（3人ずつでない・速すぎる・おそすぎる・上限こえ・整数でない）', (await Promise.all([[V + 1], [V, { n: 7000 }], [V, { n: 11000 }], [21603, { n: 28800 }], [V + .5], [0, { n: 60 }]].map(([v, o]) => wgGo(1, v, o)))).every((x) => x.why === 'value'));
  ok('波：始まりの線は1000人', (await wgGo(1, 999)).why === 'line' && rows() === 0);
  ok('波：早すぎる送信・時間をのばした回・整理券のおくれすぎは断る', (await wgGo(1, V, { late: -20 })).why === 'time' && (await wgGo(1, V, { late: 95 })).why === 'time' && (await wgGo(1, V, { r: 600, late: 60 })).why === 'time' && (await wgGo(1, V, { r: 2401 })).why === 'value');
  const a = await wgGo(1, V), b = await wgGo(2, 18000, { n: 28800, rest: .16, late: 14 }), c = await wgGo(3, 9000, { r: 600, rest: .16 }), d = await wgGo(4, 9003, { code: { seats: '', last: '0' } });
  ok('波：今日と歴代の両方にのる。4分ぴったりの回・止めとスローで長くなった回・遊びながら整理券をもらった回・はじめての人も受けつける', [a, b, c, d].every((x) => x.saved && x.today.mine && x.all.mine) && rows() === 4, [a, b, c, d].map((x) => x.why || x.today.mine.v));
  ok('波：20KBをこえる送信は断る', (await wgGo(5, V, { code: { body: 'A'.repeat(20000) } })).st === 413);
  let x = await exp(); const P = x.games[WG].pending; ok('波：確かめ前は公開に出ず、動きと整理券の番号つきで自動処理へ渡る', !x.games[WG].today.length && P.length === 4 && P.every((e) => e.c.length > 3000 && e.s > 0)); x = await ver(P.map((e) => ({ g: WG, d: e.d, t: e.t, ok: e.v !== 18000, v: e.v })));
  ok('波：合わない1位は両方の表から消え、動きも消える', x.games[WG].today.map((e) => e.v).join() === '9003,9000,5400' && x.games[WG].all.length === 3 && rows() === 0);
  clock += 864e5; await cron(); x = await exp(); ok('波：次の日は空から（朝の線は、きのうのいちばん下）。歴代は残る', !x.games[WG].today.length && x.games[WG].line === 5400 && x.games[WG].all.length === 3, x.games[WG].line);
  clock += 2 * 3600e3; x = await exp(); ok('波：正午に100人いなければ、線はなくなる', x.games[WG].line === 3 && (await wgGo(6, 300)).saved === true, x.games[WG].line); }
// 自分で打つ名前（ひらがな・カタカナ6文字まで）。使えない言葉の一覧は、見本のおだやかな言葉で試す（本物の一覧は、公開の置き場に書かない）
{ const nm = (i, s, x = {}, h = {}) => W.fetch(req('/api/rank/name', { method: 'POST', headers: { 'content-type': 'application/json', 'x-nk-rank': '1', ...h }, body: JSON.stringify({ d: dev(i), n: [3, 4], s, t: tok(), ...x }) }), env).then(async (r) => ({ st: r.status, ...(await r.json()) }));
  const setNg = (l) => db.prepare("INSERT INTO meta (k, v) VALUES ('ng', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(typeof l === 'string' ? l : JSON.stringify(l)), row = (i) => db.prepare('SELECT * FROM names WHERE d = ?').get(dev(i)), YG = 'yuusha-ie';
  const find = (g, kind, i) => { const r = db.prepare('SELECT data FROM boards WHERE game = ? AND kind = ?').get(g, kind); return r && JSON.parse(r.data).find((e) => e.d === dev(i)); };
  clock += 864e5; clock = Math.floor(clock / 864e5) * 864e5 + 5 * 3600e3; await cron();
  ok('名前：一覧がまだない時は、打つ名前を受けつけない（言葉を選ぶ方は通る）', (await nm(5000, 'しろくま')).why === 'busy' && (await nm(5000, '')).ok === true && row(5000).s === '');
  setNg('こわれた一覧'); ok('名前：一覧がこわれている時も受けつけない', (await nm(5000, 'しろくま')).why === 'busy');
  setNg(['ばつ', '^まる', 'しかく$', '=さんかく', '+まるた', '+ばつぐん', 'びっくり', 'ー', '^っ', '変な行', 5]);
  await sub(5001, 9950); await std(5001, 9992); { const t = tok(); tsAt[t] = clock - (9600 / 120 + 6) * 1000; await send({ g: YG, v: 7950, c: `1.${(9600).toString(36)}.0.0.1jk.` + 'A'.repeat(100), n: [1, 2], d: dev(5001), t }); }
  const rev0 = (await exp()).rev, r1 = await nm(5001, ' しろ　くま '); const e1 = await exp();
  ok('名前：のっている記録の名前が、全部の表で変わる（4つの表・3つのゲーム）', r1.ok && r1.s === 'しろくま' && r1.hit === 4 && [[DG, 'today'], ['kono-kori', 'all'], [YG, 'today'], [YG, 'all']].every(([g, k]) => find(g, k, 5001).s === 'しろくま' && find(g, k, 5001).n[0] === 3), r1);
  ok('名前：変わった事が、書き出しに伝わる', e1.rev > rev0 && db.prepare("SELECT v FROM meta WHERE k = 'dirty'").get().v === '1');
  await ver(Object.entries(e1.games).flatMap(([g, x]) => x.pending.map((y) => ({ g, d: y.d, t: y.t, ok: true, v: y.v })))); const e2 = await exp();
  ok('名前：公開のファイルに名前が出る。言葉の番号もそのまま（前の部品でも表示できる）', [e2.games[DG].today, e2.games['kono-kori'].all, e2.games[YG].today, e2.games[YG].all].every((l) => { const e = l.find((x) => x.s === 'しろくま'); return e && e.n[0] === 3 && e.n[1] === 4; }));
  ok('名前：確かめる動きは、名前とまざらない', !JSON.stringify(e2).includes(dev(5001)));
  { const s = await sub(5001, 9960); ok('名前：次の記録にも、同じ名前がつく（送った側の言い分は使わない）', s.today.list.find((x) => x.me).s === 'しろくま' && (await sub(5001, 9965, { s: 'ばつ' })).today.list.find((x) => x.me).s === 'しろくま'); }
  const why = async (list, w) => { const o = []; for (const x of list) { clock += 864e5; const r = await nm(5002, x); if (r.why !== w && !(w === 'ok' && r.ok)) o.push(x + ':' + (r.why || 'ok')); } return o; };
  let bad = await why(['', 'あいうえおかき', 'abc', '山田', 'しろ!', 'ーーー', '<b>', 'あ'.repeat(50), '1い'].slice(1), 'form'); ok('名前：形がちがう物は断る（7文字・英字・漢字・記号・のばす棒だけ）', !bad.length, bad);
  bad = await why(['ばつ', 'バツ', 'ﾊﾞﾂ', 'ばーつ', 'ばっつ', 'ばぁつ', 'おばつだ', 'ばばつつ', 'まるこ', 'まーる', 'ましかく', 'さんかく', 'サンカク', 'びっくり', 'ビックリだ', 'ばつまるた'], 'ng'); ok('名前：使えない言葉と、その書きかえを断る', !bad.length, bad);
  bad = await why(['しろくま', 'シロクマ', 'くまー', 'ゔぃーな', 'だるまる', 'しかくい', 'さんかくだ', 'まるた', 'ばつぐん', 'びくり', 'あっあ', 'ｸﾛﾈｺ'], 'ok'); ok('名前：ふつうの名前は通す（始まりだけ・終わりだけ・ぴったりだけ・見のがす、も決まりどおり）', !bad.length, bad);
  ok('名前：断られても、前の名前は残る', row(5002).s === 'クロネコ' && (await nm(5002, 'ばつ')).why === 'ng' && row(5002).s === 'クロネコ');
  clock += 864e5; const many = []; for (let i = 0; i < 11; i++) many.push((await nm(5003, 'くま')).why || 'ok'); ok('名前：1日10回まで。11回目は断り、次の日はまた変えられる', many.filter((x) => x === 'ok').length === 10 && many[10] === 'many', many.length); clock += 864e5; ok('名前：次の日', (await nm(5003, 'くま')).ok);
  ok('名前：券・目印・番号がおかしい物は断る', (await nm(5004, 'くま', { t: 'bad' })).why === 'human' && (await nm(5004, 'くま', {}, { 'x-nk-rank': '0' })).st === 400 && (await nm(5004, 'くま', { n: [40, 0] })).st === 400 && (await nm(5004, 'くま', { d: "a' OR 1=1" })).st === 400 && !row(5004) && (await W.fetch(req('/api/rank/name'), env)).status === 400);
  ok('名前：出禁の端末は変えられない', (await nm(501, 'くま')).why === 'ban');
  ok('名前：言葉を選び直すと、打った名前は消える', (await nm(5001, '', { n: [7, 8] })).ok && !('s' in find('kono-kori', 'all', 5001)) && find('kono-kori', 'all', 5001).n[0] === 7);
  await nm(5001, 'わるいこ'); const L = await adm({ op: 'names' }); ok('管理：打たれた名前が新しい順に見られる', L.ok && L.names[0].s === 'わるいこ' && (await adm({ op: 'names' }, 'x')).st === 401, L.names.length);
  ok('管理：名前だけ消せる。記録は残り、その言葉も次から断る', (await adm({ op: 'unname', d: dev(5001), word: 'わるいこ' })).ok && !('s' in find('kono-kori', 'all', 5001)) && find('kono-kori', 'all', 5001).v === 9992 && (await nm(5005, 'わるいこ')).why === 'ng');
  ok('管理：打てなくした端末は、言葉を選ぶ方だけ使える', (await adm({ op: 'unname', d: dev(5001), stop: true })).ok && (await nm(5001, 'くま')).why === 'stop' && (await nm(5001, '')).ok === true);
  ok('管理：一覧を直せる（形のおかしい行は入らない）', (await adm({ op: 'ng', list: ['ばつ', ' ^まる ', 'abc', '', 'ばつ', '=さんかく', '+まるた'] })).count === 4 && (await nm(5006, 'ばつ')).why === 'ng');
  await Promise.all([std(5007, 9993), nm(5007, 'どうじ'), std(5008, 9994), nm(5008, 'いっしょ')]); ok('名前：記録と名前が同時に来ても、記録は消えない', find('kono-kori', 'all', 5007).v === 9993 && find('kono-kori', 'all', 5008).v === 9994);
  { const c0 = cutB; clock = Math.floor(clock / 864e5) * 864e5 + 4 * 3600e3; await cron(); await sub(5009, 9999, { c: c0 }); await nm(5009, 'いちばん'); let x = await exp(); await ver(x.games[DG].pending.map((e) => ({ g: DG, d: e.d, t: e.t, ok: true, v: e.v }))); clock += 864e5; await cron(); x = await exp(); ok('名前：昨日の1位にも出る', x.games[DG].yday.s === 'いちばん' && x.games[DG].yday.v === 9999); await nm(5009, 'かえた'); x = await exp(); ok('名前：昨日の1位の名前も変わる', x.games[DG].yday.s === 'かえた'); }
  let q = 0; const p0 = env.DB.prepare; env.DB.prepare = (sql) => { q++; return p0(sql); }; await nm(5001, ''); env.DB.prepare = p0; ok('名前：表の読み書きは1回50まで', q <= 40, q); }
console.log(ng ? `\n${ng} 件 NG` : '\n全部OK');
process.exit(ng ? 1 : 0);
