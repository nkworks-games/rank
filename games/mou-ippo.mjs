// 「もう一歩、前へ。」の1回を、書きとめた指の動きからもう一度遊び直して、記録の数（1956＝19.56秒）を出す。
// ゲームの本物のページから、決まりの部分（CONFIG〜LOG の区切り）をそのまま読んで使う。遊んだ人と同じ計算になる。音や絵を出す所は、何もしない代わりの物にする
//   くしゃみや身ぶるいの起きる所は、全員同じ。形がおかしい・立つ場所がちがう・終わる刻みが合わない時は null
export async function makeReplay(site, file, st = 0) { // st＝立つ場所（0＝一歩まえ、1＝一歩うしろ）
  const html = file || await fetch(site + '/mou-ippo/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const i = html.indexOf('// ===== [SEC:CONFIG]'), j = html.indexOf('// ===== [SEC:I18N]', i); if (i < 0 || j < 0 || !html.slice(i, j).includes('[SEC:LOG]')) throw new Error('ページにまだランキング用の決まりがない');
  const lane = () => ({ pk: Array.from({ length: 176 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0 })), i: 0, zone: 'bowl', x: 0, at: -9, n: 0, mark: null });
  const none = () => {}, spot = { at: 0, position: { set: none } }, env = {
    innerWidth: 390, innerHeight: 664, document: { getElementById: () => ({}) }, lanes: [lane(), lane()], P_MAX: 176, DROPS: 140, drops: Array.from({ length: 140 }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 })), ripples: [spot],
    splash: none, mark: none, tone: none, puff: none, praise: none, goldTick: none, showResult: none, t: String, CER: { END: 9 },
  }, names = Object.keys(env);
  // dropI・ripI は、しぶきと波紋の順番（見た目だけ）。clearInput は、最後の一滴を飛ばした時に、指をはなしたことにする係
  const X = new Function(...names, '"use strict"; let dropI = 0, ripI = 0; const clearInput = () => { G.hold = 0; };' + html.slice(i, j) + '\nreturn { replayRun };')(...names.map((k) => env[k]));
  const replay = (c) => { try { return X.replayRun(c, st); } catch { return null; } };
  replay.mark = () => X.replayRun.mark; // 終わった時の細かい場所（計算が変わっていないかを、見本とくらべるため）
  return replay;
}
