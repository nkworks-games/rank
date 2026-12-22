// N.K. Works ランキングの受付係（Cloudflare Workers）
// 文書「お金がかからないランキングの付け方」の「作る時の決まり」どおり。入口は nkworks-games.com/api/rank/*
//   POST /api/rank/submit   … ゲームから記録を受け取る（人間確認の券・形・線・1端末1記録を確かめて表へ）
//   GET  /api/rank/export   … 自動処理（GitHub Actions）が表の中身を受け取る（GitHub の身分証で確かめる）
//   POST /api/rank/verify   … 自動処理が切り方を再生した結果を返す（合わない記録を消す）
//   GET/POST /api/rank/admin … 自分用の管理ページ（合言葉つき）
//   タイマー（1分ごと）     … 日付の切りかえと、変わった時だけ自動処理を呼ぶ

// ===== [SEC:GAMES] =====  ゲームごとの決まり（足す時はここに1つ足す）
// order: 'high'＝大きいほど上 / 'low'＝小さいほど上。v は整数（kono-kori は ％×100、例 9716＝97.16％）
// boards: 書かない＝今日と歴代の両方 / 'all'＝歴代だけ / 'day'＝今日だけ（毎日お題が変わるゲーム。送る時に day（例 20261222）が要る。昨日の1位の切り方も書き出す）
const GAMES = {
  'kono-kori': { order: 'high', min: 0, max: 10000, cuts: 3, timeCheck: null, firstLine: 8000, replay: true, boards: 'all' },     // 定番の氷（歴代だけ）
  'kono-kori-day': { order: 'high', min: 0, max: 10000, cuts: 3, timeCheck: null, firstLine: 7000, replay: true, boards: 'day' }, // 今日の氷（毎日0時に形が変わる）
};
// 皿はじき（-3＝ふつう、-4＝チャレンジ・歴代だけ）。v は 打数×100000＋1/100秒（1104822＝11打 48.22秒）。小さいほど上。
// moves：打った時刻と場所の列（max＝打数の上限、gap＝打つ間のいちばん短い刻み、hz＝1秒の刻み）。始まりの線は、目標の打数まで
const SARA = (hits, most = 60) => ({ order: 'low', min: 500000, max: most * 100000 + 99999, moves: { max: most, gap: 10, hz: 240 }, timeCheck: null, firstLine: hits * 100000 + 99999, replay: true, boards: 'all' });
GAMES['sara-hajiki-3'] = SARA(48); GAMES['sara-hajiki-4'] = SARA(60); GAMES['sara-hajiki-5'] = SARA(100, 100);
const KINDS = (g) => (g.boards === 'all' ? ['all'] : g.boards === 'day' ? ['today', 'yday'] : ['today', 'all', 'yday']); // そのゲームが持つ表だけを読む（1回に使える表の読み書きは50まで）
const NAME_A = 40, NAME_B = 40;        // 名前の言葉の数（nk-rank.js の言葉の数と同じにする）
const KEEP = 300, SHOW = 100;          // 表に持つ数・公開する数
const MAX_BODY = 4096;
const SITE_HOST = 'nkworks-games.com';
const TZ_MS = 9 * 3600 * 1000;         // 日本時間

