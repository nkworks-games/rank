// 「新品のソファ、何％届く？」の1回を、書きとめた指の動きからもう一度運び直して、記録の数（残った％×100）を出す。
// ゲームの本物のページから、計算の部分（CONFIG・DETMATH〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる
//   合わない・最後まで届かない時は null。家は毎回同じなので、整理券は使わない
export async function makeReplay(site, file) {
  const html = file || await fetch(site + '/shinpin-sofa/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const cut = (a, b) => { const i = html.indexOf('// ===== [SEC:' + a + ']'), j = html.indexOf('// ===== [SEC:' + b + ']', i); if (i < 0 || j < 0) throw new Error('section ' + a); return html.slice(i, j); };
  const code = cut('DETMATH', 'NAMING'), X = new Function('"use strict";' + cut('CONFIG', 'I18N') + code + '\nreturn { replayRun, RUN, S };')();
  const replay = (c) => { try { return X.replayRun(c); } catch { return null; } };
  replay.mark = () => [X.RUN.n, X.S.x, X.S.y, X.S.a, X.S.area].map((v) => Math.round(v * 1e9)).join('_');   // 終わった時の細かい場所（計算が変わっていないかを、見本とくらべるため）
  replay.rule = () => code.replace(/\/\/.*$/gm, '').replace(/\s+/g, ' '); return replay;
}
