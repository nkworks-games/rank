// 手元の通し試験：受付係（node:sqlite の表）＋ゲームのページ＋公開ファイルを1つのサーバーで出す
import http from 'node:http'; import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const W = (await import('../src/index.js')).default;
const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const D1 = { prepare(sql) { const st = db.prepare(sql); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) || null; }, async run() { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; }, async all() { return { results: st.all(...a) }; } }; return o; } };
const env = { DEBUG: 1, DB: D1, TURNSTILE_SECRET: 'sec', GH_TOKEN: 'ght', GH_REPO: 'nkworks-games/rank', EXPORT_KEY: 'exp-key', ADMIN_KEY: 'adm-key' };
const realNow = Date.now.bind(Date), realFetch = globalThis.fetch, used = new Set(); // 人間確認の券は1回きり。「good-取った時刻-…」の形なら、その時刻を返す
globalThis.fetch = async (url, init) => { if (String(url).includes('turnstile')) { const tok = init.body.get('response'), ok = tok.startsWith('good') && !used.has(tok); used.add(tok); return new Response(JSON.stringify({ success: ok, hostname: 'nkworks-games.com', action: 'rank', challenge_ts: new Date(+tok.split('-')[1] || Date.now()).toISOString() })); } if (String(url).includes('api.github.com')) return new Response(null, { status: 204 }); return realFetch(url, init); };
const GAME = process.env.GAME_HTML, SITE_DIR = process.env.SITE_DIR;
http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/__clock') { const ms = Number(u.searchParams.get('add')) || 0; Date.now = () => realNow() + ms; await W.scheduled({}, env, { waitUntil: (p) => p }); s.end('ok'); return; } // 時計を進めて、0時の切りかえを試す
  if (u.pathname.startsWith('/api/rank/')) { const body = ['POST'].includes(q.method) ? await new Promise((r) => { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => r(b)); }) : undefined; const r = await W.fetch(new Request('https://nkworks-games.com' + q.url, { method: q.method, headers: q.headers, body }), env); s.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'text/plain' }); s.end(await r.text()); return; }
  if (u.pathname === '/kono-kori/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(GAME)); return; }
  if (u.pathname === '/sara-hajiki/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.SARA_HTML)); return; }
  if (u.pathname === '/yuusha-ie/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.YUUSHA_HTML)); return; }
  if (u.pathname === '/nut-kezuri/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.NUT_HTML)); return; }
  if (u.pathname === '/shinpin-sofa/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.SOFA_HTML)); return; }
  if (u.pathname === '/mou-ippo/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.MOU_HTML)); return; }
  if (u.pathname === '/bonno-kienai/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.BONNO_HTML)); return; }
  if (u.pathname === '/kankyaku-surfin/') { s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(process.env.KANKYAKU_HTML)); return; }
  if (u.pathname === '/assets/nk-rank.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); s.end(fs.readFileSync(new URL('../../client/nk-rank.js', import.meta.url))); return; }
  if (u.pathname.startsWith('/rank/')) { const f = SITE_DIR + '/' + u.pathname.slice(6); if (fs.existsSync(f)) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(fs.readFileSync(f)); return; } }
  s.writeHead(404); s.end('nf');
}).listen(Number(process.env.PORT || 8787), () => console.log('ready'));
