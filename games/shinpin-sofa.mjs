// 「新品のソファ、何％届く？」の1回を、書きとめた指の動きからもう一度運び直して、記録の数（残った％×100）を出す。
// ゲームの本物のページから、計算の部分（CONFIG・DETMATH〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる
//   合わない・最後まで届かない時は null。家は全員同じなので、整理券は使わない
// days を true にすると「今日の部屋」用：記録の日（例 20261226）の家で運び直す
export async function makeReplay(site, file, days = false) {
  const html = file || await fetch(site + '/shinpin-sofa/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const cut = (a, b) => { const i = html.indexOf('// ===== [SEC:' + a + ']'), j = html.indexOf('// ===== [SEC:' + b + ']', i); if (i < 0 || j < 0) throw new Error('section ' + a); return html.slice(i, j); };
  const code = cut('DETMATH', 'NAMING'), X = new Function('"use strict";' + cut('CONFIG', 'I18N') + code + '\nreturn { replayRun, RUN, S, setHouse: typeof setHouse === "function" ? setHouse : null };')();
  if (days && !X.setHouse) throw new Error('ページにまだ「今日の部屋」がない');
  const replay = (c, day = 0) => { try { if (days ? !day : day) return null; if (X.setHouse && !X.setHouse(day)) return null; return X.replayRun(c); } catch { return null; } };   // 0＝いつもの家
  replay.mark = () => [X.RUN.n, X.S.x, X.S.y, X.S.a, X.S.area].map((v) => Math.round(v * 1e9)).join('_');   // 終わった時の細かい場所（計算が変わっていないかを、見本とくらべるため）
  replay.rule = () => code.replace(/\/\/.*$/gm, '').replace(/\s+/g, ' '); return replay;
}
