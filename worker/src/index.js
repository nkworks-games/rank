// N.K. Works ランキングの受付係（Cloudflare Workers）
// 文書「お金がかからないランキングの付け方」の「作る時の決まり」どおり。入口は nkworks-games.com/api/rank/*
//   POST /api/rank/submit   … ゲームから記録を受け取る（人間確認の券・形・線・1端末1記録を確かめて表へ）
//   GET  /api/rank/export   … 自動処理（GitHub Actions）が表の中身を受け取る（GitHub の身分証で確かめる）
//   POST /api/rank/name     … 名前を決める（言葉を選ぶ・ひらがなとカタカナで打つ）。もうのっている記録の名前も変える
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
// 勇者が、家に入ってきました。（今日と歴代の両方）。v は、壺が割れた時＝1/100秒（7821＝78.21秒）、90秒逃げきった時＝100000＋残った壺の％×1000＋紙一重の回数（153019＝53％・19回）。大きいほど上。
// play：指の動きを丸ごと受け取り、自動処理が同じ1回を遊び直して確かめる（hz＝1秒の刻み、sec＝逃げきる秒、max＝刻みの上限、late＝整理券が届くまでの刻みの上限）。
//   攻撃の出方は整理券（人間確認の券）の番号で決まるので、楽な出方をえらんで送ることはできない。動きは5KBほどあるので、表とは別の replays に置き、確かめたら消す（body＝このゲームだけの送信の大きさ）
GAMES['yuusha-ie'] = { order: 'high', min: 0, max: 200999, play: { hz: 120, sec: 90, max: 12600, late: 2400 }, timeCheck: null, firstLine: 3000, replay: true, body: 20000 };
// 新品のソファ、何％届く？（shinpin-sofa＝いつもの家・歴代だけ／shinpin-sofa-day＝今日の部屋・今日だけ。毎日0時に家の形が変わる）。v は 残った％×100（8766＝87.66％）。大きいほど上。
// drag：指の動きを丸ごと受け取り、自動処理が本物のページの計算で運び直して確かめる（max＝つかんで動かした刻みの上限。120刻み＝1秒）。家は全員同じなので、整理券はいらない。動きは replays に置き、確かめたら消す（今日の部屋の1位の分だけは、次の日に「きのうの1位の運び方」で見せるので残す）
GAMES['shinpin-sofa'] = { order: 'high', min: 100, max: 10000, drag: { max: 72000 }, timeCheck: null, firstLine: 4000, replay: true, body: 20000, boards: 'all' };
GAMES['shinpin-sofa-day'] = { ...GAMES['shinpin-sofa'], firstLine: 3000, boards: 'day' };
// ナット削り（nut-kezuri＝丸さ・nut-kezuri-hoso＝細さ。どちらも歴代だけ）。v は 丸さ＝％×100（9738＝97.38％）、細さ＝1100000−いちばん細い所（1/10000mm。1096582＝0.3418mm。丸さ90％以上で、切れていない指輪だけ）。どちらも大きいほど上。
// hold：「押す・離すが続いた長さ」の列を受け取り、自動処理が本物のページの計算で削り直して確かめる（max＝刻みの上限。120刻み＝1秒、len＝文字の上限）。長くても3.6KBほどなので、皿はじきと同じく表の中に置き、確かめたら消す
GAMES['nut-kezuri'] = { order: 'high', min: 5000, max: 9990, hold: { max: 216000, len: 3600 }, timeCheck: null, firstLine: 7000, replay: true, body: 8000, boards: 'all' };
GAMES['nut-kezuri-hoso'] = { ...GAMES['nut-kezuri'], min: 1058000, max: 1097000, firstLine: 1080000 }; // 始まりの線は 2.0000mm
// 障子ぶち抜き（shoji-buchinuki＝いつもの障子・歴代だけ／shoji-buchinuki-day＝今日の障子・今日だけ。毎日0時に並びが変わる）。v は 走ったm×10億＋請求額（427004898000＝427m・4,898,000円）。同じ距離なら、請求額の大きい方が上。大きいほど上。
// dash：指の動きを丸ごと受け取り、自動処理が本物のページの計算で走り直して確かめる（hz＝1秒の刻み、max＝刻みの上限、top＝いちばん速い時の1秒のm、late＝整理券が届くまでの刻みの上限。0＝整理券を使わない）
//   いつもの障子は、並びが整理券（人間確認の券）の番号で決まるので、楽な並びをえらんで送ることはできない。今日の障子は全員同じ並びなので、整理券はいらない。動きは replays に置き、確かめたら消す
GAMES['shoji-buchinuki'] = { order: 'high', min: 7e9, max: 2e13, dash: { hz: 120, max: 72000, top: 48, late: 2400 }, timeCheck: null, firstLine: 100e9, replay: true, body: 20000, boards: 'all' };
GAMES['shoji-buchinuki-day'] = { ...GAMES['shoji-buchinuki'], dash: { hz: 120, max: 72000, top: 48, late: 0 }, firstLine: 50e9, boards: 'day' };
// 観客の波でサーフィン（今日と歴代の両方）。v は 運ばれた人数（はじめの4分まで。1列進むと3人ふえる）。大きいほど上。
// wave：指の動きを丸ごと受け取り、自動処理が本物のページの計算で乗り直して確かめる（hz＝1秒の刻み、max＝刻みの上限＝4分、late＝整理券が届くまでの刻みの上限、slow・fast＝波のいちばんおそい・速い時の1秒の列、rest＝着地の「止め」とスローの分だけ、実際の時間がのびる割合の上限）
//   席の並びは整理券（人間確認の券）の番号で決まるので、楽な並びをえらんで送ることはできない。前に落ちた席（最大30人が助けてくれる）も、動きといっしょに届く。動きは replays に置き、確かめたら消す
GAMES['kankyaku-surfin'] = { order: 'high', min: 3, max: 21600, wave: { hz: 120, max: 28800, late: 2400, slow: 20, fast: 30, rest: 0.2 }, timeCheck: null, firstLine: 1000, replay: true, body: 20000 };
// もう一歩、前へ。（mou-ippo＝一歩まえ・今日と歴代の両方／mou-ippo-ushiro＝一歩うしろ・歴代だけ）。v は 的に当たっていた秒数×100（1956＝19.56秒。22秒のうち何秒か＋最後の一滴の1秒）。大きいほど上。
// drag：指の動きを丸ごと受け取り、自動処理が本物のページの計算で遊び直して確かめる（max＝持ち始めてから終わるまでの刻みの上限。120刻み＝1秒）。起きることは全員同じなので、整理券はいらない。動きは replays に置き、確かめたら消す
GAMES['mou-ippo'] = { order: 'high', min: 100, max: 2200, drag: { max: 4200 }, timeCheck: null, firstLine: 800, replay: true, body: 20000 };
GAMES['mou-ippo-ushiro'] = { ...GAMES['mou-ippo'], firstLine: 800, boards: 'all' };
// 煩悩が消えない（今日と歴代の両方）。v は 消した煩悩の数×100万＋近さ（138994157＝138個＝悟り＋30。近さ＝999999−10打のすき間の合計（1/10mm）。同じ数なら、頭が地面に近かった方が上）。大きいほど上。
// hold：ナット削りと同じく「押す・離すが続いた長さ」の列を受け取り、自動処理が本物のページの計算で撞き直して確かめる（max＝刻みの上限＝5分、len＝文字の上限。始まりの向きは、いつも0）。起きることは全員同じなので、整理券はいらない。始まりの線は54個（半分消したら）
GAMES['bonno-kienai'] = { order: 'high', min: 1e6, max: 180999999, hold: { max: 36000, len: 1200 }, timeCheck: null, firstLine: 54e6, replay: true };
const MOVIE = (g) => !!(g.play || g.drag || g.dash || g.wave); // 動きを丸ごと送るゲームか
const top1 = (g, list) => list.filter((e) => e.k === 1).sort(better(g))[0]; // 確かめ済みの1位
const KINDS = (g) => (g.boards === 'all' ? ['all'] : g.boards === 'day' ? ['today', 'yday'] : ['today', 'all', 'yday']); // そのゲームが持つ表だけを読む（1回に使える表の読み書きは50まで）
const NAME_A = 40, NAME_B = 40;        // 名前の言葉の数（nk-rank.js の言葉の数と同じにする）
const NICK_MAX = 6, NICK_DAY = 10;     // 打つ名前の文字の数・1台が1日に変えられる回数
const KEEP = 300, SHOW = 100;          // 表に持つ数・公開する数
const MAX_BODY = 4096;                 // 送信の大きさの上限（body を書いたゲームは、そのゲームだけ別）
const MAX_ANY = 20000;                 // どのゲームでも、これより大きい送信は中身を見ずに断る
const AT_ONCE = 24;                    // 1回の自動処理で確かめる、動きつきの記録の数（受付係の計算時間をこえないように）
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