// ===== [SEC:UTIL] =====
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const dayOf = (ms) => { const d = new Date(ms + TZ_MS); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
const hourOf = (ms) => new Date(ms + TZ_MS).getUTCHours();
const better = (g) => (a, b) => (g.order === 'low' ? a.v - b.v : b.v - a.v) || a.t - b.t; // 同じ記録なら先に出した人が上
const beats = (g, a, b) => (g.order === 'low' ? a < b : a > b);
async function hashId(d) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nkw-rank:' + d)); return [...new Uint8Array(h)].slice(0, 5).map((x) => x.toString(16).padStart(2, '0')).join(''); }
const nap = (n) => new Promise((r) => setTimeout(r, 5 + Math.random() * 25 * (n + 1))); // 版番号がずれた時は、少し待ってやり直す
function authed(req, key) { const a = req.headers.get('authorization') || ''; return !!key && a === 'Bearer ' + key; }
// 自動処理（GitHub Actions）の本人確認：GitHub が出す身分証（OIDC の JWT）を確かめる。合言葉を持たなくてよい
const OIDC_ISS = 'https://token.actions.githubusercontent.com', OIDC_AUD = 'nkw-rank';
let jwks = null, jwksAt = 0;
const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function githubJob(req, env, now) {
  const a = req.headers.get('authorization') || ''; if (!a.startsWith('Bearer ')) return false;
  const tok = a.slice(7), parts = tok.split('.');
  if (parts.length !== 3) return authed(req, env.EXPORT_KEY); // 手元の試験用：合言葉が入っている時だけ使える
  try {
    const head = JSON.parse(new TextDecoder().decode(b64u(parts[0]))), body = JSON.parse(new TextDecoder().decode(b64u(parts[1])));
    if (head.alg !== 'RS256' || body.iss !== OIDC_ISS || body.aud !== OIDC_AUD || body.repository !== env.GH_REPO || !(body.exp * 1000 > now) || !(body.nbf ? body.nbf * 1000 <= now + 60000 : true)) return false;
    if (!jwks || now - jwksAt > 3600000 || !jwks.find((k) => k.kid === head.kid)) { jwks = (await (await fetch(OIDC_ISS + '/.well-known/jwks')).json()).keys; jwksAt = now; }
    const jwk = jwks.find((k) => k.kid === head.kid); if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  } catch { return false; }
}
function decCuts(s, n) { // 切り方の文字（36進数を . と _ でつないだ物）を数に戻す。形がちがえば null（n 回より少なく終わることもある）
  if (typeof s !== 'string' || s.length > 400 || !/^[0-9a-z.\-_]+$/.test(s)) return null;
  const c = s.split('_').map((p) => p.split('.').map((v) => parseInt(v, 36) / 1e4));
  if (c.length > n || c.some((p) => p.length !== 4 || p.some((v) => !Number.isFinite(v) || Math.abs(v) > 20))) return null;
  return c;
}

function okMoves(s, v, m) { // 打った列（[前の一打からの刻み.横.縦] を _ でつないだ36進数）の形と、打数・時間のつじつま。本当に落ちるかは自動処理が再生して確かめる
  if (typeof s !== 'string' || s.length > 1600) return false;
  const a = s.split('_'), hits = Math.floor(v / 100000), cs = v % 100000; let sum = 0;
  if (a.length !== hits || hits > m.max) return false;
  for (let i = 0; i < a.length; i++) {
    if (!/^[0-9a-z]{1,5}\.-?[0-9a-z]{1,3}\.-?[0-9a-z]{1,3}$/.test(a[i])) return false;
    const [w, x, y] = a[i].split('.').map((n) => parseInt(n, 36));
    if ((i ? w < m.gap : w !== 0) || Math.abs(x) > 2200 || Math.abs(y) > 2200) return false;
    sum += w;
  }
  const last = Math.round(sum * 100 / m.hz);
  return cs === 99999 || (cs >= last - 1 && cs <= last + 300); // 最後の一打から3秒以内に落ちる
}

// ===== [SEC:BOARD] =====  1ゲーム3行（today・yday・all）。1行にランキング全体を JSON で持つ
async function readBoard(env, game, kind) {
  const r = await env.DB.prepare('SELECT day, data, ver FROM boards WHERE game = ? AND kind = ?').bind(game, kind).first();
  return r ? { day: r.day, list: JSON.parse(r.data), ver: r.ver, exists: true } : { day: 0, list: [], ver: 0, exists: false };
}
async function writeBoard(env, game, kind, b) { // 版番号を確かめてから上書きする（同時に2件来ても片方が消えない）
  const data = JSON.stringify(b.list);
  if (!b.exists) {
    const r = await env.DB.prepare('INSERT OR IGNORE INTO boards (game, kind, day, data, ver) VALUES (?, ?, ?, ?, 1)').bind(game, kind, b.day, data).run();
    return r.meta.changes === 1;
  }
  const r = await env.DB.prepare('UPDATE boards SET day = ?, data = ?, ver = ver + 1 WHERE game = ? AND kind = ? AND ver = ?').bind(b.day, data, game, kind, b.ver).run();
  return r.meta.changes === 1;
}
async function getMeta(env, k, def) { const r = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind(k).first(); return r ? r.v : def; }
async function setMeta(env, k, v) { await env.DB.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, String(v)).run(); }
async function markDirty(env) { await setMeta(env, 'dirty', '1'); await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('rev', '1') ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1").run(); }

async function rollover(env, game, now) { // 日本時間の0時で、今日→昨日へ
  const today = dayOf(now);
  if (GAMES[game].boards === 'all') return { day: today, list: [], ver: 0, exists: false }; // 歴代だけのゲームには、今日の表がない
  for (let i = 0; i < 4; i++) {
    const t = await readBoard(env, game, 'today');
    if (t.exists && t.day === today) return t;
    if (t.exists && t.list.length) { const y = await readBoard(env, game, 'yday'); y.day = t.day; y.list = t.list; await writeBoard(env, game, 'yday', y); }
    t.day = today; t.list = [];
    if (await writeBoard(env, game, 'today', t)) { await markDirty(env); return { ...t, ver: t.exists ? t.ver + 1 : 1, exists: true }; }
  }
  return readBoard(env, game, 'today');
}
// 歴代だけのゲームの線：確かめ済みが100件以上 → 100位 / ない時 → 仮の線
function lineAll(g, all) { const ok = all.list.filter((e) => e.k === 1).sort(better(g)); return ok.length >= SHOW ? { v: ok[SHOW - 1].v, strict: true } : { v: g.firstLine, strict: false }; }
// 送っていい線：今日の確かめ済みが100件以上 → 今日の100位 / ない時 → 昨日の300番目（足りなければいちばん下）/ 昨日もない → 仮の線 / 正午をすぎても100件ない → 線なし
function lineOf(g, today, yday, now) {
  const ok = today.list.filter((e) => e.k === 1).sort(better(g));
  if (ok.length >= SHOW) return { v: ok[SHOW - 1].v, strict: true };
  if (hourOf(now) >= 12) return { v: g.order === 'low' ? g.max : g.min, strict: false };
  if (g.boards === 'day') return { v: g.firstLine, strict: false }; // お題が変わるので、昨日の点はくらべられない。毎日の始まりは仮の線から
  if (yday && yday.list.length) { const y = yday.list.slice().sort(better(g)); return { v: y[Math.min(KEEP, y.length) - 1].v, strict: false }; }
  return { v: g.firstLine, strict: false };
}
const passLine = (g, v, line) => (line.strict ? beats(g, v, line.v) : !beats(g, line.v, v));
async function publicView(g, list, me) { // 公開する形：確かめ済みの上位100件（本人の分だけは確かめ前でも見せる）
  const out = []; let rank = 0, mine = null;
  for (const e of list.slice().sort(better(g))) {
    const own = me && e.d === me;
    if (e.k !== 1 && !own) continue;
    rank++;
    if (own) mine = { r: rank, v: e.v, k: e.k };
    if (rank <= SHOW) out.push({ r: rank, v: e.v, n: e.n, h: await hashId(e.d), ...(own ? { me: 1 } : {}) });
  }
  return { list: out, mine };
}
function putEntry(g, b, e) { // 1端末1記録：同じ端末は自己ベストだけ残す。上位300件だけ持つ
  const i = b.list.findIndex((x) => x.d === e.d);
  if (i >= 0) { if (!beats(g, e.v, b.list[i].v)) return false; b.list.splice(i, 1); }
  b.list.push(e); b.list.sort(better(g)); if (b.list.length > KEEP) b.list.length = KEEP;
  return b.list.includes(e);
}

// ===== [SEC:SUBMIT] =====  確かめる順番：形 → ゲームID → 開始券 → 時間 → つじつま → 線 → 保存
async function submit(req, env, now) {
  if (req.method !== 'POST' || req.headers.get('x-nk-rank') !== '1' || !(req.headers.get('content-type') || '').includes('application/json')) return json({ ok: false, why: 'shape' }, 400);
  const raw = await req.text(); if (raw.length > MAX_BODY) return json({ ok: false, why: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return json({ ok: false, why: 'shape' }, 400); }
  const g = GAMES[b && b.g]; if (!g) return json({ ok: false, why: 'game' }, 400);
  if (g.boards === 'day' && b.day !== dayOf(now)) return json({ ok: false, why: 'day', day: dayOf(now) }, 400); // 0時をまたいだ記録・前の日のお題の記録はのせない
  if (typeof b.d !== 'string' || !/^[a-z0-9]{16,32}$/.test(b.d)) return json({ ok: false, why: 'shape' }, 400);
  if (await env.DB.prepare('SELECT 1 FROM bans WHERE d = ?').bind(b.d).first()) return json({ ok: false, why: 'ban' }, 403);
  // 開始券（Turnstile）：1回きり・5分で切れる。取った時刻も返る
  const tv = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET || '', response: String(b.t || ''), remoteip: req.headers.get('cf-connecting-ip') || '' }) }).then((r) => r.json()).catch(() => null);
  if (!tv || !tv.success || (tv.hostname && tv.hostname !== SITE_HOST) || (tv.action && tv.action !== 'rank')) return json({ ok: false, why: 'human', codes: tv ? (tv['error-codes'] || []).concat(tv.hostname && tv.hostname !== SITE_HOST ? ['host'] : [], tv.action && tv.action !== 'rank' ? ['action'] : []) : ['net'] }, 403); // 断った理由の番号だけ返す（合言葉の中身は出さない）
  if (g.timeCheck) { const el = now - Date.parse(tv.challenge_ts); if (!(el >= g.timeCheck[0] && el <= g.timeCheck[1])) return json({ ok: false, why: 'time' }, 400); }
  // つじつま：ありえる範囲・切り方の形・名前の番号
  const v = b.v, n = b.n;
  if (!Number.isInteger(v) || v < g.min || v > g.max) return json({ ok: false, why: 'value' }, 400);
  if (g.cuts && !decCuts(b.c, g.cuts)) return json({ ok: false, why: 'value' }, 400);
  if (g.moves && !okMoves(b.c, v, g.moves)) return json({ ok: false, why: 'value' }, 400);
  if (!Array.isArray(n) || n.length !== 2 || !Number.isInteger(n[0]) || !Number.isInteger(n[1]) || n[0] < 0 || n[0] >= NAME_A || n[1] < 0 || n[1] >= NAME_B) return json({ ok: false, why: 'name' }, 400);
  // 線と保存（版番号がずれたら読み直してやり直す）
  const e = { v, n, d: b.d, c: g.cuts || g.moves ? b.c : undefined, t: now, k: g.replay ? 0 : 1 }, none = { list: [], mine: null };
  if (g.boards === 'all') { // 歴代だけのゲーム
    for (let i = 0; i < 10; i++) {
      if (i) await nap(i);
      const all = await readBoard(env, b.g, 'all'), line = lineAll(g, all); all.day = 0;
      if (!passLine(g, v, line)) return json({ ok: false, why: 'line', line: line.v });
      const put = putEntry(g, all, { ...e }); if (put && !(await writeBoard(env, b.g, 'all', all))) continue;
      if (put) await markDirty(env);
      return json({ ok: true, saved: put, day: dayOf(now), today: none, all: await publicView(g, all.list, b.d), line: lineAll(g, all).v });
    }
    return json({ ok: false, why: 'busy' }, 503);
  }
  for (let i = 0; i < 10; i++) {
    if (i) await nap(i);
    const today = await rollover(env, b.g, now), yday = await readBoard(env, b.g, 'yday'), line = lineOf(g, today, yday, now);
    if (!passLine(g, v, line)) return json({ ok: false, why: 'line', line: line.v });
    const put = putEntry(g, today, { ...e });
    if (put && !(await writeBoard(env, b.g, 'today', today))) continue;
    let allView = none;
    if (g.boards !== 'day') {
      const all = await readBoard(env, b.g, 'all'); all.day = 0;
      for (let j = 0; j < 10 && putEntry(g, all, { ...e }); j++) { if (await writeBoard(env, b.g, 'all', all)) break; await nap(j); Object.assign(all, await readBoard(env, b.g, 'all')); }
      allView = await publicView(g, (await readBoard(env, b.g, 'all')).list, b.d);
    }
    if (put) await markDirty(env);
    return json({ ok: true, saved: put, day: today.day, today: await publicView(g, today.list, b.d), all: allView, line: lineOf(g, today, yday, now).v });
  }
  return json({ ok: false, why: 'busy' }, 503);
}

