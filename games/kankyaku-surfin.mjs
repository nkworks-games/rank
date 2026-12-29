// 「観客の波でサーフィン」の1回を、書きとめた指の動きからもう一度乗り直して、運ばれた人数を出す。
// ゲームの本物のページから、決まりの部分（CONFIG〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる
//   席の並びは、整理券から作った番号（e.s）で決まる。形がおかしい・先に落ちる時は null
export async function makeReplay(site, file) {
  const html = file || await fetch(site + '/kankyaku-surfin/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const i = html.indexOf('// ===== [SEC:CONFIG]'), j = html.indexOf('// ===== [SEC:I18N]', i); if (i < 0 || j < 0 || !html.slice(i, j).includes('[SEC:LOG]')) throw new Error('ページにまだランキング用の決まりがない');
  const X = new Function('"use strict";' + html.slice(i, j) + '\nreturn { replayRun };')();
  const replay = (c, day = 0, e = {}) => { try { return X.replayRun(c, e.s); } catch { return null; } };
  replay.mark = () => X.replayRun.mark;   // 終わった時の細かい場所（計算が変わっていないかを、見本とくらべるため）
  return replay;
}
