// 「障子ぶち抜き」の1回を、書きとめた指の動きからもう一度走り直して、記録の数（走ったm×10億＋請求額）を出す。
// ゲームの本物のページから、決まりの部分（CONFIG〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる
//   いつもの障子は、整理券から作った番号（e.s）で障子の並びが決まる。合わない・終わる刻みがちがう時は null
// days を true にすると「今日の障子」用：記録の日（例 20261228）の並びで走り直す（全員同じ並びなので、整理券は使わない）
export async function makeReplay(site, file, days = false) {
  const html = file || await fetch(site + '/shoji-buchinuki/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const i = html.indexOf('// ===== [SEC:CONFIG]'), j = html.indexOf('// ===== [SEC:I18N]', i); if (i < 0 || j < 0 || !html.slice(i, j).includes('[SEC:LOG]')) throw new Error('ページにまだランキング用の決まりがない');
  const code = html.slice(i, j), X = new Function('"use strict";' + code + '\nreturn { replayRun };')();
  const replay = (c, day = 0, e = {}) => { try { if (days ? !day : day) return null; return X.replayRun(c, days ? 0 : e.s, day); } catch { return null; } };
  replay.mark = () => X.replayRun.mark;   // 終わった時の細かい場所（計算が変わっていないかを、見本とくらべるため）
  return replay;
}