// ===== [SEC:EXPORT] =====  自動処理に渡す中身・再生した結果を受け取る
async function exportAll(env, now) {
  const games = {};
  for (const id of Object.keys(GAMES)) {
    const g = GAMES[id], dayOnly = g.boards === 'day', allOnly = g.boards === 'all';
    const today = await rollover(env, id, now), yday = allOnly ? { day: 0, list: [] } : await readBoard(env, id, 'yday'), all = dayOnly ? { list: [] } : await readBoard(env, id, 'all');
    // 確かめ前の記録。day は、その記録のお題の日（毎日お題が変わるゲームだけ。昨日の1位を正しく決めるため、昨日の分も確かめる）
    const pend = [...today.list.map((e) => [e, dayOnly ? today.day : 0]), ...all.list.map((e) => [e, 0]), ...(dayOnly ? yday.list.map((e) => [e, yday.day]) : [])].filter(([e]) => e.k !== 1).map(([e, day]) => ({ d: e.d, t: e.t, v: e.v, c: e.c, ...(day ? { day } : {}) }));
    const uniq = []; const seen = new Set(); for (const e of pend) { const k = e.d + ':' + e.t; if (!seen.has(k)) { seen.add(k); uniq.push(e); } }
    games[id] = { day: today.day, line: (allOnly ? lineAll(g, all) : lineOf(g, today, yday, now)).v, today: (await publicView(g, today.list)).list, all: (await publicView(g, all.list)).list, pending: uniq };
    if (dayOnly) { const y1 = yday.list.filter((e) => e.k === 1).sort(better(g))[0]; games[id].yday = y1 ? { day: yday.day, v: y1.v, n: y1.n, c: y1.c } : null; } // 昨日の1位（答え合わせ用に、切り方もつける）
  }
  return { now, rev: Number(await getMeta(env, 'rev', '0')), games };
}
async function verify(req, env, now) {
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
  const by = {}; for (const r of (b.results || [])) { if (GAMES[r.g]) (by[r.g] = by[r.g] || []).push(r); }
  let changed = false;
  for (const id of Object.keys(by)) {
    for (const kind of KINDS(GAMES[id])) {
      for (let i = 0; i < 5; i++) {
        const bd = await readBoard(env, id, kind); if (!bd.exists) break; let ch = false;
        for (const r of by[id]) {
          const j = bd.list.findIndex((e) => e.d === r.d && e.t === r.t); if (j < 0) continue;
          if (r.ok && r.v === bd.list[j].v) { if (bd.list[j].k !== 1) { bd.list[j].k = 1; if (GAMES[id].moves) delete bd.list[j].c; ch = true; } }
          else { bd.list.splice(j, 1); ch = true; } // 再生した結果と合わない記録は消す
        }
        if (!ch) break; if (await writeBoard(env, id, kind, bd)) { changed = true; break; }
      }
    }
  }
  if (changed) await markDirty(env);
  return json(await exportAll(env, now));
}

