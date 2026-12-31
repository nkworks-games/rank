// 「煩悩が消えない」の1回を、書きとめた「押す・離す」からもう一度撞き直して、記録の数（消した数×100万＋近さ。138994157＝138個＝悟り＋30）を出す。
// ゲームの本物のページから、決まりの部分（CONFIG〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる。
//   起きることは全員同じなので、整理券は使わない。形がおかしい・とちゅうで終わる・終わりまで行かない時は null
export async function makeReplay(site, file) {
  const html = file || await fetch(site + '/bonno-kienai/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const i = html.indexOf('// ===== [SEC:CONFIG]'), j = html.indexOf('// ===== [SEC:I18N]', i); if (i < 0 || j < 0 || !html.slice(i, j).includes('[SEC:LOG]')) throw new Error('ページにまだランキング用の決まりがない');
  const X = new Function('"use strict";' + html.slice(i, j) + '\nreturn { replayRun };')();
  const replay = (c) => { try { return X.replayRun(c); } catch { return null; } };
  replay.mark = () => X.replayRun.mark;   // 終わった時の細かい場所（計算が変わっていないかを、見本とくらべるため）
  return replay;
}
