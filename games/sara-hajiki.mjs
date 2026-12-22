// 「皿はじき」の一回を再生して、記録の数（打数×100000＋1/100秒）を出す。
// ゲームの本物のページから、計算の部分（CONFIG・DETMATH・SIM）をそのまま読んで使う。遊んだ人と同じ計算になる
export async function makeReplay(site, level) {
  const html = await fetch(site + '/sara-hajiki/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const cut = (a, b) => { const i = html.indexOf('// ===== [SEC:' + a + ']'), j = html.indexOf('// ===== [SEC:' + b + ']', i); if (i < 0 || j < 0) throw new Error('section ' + a); return html.slice(i, j); };
  const SIM = new Function(cut('CONFIG', 'TEXT') + cut('DETMATH', 'PLATES') + '\nreturn SIM;')();
  return (c) => { try { return SIM.replay(level, SIM.decode(c)); } catch { return null; } };
}