// ===== [SEC:CRON] =====  1分ごと：日付の切りかえ、変わった時だけ GitHub の自動処理を1回呼ぶ
async function tick(env, now) {
  for (const id of Object.keys(GAMES)) await rollover(env, id, now);
  if ((await getMeta(env, 'dirty', '0')) !== '1') return 'clean';
  const r = await fetch(`https://api.github.com/repos/${env.GH_REPO}/dispatches`, { method: 'POST', headers: { authorization: 'Bearer ' + env.GH_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'nkw-rank-worker', 'content-type': 'application/json' }, body: JSON.stringify({ event_type: 'rank-export' }) }).catch(() => null);
  if (r && r.status === 204) { await setMeta(env, 'dirty', '0'); await setMeta(env, 'lastDispatch', now); return 'sent'; }
  return 'fail ' + (r ? r.status : 'net');
}

// ===== [SEC:ADMIN] =====  自分用の管理ページ（合言葉は本人が入れる。ページには何も書いていない）
const ADMIN_HTML = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ランキング管理</title>
<style>body{font:15px system-ui,sans-serif;margin:16px;max-width:760px}input,select,button{font:inherit;padding:6px}table{border-collapse:collapse;width:100%;margin-top:10px}td,th{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left;font-size:13px}button.x{color:#b00}</style>
<h1>ランキング管理</h1><p><input id="k" type="password" placeholder="管理の合言葉" autocomplete="off"> <select id="g"></select> <button id="go">見る</button></p><p id="msg"></p><div id="out"></div>
<script>const G=${JSON.stringify(Object.keys(GAMES))};const $=i=>document.getElementById(i);G.forEach(g=>$('g').add(new Option(g,g)));
async function call(b){const r=await fetch('/api/rank/admin',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+$('k').value},body:JSON.stringify(b)});return r.json()}
async function show(){const r=await call({op:'list',g:$('g').value});if(!r.ok){$('msg').textContent='合言葉がちがうか、表がありません';return}$('msg').textContent='今日 '+r.today.length+'件 / 歴代 '+r.all.length+'件 / 出禁 '+r.bans.length+'台';
$('out').innerHTML=['today','all'].map(k=>'<h2>'+(k==='today'?'今日':'歴代')+'</h2><table><tr><th>記録</th><th>名前</th><th>確かめ</th><th>端末</th><th>時刻</th><th></th></tr>'+r[k].map(e=>'<tr><td>'+e.v+'</td><td>'+e.n+'</td><td>'+(e.k?'済':'まだ')+'</td><td>'+e.d.slice(0,8)+'…</td><td>'+new Date(e.t).toLocaleString('ja-JP')+'</td><td><button class="x" data-d="'+e.d+'" data-t="'+e.t+'">消して出禁</button></td></tr>').join('')+'</table>').join('');
document.querySelectorAll('button.x').forEach(b=>b.onclick=async()=>{if(!confirm('この記録を消して、この端末を出禁にしますか？'))return;await call({op:'ban',g:$('g').value,d:b.dataset.d});show()})}
$('go').onclick=show;</script>`;
async function admin(req, env, now) {
  if (req.method === 'GET') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (!authed(req, env.ADMIN_KEY)) return json({ ok: false }, 401);
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
  const id = b.g; if (!GAMES[id]) return json({ ok: false }, 400);
  if (b.op === 'list') {
    const t = await readBoard(env, id, 'today'), a = await readBoard(env, id, 'all'), bans = await env.DB.prepare('SELECT d FROM bans').all();
    return json({ ok: true, today: t.list, all: a.list, bans: bans.results.map((x) => x.d) });
  }
  if (b.op === 'ban' && typeof b.d === 'string') { // 記録を消して、端末を出禁にする。次の書き出しでランキングから消える
    await env.DB.prepare('INSERT OR IGNORE INTO bans (d, at) VALUES (?, ?)').bind(b.d, now).run();
    for (const kind of ['today', 'yday', 'all']) for (let i = 0; i < 5; i++) { const bd = await readBoard(env, id, kind); if (!bd.exists) break; const n = bd.list.length; bd.list = bd.list.filter((e) => e.d !== b.d); if (bd.list.length === n || (await writeBoard(env, id, kind, bd))) break; }
    await markDirty(env); return json({ ok: true });
  }
  if (b.op === 'unban' && typeof b.d === 'string') { await env.DB.prepare('DELETE FROM bans WHERE d = ?').bind(b.d).run(); return json({ ok: true }); }
  return json({ ok: false }, 400);
}

// ===== [SEC:ENTRY] =====
export default {
  async fetch(req, env) {
    const now = Date.now(), p = new URL(req.url).pathname;
    try {
      if (p === '/api/rank/submit') return await submit(req, env, now);
      if (p === '/api/rank/export') return (await githubJob(req, env, now)) ? json(await exportAll(env, now)) : json({ ok: false }, 401);
      if (p === '/api/rank/verify') return req.method === 'POST' && (await githubJob(req, env, now)) ? await verify(req, env, now) : json({ ok: false }, 401);
      if (p === '/api/rank/admin') return await admin(req, env, now);
      return json({ ok: false, why: 'path' }, 404);
    } catch (e) { if (env.DEBUG) console.log('ERR', e && e.stack); return json({ ok: false, why: 'error' }, 500); }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(tick(env, Date.now())); },
};