function okPlay(s, v, p) { // 動きの文字「決まりの版.刻みの数.番号の出方に変わった刻み.それまでの種.動きの数.動き」の形と、記録とのつじつま。合えば { n, r }
  const m = typeof s === 'string' && s.length <= 17100 && /^[0-9a-z]{1,3}\.([0-9a-z]{1,4})\.([0-9a-z]{1,4})\.[0-9a-z]{1,7}\.[0-9a-z]{1,4}\.[A-Za-z0-9_-]*$/.exec(s); if (!m) return null;
  const n = parseInt(m[1], 36), r = parseInt(m[2], 36), end = v >= 100000; if (!(n > 0 && n <= p.max && r <= p.late && r <= n)) return null;
  if (end ? v < 101000 || v % 1000 > p.sec * 2.5 : v >= p.sec * 100) return null; // 壺0％で逃げきり・ありえない回数の紙一重・逃げきっていないのに90秒
  const sec = end ? p.sec : v / 100, t = n / p.hz; return t >= sec - 0.02 && t <= sec + 15 ? { n, r } : null; // 刻みの数は、記録の秒数＋止まる演出の分だけ
}
function okDrag(s, p) { // 指の動きの文字「決まりの版.刻みの数.動きの数.動き」の形。本当に届くか・何％かは、自動処理が運び直して確かめる
  const m = typeof s === 'string' && s.length <= 17100 && /^[0-9a-z]{1,3}\.([0-9a-z]{1,4})\.([0-9a-z]{1,4})\.[A-Za-z0-9_-]+$/.exec(s); if (!m) return false;
  const n = parseInt(m[1], 36), k = parseInt(m[2], 36); return n >= 120 && n <= p.max && k > 0 && k <= n * 2 + 8;
}
function okDash(s, v, p) { // 指の動きの文字「決まりの版.刻みの数.番号の並びに変わった刻み.それまでの種.だるまの始まり.動きの数.動き」の形と、記録とのつじつま。合えば { n, r }。本当にその距離・請求額になるかは、自動処理が走り直して確かめる
  const m = typeof s === 'string' && s.length <= 17100 && /^[0-9a-z]{1,3}\.([0-9a-z]{1,4})\.([0-9a-z]{1,4})\.([0-9a-z]{1,7})\.([01])\.([0-9a-z]{1,4})\.[A-Za-z0-9_-]*$/.exec(s); if (!m) return null;
  const n = parseInt(m[1], 36), r = parseInt(m[2], 36), k = parseInt(m[5], 36); if (!(n > 0 && n <= p.max && r <= p.late && r <= n && k <= n)) return null;
  if (!p.late && (m[3] !== '0' || m[4] !== '0')) return null; return Math.floor(v / 1e9) <= (n / p.hz) * p.top + 5 ? { n, r } : null; // ありえない速さ
}
function okWave(s, v, p) { // 指の動きの文字「決まりの版.刻みの数.番号の並びに変わった刻み.それまでの種.動きの数.前に落ちた席（3文字ずつ30人まで）.前回落ちた所.動き」の形と、記録とのつじつま。合えば { n, r }。本当にその人数になるかは、自動処理が乗り直して確かめる
  const m = typeof s === 'string' && s.length <= 17100 && /^[0-9a-z]{1,3}\.([0-9a-z]{1,4})\.([0-9a-z]{1,4})\.([0-9a-z]{1,7})\.([0-9a-z]{1,4})\.((?:[0-9a-z]{3}){0,30})\.([0-9a-z]{1,5})\.[A-Za-z0-9_-]*$/.exec(s); if (!m) return null;
  const n = parseInt(m[1], 36), r = parseInt(m[2], 36), k = parseInt(m[4], 36), sec = n / p.hz; if (!(n > 0 && n <= p.max && r <= p.late && r <= n && k <= n)) return null;
  return v % 3 === 0 && v / 3 >= sec * p.slow - 2 && v / 3 <= sec * p.fast + 2 ? { n, r } : null; // 波の速さは決まっているので、時間に合わない人数はありえない
}
function okHold(s, p) { // 押し方の文字「決まりの版.始まりの向き.刻みの数.続きの数.中身」の形。本当にその丸さ・細さになるかは、自動処理が削り直して確かめる
  const m = typeof s === 'string' && s.length <= p.len && /^[0-9a-z]{1,3}\.([0-9a-z]{1,2})\.([0-9a-z]{1,4})\.([0-9a-z]{1,4})\.([A-Za-z0-9_-]+)$/.exec(s); if (!m) return false;
  const a = parseInt(m[1], 36), n = parseInt(m[2], 36), k = parseInt(m[3], 36); return a < 720 && n >= 120 && n <= p.max && k >= 2 && k <= m[4].length;
}
const okPace = (el, q, p) => { const need = ((q.n - q.r) / p.hz) * 1000; return el >= need - 3000 && el <= need * (1 + (p.rest || 0)) + (q.r > 1 ? 30000 : 65000); }; // 整理券をもらってから届くまでの時間が、遊んだ長さと合うか（早すぎる＝作り物、遅すぎる＝時間をのばして遊んだ）
async function seedOf(t) { return new DataView(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nkw-seed:' + t))).getUint32(0); } // 整理券の番号（nk-rank.js の ticket と同じ作り方）

// ===== [SEC:NICK] =====  自分で打つ名前（ひらがな・カタカナ・のばす棒だけ）
// 使えない言葉の一覧は、ここ（公開の置き場）には書かず、表 meta の 'ng' に入れておく
// 書き方：ばつ＝どこかに入っていたら断る／^ばつ＝始まりだけ／ばつ$＝終わりだけ／=ばつ＝ぴったり同じ時だけ／+ばつじるし＝この中に入っている分は見のがす
const NG_FORM = /^([=+^]?)([ぁ-ゔァ-ヴー]{1,20})(\$?)$/;
function cleanNick(s) { // 使える形なら、きれいにした名前。だめなら null（半角カタカナは全角に直す）
  if (typeof s !== 'string' || s.length > 40) return null; s = s.normalize('NFKC').replace(/\s+/g, '');
  return s.length <= NICK_MAX && /^[ぁ-ゔァ-ヴー]+$/.test(s) && /[ぁ-ゔァ-ヴ]/.test(s) ? s : null;
}
const LONG = /(?<=[あかさたなはまやらわがざだばぱゃ])ぁ+|(?<=[いきしちにひみりぎじぢびぴ])ぃ+|(?<=[うくすつぬふむゆるぐずづぶぷゅ])ぅ+|(?<=[えけせてねへめれげぜでべぺ])ぇ+|(?<=[おこそとのほもよろをごぞどぼぽょ])ぉ+/g; // のばしただけの小さい字（しぃ・まぁ）
const foldNick = (s) => s.replace(/[ァ-ヴ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96)).replace(LONG, '').replace(/[ぁぃぅぇぉっゃゅょゎ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1)).replace(/ー/g, '').replace(/(.)\1+/g, '$1'); // くらべる形：カタカナ→ひらがな、小さい字→大きい字、のばす棒・のばしただけの小さい字・同じ字の続きをまとめる
const noTsu = (s) => s.replace(/[っッ]/g, ''); // 間に「っ」をはさんで、すり抜けるのを防ぐ
let ngSrc = null, ngRules = null; // 一覧は、変わった時だけ組み直す
function ngOf(src) { // 一覧（JSON の文字）→ 判定の表 [ふつう, 「っ」を抜いた形]。読めなければ null
  if (src === ngSrc) return ngRules; let list; try { list = JSON.parse(src); } catch { return null; } if (!Array.isArray(list)) return null;
  const rs = list.map((w) => NG_FORM.exec(w)).filter(Boolean), make = (f, a) => a.map((m) => ({ t: m[1] + m[3], b: foldNick(f(m[2])) })).filter((r) => r.b);
  ngSrc = src; return (ngRules = [make((x) => x, rs), make(noTsu, rs.filter((m) => m[1] === '+' || (!(m[1] + m[3]) && !/[っッ]/.test(m[2]))))]);
}
function nickHits(rules, name) { // 使えない言葉に当たるか
  return rules.some((set, cut) => {
    const f = foldNick(cut ? noTsu(name) : name), at = (b) => { const o = []; for (let i = f.indexOf(b); i >= 0; i = f.indexOf(b, i + 1)) o.push(i); return o; };
    const pass = set.filter((r) => r.t === '+').flatMap((r) => at(r.b).map((i) => [i, i + r.b.length])), bad = (i, n) => i >= 0 && !pass.some(([x, y]) => x <= i && i + n <= y);
    return set.some(({ t, b }) => (t === '=' ? f === b : t === '^' ? f.startsWith(b) && bad(0, b.length) : t === '$' ? f.endsWith(b) && bad(f.length - b.length, b.length) : t === '' && at(b).some((i) => bad(i, b.length))));
  });
}
const okWords = (n) => Array.isArray(n) && n.length === 2 && n.every(Number.isInteger) && n[0] >= 0 && n[0] < NAME_A && n[1] >= 0 && n[1] < NAME_B;
async function rename(env, d, f) { // その端末の記録がある表だけを読んで、名前を書きかえる（f＝1件を直す関数）。変えた表の数を返す。直せなければ -1
  const rows = (await env.DB.prepare('SELECT game, kind FROM boards WHERE instr(data, ?) > 0').bind(d).all()).results; let hit = 0;
  for (const { game, kind } of rows) {
    let done = false;
    for (let i = 0; i < 6 && !done; i++) { if (i) await nap(i); const b = await readBoard(env, game, kind), own = b.list.filter((e) => e.d === d); own.forEach(f); done = !own.length || (await writeBoard(env, game, kind, b)); if (done && own.length) hit++; }
    if (!done) return -1;
  }
  if (hit) await markDirty(env); return hit;
}
async function setName(req, env, now) { // 確かめる順番：形 → 出禁 → 人間確認 → 回数 → 使えない言葉 → 保存
  if (!shaped(req)) return json({ ok: false, why: 'shape' }, 400);
  const raw = await req.text(); let b; try { b = raw.length > MAX_BODY ? null : JSON.parse(raw); } catch { b = null; }
  if (!b || typeof b.d !== 'string' || !/^[a-z0-9]{16,32}$/.test(b.d) || !okWords(b.n)) return json({ ok: false, why: 'shape' }, 400);
  const s = b.s ? cleanNick(b.s) : ''; if (s === null) return json({ ok: false, why: 'form' });
  if (await env.DB.prepare('SELECT 1 FROM bans WHERE d = ?').bind(b.d).first()) return json({ ok: false, why: 'ban' }, 403);
  const tv = await human(req, env, b.t); if (!tv.ok) return json({ ok: false, why: 'human', codes: tv.codes }, 403);
  const old = await env.DB.prepare('SELECT at, x, c FROM names WHERE d = ?').bind(b.d).first(), c = old && dayOf(old.at) === dayOf(now) ? old.c + 1 : 1;
  if (s && old && old.x) return json({ ok: false, why: 'stop' }); if (c > NICK_DAY) return json({ ok: false, why: 'many' });
  const rules = s ? ngOf(await getMeta(env, 'ng', '')) : null; if (s && !rules) return json({ ok: false, why: 'busy' }, 503); // 一覧が読めない時は、打つ名前を受けつけない
  const bad = !!s && nickHits(rules, s), up = (v) => env.DB.prepare('INSERT INTO names (d, s, at, x, c) VALUES (?, ?, ?, 0, ?) ON CONFLICT(d) DO UPDATE SET ' + (v === null ? '' : 's = excluded.s, ') + 'at = excluded.at, c = excluded.c').bind(b.d, v || '', now, c).run();
  await up(bad ? null : s); if (bad) return json({ ok: false, why: 'ng' });
  const hit = await rename(env, b.d, (e) => { e.n = b.n; if (s) e.s = s; else delete e.s; });
  return hit < 0 ? json({ ok: false, why: 'busy' }, 503) : json({ ok: true, s, n: b.n, hit });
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
    if (rank <= SHOW) out.push({ r: rank, v: e.v, n: e.n, ...(e.s ? { s: e.s } : {}), h: e.h || (await hashId(e.d)), ...(own ? { me: 1 } : {}) });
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
const shaped = (req) => req.method === 'POST' && req.headers.get('x-nk-rank') === '1' && (req.headers.get('content-type') || '').includes('application/json');
async function human(req, env, t) { // 開始券（Turnstile）：1回きり・5分で切れる。取った時刻（at）も返る
  const tv = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET || '', response: String(t || ''), remoteip: req.headers.get('cf-connecting-ip') || '' }) }).then((r) => r.json()).catch(() => null);
  const host = !!tv && !!tv.hostname && tv.hostname !== SITE_HOST, act = !!tv && !!tv.action && tv.action !== 'rank';
  return tv && tv.success && !host && !act ? { ok: true, at: Date.parse(tv.challenge_ts) } : { ok: false, codes: tv ? (tv['error-codes'] || []).concat(host ? ['host'] : [], act ? ['action'] : []) : ['net'] }; // 断った理由の番号だけ返す（合言葉の中身は出さない）
}
async function submit(req, env, now) {
  if (!shaped(req)) return json({ ok: false, why: 'shape' }, 400);
  const raw = await req.text(); if (raw.length > MAX_ANY) return json({ ok: false, why: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return json({ ok: false, why: raw.length > MAX_BODY ? 'size' : 'shape' }, raw.length > MAX_BODY ? 413 : 400); }
  const g = GAMES[b && b.g]; if (raw.length > ((g && g.body) || MAX_BODY)) return json({ ok: false, why: 'size' }, 413);
  if (!g) return json({ ok: false, why: 'game' }, 400);
  if (g.boards === 'day' && b.day !== dayOf(now)) return json({ ok: false, why: 'day', day: dayOf(now) }, 400); // 0時をまたいだ記録・前の日のお題の記録はのせない
  if (typeof b.d !== 'string' || !/^[a-z0-9]{16,32}$/.test(b.d)) return json({ ok: false, why: 'shape' }, 400);
  if (await env.DB.prepare('SELECT 1 FROM bans WHERE d = ?').bind(b.d).first()) return json({ ok: false, why: 'ban' }, 403);
  const tv = await human(req, env, b.t); if (!tv.ok) return json({ ok: false, why: 'human', codes: tv.codes }, 403);
  if (g.timeCheck) { const el = now - tv.at; if (!(el >= g.timeCheck[0] && el <= g.timeCheck[1])) return json({ ok: false, why: 'time' }, 400); }
  // つじつま：ありえる範囲・切り方の形・名前の番号
  const v = b.v, n = b.n;
  if (!Number.isInteger(v) || v < g.min || v > g.max) return json({ ok: false, why: 'value' }, 400);
  if (g.cuts && !decCuts(b.c, g.cuts)) return json({ ok: false, why: 'value' }, 400);
  if (g.moves && !okMoves(b.c, v, g.moves)) return json({ ok: false, why: 'value' }, 400);
  if (g.play) { const q = okPlay(b.c, v, g.play); if (!q) return json({ ok: false, why: 'value' }, 400); if (!okPace(now - tv.at, q, g.play)) return json({ ok: false, why: 'time' }, 400); }
  if (g.dash) { const q = okDash(b.c, v, g.dash); if (!q) return json({ ok: false, why: 'value' }, 400); if (g.dash.late && !okPace(now - tv.at, q, g.dash)) return json({ ok: false, why: 'time' }, 400); }
  if (g.wave) { const q = okWave(b.c, v, g.wave); if (!q) return json({ ok: false, why: 'value' }, 400); if (!okPace(now - tv.at, q, g.wave)) return json({ ok: false, why: 'time' }, 400); }
  if (g.drag && !okDrag(b.c, g.drag)) return json({ ok: false, why: 'value' }, 400);
  if (g.hold && !okHold(b.c, g.hold)) return json({ ok: false, why: 'value' }, 400);
  if (!okWords(n)) return json({ ok: false, why: 'name' }, 400);
  const nk = await env.DB.prepare("SELECT s FROM names WHERE d = ? AND x = 0 AND s <> ''").bind(b.d).first(); // 打った名前があれば、記録につける（名前は setName で確かめ済み）
  // 線と保存（版番号がずれたら読み直してやり直す）
  const e = { v, n, s: nk ? nk.s : undefined, d: b.d, c: g.cuts || g.moves || g.hold ? b.c : undefined, t: now, k: g.replay ? 0 : 1, h: await hashId(b.d) }, none = { list: [], mine: null };
  let kept = !MOVIE(g); const keep = async () => { if (!kept) { await env.DB.prepare('INSERT OR REPLACE INTO replays (game, k, t, s, c) VALUES (?, ?, ?, ?, ?)').bind(b.g, b.d + ':' + now, now, await seedOf(b.t), b.c).run(); kept = true; } }; // 動きを先に置いてから、表にのせる
  if (g.boards === 'all') { // 歴代だけのゲーム
    for (let i = 0; i < 10; i++) {
      if (i) await nap(i);
      const all = await readBoard(env, b.g, 'all'), line = lineAll(g, all); all.day = 0;
      if (!passLine(g, v, line)) return json({ ok: false, why: 'line', line: line.v });
      const put = putEntry(g, all, { ...e }); if (put) await keep(); if (put && !(await writeBoard(env, b.g, 'all', all))) continue;
      if (put) await markDirty(env);
      return json({ ok: true, saved: put, day: dayOf(now), today: none, all: await publicView(g, all.list, b.d), line: lineAll(g, all).v });
    }
    return json({ ok: false, why: 'busy' }, 503);
  }
  for (let i = 0; i < 10; i++) {
    if (i) await nap(i);
    const today = await rollover(env, b.g, now), yday = await readBoard(env, b.g, 'yday'), line = lineOf(g, today, yday, now);
    if (!passLine(g, v, line)) return json({ ok: false, why: 'line', line: line.v });
    const put = putEntry(g, today, { ...e }); if (put) await keep();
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
async function exportAll(env, now, moves = true) { // moves＝確かめる動きもつけるか（結果を受け取った後の返事には、いらない）
  const games = {};
  for (const id of Object.keys(GAMES)) {
    const g = GAMES[id], dayOnly = g.boards === 'day', allOnly = g.boards === 'all';
    const today = await rollover(env, id, now), yday = allOnly ? { day: 0, list: [] } : await readBoard(env, id, 'yday'), all = dayOnly ? { list: [] } : await readBoard(env, id, 'all');
    // 確かめ前の記録。day は、その記録のお題の日（毎日お題が変わるゲームだけ。昨日の1位を正しく決めるため、昨日の分も確かめる）
    const pend = [...today.list.map((e) => [e, dayOnly ? today.day : 0]), ...all.list.map((e) => [e, 0]), ...(dayOnly ? yday.list.map((e) => [e, yday.day]) : [])].filter(([e]) => e.k !== 1).map(([e, day]) => ({ d: e.d, t: e.t, v: e.v, c: e.c, ...(day ? { day } : {}) }));
    const uniq = []; const seen = new Set(); for (const e of pend) { const k = e.d + ':' + e.t; if (!seen.has(k)) { seen.add(k); uniq.push(e); } }
    if (MOVIE(g)) { // 動きは、上の方から AT_ONCE 件だけ。置き場にない物は c が空＝確かめられないので、次で消える
      const some = moves ? uniq.sort(better(g)).slice(0, AT_ONCE) : [], has = new Map(); uniq.length = 0;
      if (some.length) for (const r of (await env.DB.prepare('SELECT k, s, c FROM replays WHERE game = ? AND k IN (SELECT value FROM json_each(?))').bind(id, JSON.stringify(some.map((e) => e.d + ':' + e.t))).all()).results) has.set(r.k, r);
      for (const e of some) { const r = has.get(e.d + ':' + e.t); uniq.push({ d: e.d, t: e.t, v: e.v, s: r ? r.s : 0, c: r ? r.c : '', ...(e.day ? { day: e.day } : {}) }); }
    }
    games[id] = { day: today.day, line: (allOnly ? lineAll(g, all) : lineOf(g, today, yday, now)).v, today: (await publicView(g, today.list)).list, all: (await publicView(g, all.list)).list, pending: uniq };
    if (dayOnly) { // 動きを丸ごと送るゲームは、1位の動きを replays から読む（なければ出さない）
      const y1 = top1(g, yday.list), c = y1 && MOVIE(g) ? ((await env.DB.prepare('SELECT c FROM replays WHERE game = ? AND k = ?').bind(id, y1.d + ':' + y1.t).first()) || {}).c : y1 && y1.c;
      games[id].yday = y1 && c ? { day: yday.day, v: y1.v, n: y1.n, ...(y1.s ? { s: y1.s } : {}), c } : null;
    } // 昨日の1位（答え合わせ用に、切り方もつける）
  }
  return { now, rev: Number(await getMeta(env, 'rev', '0')), games };
}
async function verify(req, env, now) {
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
  const by = {}; for (const r of (b.results || [])) { if (GAMES[r.g]) (by[r.g] = by[r.g] || []).push(r); }
  let changed = false;
  for (const id of Object.keys(by)) {
    let done = true; const hold = []; // hold＝消さずに残す動き（今日の部屋の、今日ときのうの1位）
    for (const kind of KINDS(GAMES[id])) {
      for (let i = 0; i < 5; i++) {
        const bd = await readBoard(env, id, kind); if (!bd.exists) break; let ch = false;
        for (const r of by[id]) {
          const j = bd.list.findIndex((e) => e.d === r.d && e.t === r.t); if (j < 0) continue;
          if (r.ok && r.v === bd.list[j].v) { if (bd.list[j].k !== 1) { bd.list[j].k = 1; if (GAMES[id].moves || GAMES[id].hold) delete bd.list[j].c; ch = true; } }
          else { bd.list.splice(j, 1); ch = true; } // 再生した結果と合わない記録は消す
        }
        if (GAMES[id].boards === 'day') { const q = top1(GAMES[id], bd.list); if (q) hold.push(q.d + ':' + q.t); }
        if (!ch) break; for (const e of bd.list.filter((x) => !x.h).slice(0, 60)) e.h = await hashId(e.d); // 前からある記録にも、公開用の番号を少しずつ書いておく
        if (await writeBoard(env, id, kind, bd)) { changed = true; break; } if (i === 4) done = false;
      }
    }
    if (MOVIE(GAMES[id]) && done) await env.DB.prepare('DELETE FROM replays WHERE game = ? AND (t < ? OR k IN (SELECT value FROM json_each(?)))').bind(id, now - 3 * 864e5, JSON.stringify(by[id].map((r) => r.d + ':' + r.t).filter((k) => !hold.includes(k)))).run(); // 確かめ終わった動きと、3日より前の残りを消す
  }
  if (changed) await markDirty(env);
  return json(await exportAll(env, now, false));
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
<h1>ランキング管理</h1><p><input id="k" type="password" placeholder="管理の合言葉" autocomplete="off"> <select id="g"></select> <button id="go">見る</button> <button id="nm">打たれた名前</button></p><p id="msg"></p><div id="out"></div>
<script>const G=${JSON.stringify(Object.keys(GAMES))};const $=i=>document.getElementById(i);G.forEach(g=>$('g').add(new Option(g,g)));
async function call(b){const r=await fetch('/api/rank/admin',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+$('k').value},body:JSON.stringify(b)});return r.json()}
async function show(){const r=await call({op:'list',g:$('g').value});if(!r.ok){$('msg').textContent='合言葉がちがうか、表がありません';return}$('msg').textContent='今日 '+r.today.length+'件 / 歴代 '+r.all.length+'件 / 出禁 '+r.bans.length+'台';
$('out').innerHTML=['today','all'].map(k=>'<h2>'+(k==='today'?'今日':'歴代')+'</h2><table><tr><th>記録</th><th>名前</th><th>確かめ</th><th>端末</th><th>時刻</th><th></th></tr>'+r[k].map(e=>'<tr><td>'+e.v+'</td><td>'+(e.s||e.n)+'</td><td>'+(e.k?'済':'まだ')+'</td><td>'+e.d.slice(0,8)+'…</td><td>'+new Date(e.t).toLocaleString('ja-JP')+'</td><td><button class="x" data-d="'+e.d+'" data-t="'+e.t+'">消して出禁</button></td></tr>').join('')+'</table>').join('');
document.querySelectorAll('button.x').forEach(b=>b.onclick=async()=>{if(!confirm('この記録を消して、この端末を出禁にしますか？'))return;await call({op:'ban',g:$('g').value,d:b.dataset.d});show()})}
$('go').onclick=show;
async function names(){const r=await call({op:'names'});if(!r.ok){$('msg').textContent='合言葉がちがいます';return}const E=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');$('msg').textContent='打たれた名前 '+r.names.length+'件（新しい順）';
$('out').innerHTML='<table><tr><th>名前</th><th>時刻</th><th>端末</th><th></th></tr>'+r.names.map(e=>'<tr><td>'+(e.x?'（止めた端末）':E(e.s))+'</td><td>'+new Date(e.at).toLocaleString('ja-JP')+'</td><td>'+E(e.d.slice(0,8))+'…</td><td>'+(e.x?'':'<button class="x" data-d="'+E(e.d)+'" data-w="'+E(e.s)+'" data-m="1">消す</button> <button class="x" data-d="'+E(e.d)+'" data-w="'+E(e.s)+'" data-m="2">消して、この言葉も断る</button> <button class="x" data-d="'+E(e.d)+'" data-w="'+E(e.s)+'" data-m="3">消して、打てなくする</button>')+'</td></tr>').join('')+'</table><h2>使えない言葉（1行に1つ。そのまま＝どこかに入っていたら断る、^＝始まりだけ、最後に$＝終わりだけ、=＝ぴったり同じ時だけ、+＝見のがす）</h2><textarea id="ng" rows="12" style="width:100%;font:inherit"></textarea><p><button id="sv">一覧を保存</button></p>';$('ng').value=r.ng.join('\\n');
$('sv').onclick=async()=>{const q=await call({op:'ng',list:$('ng').value.split('\\n')});$('msg').textContent=q.ok?'保存しました（'+q.count+'個）':'保存できませんでした'};
document.querySelectorAll('button.x').forEach(b=>b.onclick=async()=>{if(!confirm('「'+b.dataset.w+'」を消しますか？記録は残り、名前だけ、えらぶ言葉に戻ります'))return;await call({op:'unname',d:b.dataset.d,word:b.dataset.m==='2'?b.dataset.w:'',stop:b.dataset.m==='3'});names()})}
$('nm').onclick=names;</script>`;
async function admin(req, env, now) {
  if (req.method === 'GET') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (!authed(req, env.ADMIN_KEY)) return json({ ok: false }, 401);
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
  if (b.op === 'names') { let ng = []; try { ng = JSON.parse(await getMeta(env, 'ng', '[]')); } catch { ng = []; } return json({ ok: true, names: (await env.DB.prepare("SELECT d, s, at, x FROM names WHERE s <> '' OR x = 1 ORDER BY at DESC LIMIT 300").all()).results, ng }); }
  if (b.op === 'ng' && Array.isArray(b.list)) { const list = [...new Set(b.list.map((w) => String(w).trim()).filter((w) => NG_FORM.test(w)))]; await setMeta(env, 'ng', JSON.stringify(list)); return json({ ok: true, count: list.length }); }
  if (b.op === 'unname' && typeof b.d === 'string') { // 打った名前だけを消す（記録は残り、えらんだ言葉の名前に戻る）。word＝その言葉も断る、stop＝その端末は、もう打てない
    if (b.word && cleanNick(b.word)) { let ng = []; try { ng = JSON.parse(await getMeta(env, 'ng', '[]')); } catch { ng = []; } if (!ng.includes(b.word)) await setMeta(env, 'ng', JSON.stringify([...ng, b.word])); }
    await env.DB.prepare("UPDATE names SET s = '', x = MAX(x, ?) WHERE d = ?").bind(b.stop ? 1 : 0, b.d).run(); return json({ ok: (await rename(env, b.d, (e) => { delete e.s; })) >= 0 });
  }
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
      if (p === '/api/rank/name') return await setName(req, env, now);
      if (p === '/api/rank/export') return (await githubJob(req, env, now)) ? json(await exportAll(env, now)) : json({ ok: false }, 401);
      if (p === '/api/rank/verify') return req.method === 'POST' && (await githubJob(req, env, now)) ? await verify(req, env, now) : json({ ok: false }, 401);
      if (p === '/api/rank/admin') return await admin(req, env, now);
      return json({ ok: false, why: 'path' }, 404);
    } catch (e) { if (env.DEBUG) console.log('ERR', e && e.stack); return json({ ok: false, why: 'error' }, 500); }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(tick(env, Date.now())); },
};
