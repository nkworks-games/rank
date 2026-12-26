// 「ナット削り」の1個を、書きとめた押し方からもう一度削って、記録の数を出す（maru＝丸さ％×100／hoso＝1100000−いちばん細い所の1/10000mm）。
// ゲームの本物のページから、計算の部分（CONFIG と DETMATH〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる
//   合わない・途中で切れた時は null。始まりの向き（どの角が上か）も押し方の文字に入っている
export async function makeReplay(site, file, key = 'maru') {
  const html = file || await fetch(site + '/nut-kezuri/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const cut = (a, b) => { const i = html.indexOf('// ===== [SEC:' + a + ']'), j = html.indexOf('// ===== [SEC:' + b + ']', i); if (i < 0 || j < 0) throw new Error('section ' + a); return html.slice(i, j); };
  const code = cut('CONFIG', 'I18N') + cut('DETMATH', 'SHAPE'), X = new Function('"use strict";' + code + '\nreturn { LOG, SIM };')();
  const replay = (c) => { try { const r = X.LOG.replay(c); return r && r[key] > 0 ? r[key] : null; } catch { return null; } };
  replay.mark = () => { let h = 0; for (const v of X.SIM.R) h = (h * 31 + Math.round(v * 1e12) % 1000003) % 9007199254740; return [X.SIM.st.n, h].join('_'); }; // 削り終わった形の細かい印（計算が変わっていないかを、見本とくらべるため）
  return replay;
}
