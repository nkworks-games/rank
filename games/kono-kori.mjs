// 「この氷、どこで切る？」の切り方を再生して、％×100（整数）を出す。
// ゲームの本物のページから、物理の部分（DETMATH・CONFIG・PHYS）をそのまま読んで使う。遊んだ人と同じ計算になる
export async function makeReplay(site) {
  const html = await fetch(site + '/kono-kori/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const cut = (a, b) => { const i = html.indexOf('// ===== [SEC:' + a + ']'), j = html.indexOf('// ===== [SEC:' + b + ']'); if (i < 0 || j < 0) throw new Error('section ' + a); return html.slice(i, j); };
  const det = html.slice(html.indexOf('// ===== [SEC:DETMATH]'), html.indexOf('})(Math);', html.indexOf('// ===== [SEC:DETMATH]')) + 9);
  const ver = (html.match(/planck@([0-9.]+)\//) || [])[1];
  new Function(det)();                      // 三角関数を、どの端末でも同じ物に替える（planck を読む前に）
  const planck = (await import('planck')).default;
  const pv = JSON.parse((await import('node:fs')).readFileSync(new URL('../node_modules/planck/package.json', import.meta.url), 'utf8')).version;
  if (ver && ver !== pv) throw new Error(`planck の版がちがう：ゲーム ${ver} / ここ ${pv}`);
  const { CONFIG, IceSim } = new Function('planck', cut('CONFIG', 'I18N') + cut('PHYS', 'STATE') + ';return { CONFIG, IceSim };')(planck);
  return (code) => {
    const c = String(code).split('_').map((p) => p.split('.').map((v) => parseInt(v, 36) / 1e4));
    if (c.length !== CONFIG.CUTS || c.some((p) => p.length !== 4 || p.some((v) => !Number.isFinite(v)))) return null;
    const S = new IceSim(CONFIG, planck);
    for (const x of c) { if (!S.cut(...x)) return null; let n = 0; while (S.moving && n++ < 40000) S.step(CONFIG.FIXED); S.events.length = 0; }
    return Math.round(S.fill() * 10000);
  };
}
