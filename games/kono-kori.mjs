// 「この氷、どこで切る？」の切り方を再生して、％×100（整数）を出す。
// ゲームの本物のページから、物理の部分（DETMATH・CONFIG・PHYS）をそのまま読んで使う。遊んだ人と同じ計算になる
// days を true にすると「今日の氷」用：記録の日（例 20261222）の氷の形で再生する
export async function makeReplay(site, days = false) {
  const html = await fetch(site + '/kono-kori/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const cut = (a, b) => { const i = html.indexOf('// ===== [SEC:' + a + ']'), j = html.indexOf('// ===== [SEC:' + b + ']'); if (i < 0 || j < 0) throw new Error('section ' + a); return html.slice(i, j); };
  const det = html.slice(html.indexOf('// ===== [SEC:DETMATH]'), html.indexOf('})(Math);', html.indexOf('// ===== [SEC:DETMATH]')) + 9);
  const ver = (html.match(/planck@([0-9.]+)\//) || [])[1];
  new Function(det)();                      // 三角関数を、どの端末でも同じ物に替える（planck を読む前に）
  const planck = (await import('planck')).default;
  const pv = JSON.parse((await import('node:fs')).readFileSync(new URL('../node_modules/planck/package.json', import.meta.url), 'utf8')).version;
  if (ver && ver !== pv) throw new Error(`planck の版がちがう：ゲーム ${ver} / ここ ${pv}`);
  const { CONFIG, IceSim, setIce } = new Function('planck', cut('CONFIG', 'I18N') + cut('PHYS', 'STATE') + ';return { CONFIG, IceSim, setIce: typeof setIce === "function" ? setIce : null };')(planck);
  if (days && !setIce) throw new Error('ページにまだ「今日の氷」がない');
  return (code, day = 0) => {
    if (days ? !day : day) return null;
    if (setIce && !setIce(day)) return null; // その日の氷の形にする（0＝定番）
    const c = String(code).split('_').map((p) => p.split('.').map((v) => parseInt(v, 36) / 1e4));
    if (c.length < 1 || c.length > CONFIG.CUTS || // もう切れる氷がなくなって、2回で終わることもある
       c.some((p) => p.length !== 4 || p.some((v) => !Number.isFinite(v)))) return null;
    const S = new IceSim(CONFIG, planck);
    for (const x of c) { if (!S.cut(...x)) return null; let n = 0; while (S.moving && n++ < 40000) S.step(CONFIG.FIXED); S.events.length = 0; }
    return Math.round(S.fill() * 10000);
  };
}
