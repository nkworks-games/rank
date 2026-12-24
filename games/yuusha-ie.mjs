// 「勇者が、家に入ってきました。」の1回を、書きとめた指の動きからもう一度遊び直して、記録の数を出す。
// ゲームの本物のページのプログラムを、そのまま動かす（遊んだ人と同じ計算になる）。画面・音・通信は、何もしない代わりの物にする
//   replay(c, day, e) … c＝書きとめた動き、e.s＝整理券の番号（受付係が、人間確認の券から作った物）。合わない・最後まで行かない時は null
export async function makeReplay(site, file) {
  const html = file || await fetch(site + '/yuusha-ie/?r=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return r.text(); });
  const a = html.indexOf('<script type="module"'), i = html.indexOf('>', a) + 1, j = html.indexOf('</script>', i); if (a < 0 || j < 0) throw new Error('script');
  const X = headless(html.slice(i, j)), replay = (c, day, e) => { try { return X.replayRun(c, e.s); } catch { return null; } };
  replay.mark = () => X.RUN.mark; replay.rule = () => JSON.stringify([Object.entries(X.CONFIG).filter(([k]) => !['VOL', 'RANK', 'HOME_URL', 'SHARE_URL', 'PORTAL', 'LANGS', 'FALLBACK_LANG'].includes(k)), X.SCRIPT]); return replay; // mark＝直前の1回が終わった時の細かい場所、rule＝遊びの数字と台本（どちらも check-yuusha.mjs が使う）
}

function headless(code) {
  const none = () => {};
  // 絵をかく係の代わり：何をかいても何もしない
  const pen = (w, h) => new Proxy({}, { get(o, k) { if (k in o) return o[k]; if (k === 'getImageData' || k === 'createImageData') return (x, y, a, b) => { const p = Math.abs(a || w) | 0, q = Math.abs(b || h) | 0; return { width: p, height: q, data: new Uint8ClampedArray(p * q * 4) }; }; if (k === 'measureText') return () => ({ width: 0 }); if (/^create/.test(String(k))) return () => ({ addColorStop: none, setTransform: none }); return none; }, set(o, k, v) { o[k] = v; return true; } });
  // 画面の部品の代わり
  class El {
    constructor() { this.style = { setProperty: none, removeProperty: none }; this.classList = { add: none, remove: none, toggle: none, contains: () => false }; this.dataset = {}; this.width = this.height = 0; this.textContent = this.innerHTML = this.className = ''; this.hidden = false; this.offsetWidth = this.offsetHeight = 0; this.pen = null; }
    getContext() { return (this.pen = this.pen || pen(this.width, this.height)); }
    getBoundingClientRect() { return { left: 0, top: 0, right: 390, bottom: 664, width: 390, height: 664 }; }
    appendChild(x) { return x; } querySelector() { return new El(); } querySelectorAll() { return []; } closest() { return null; } getAttribute() { return null; }
    append() {} prepend() {} remove() {} removeChild() {} setAttribute() {} removeAttribute() {} addEventListener() {} removeEventListener() {} animate() {} focus() {} click() {}
  }
  const byName = new Map(), find = (s) => { if (!byName.has(s)) byName.set(s, new El()); return byName.get(s); };
  const document = Object.assign(new El(), { hidden: false, readyState: 'complete', documentElement: new El(), head: new El(), body: new El(), createElement: () => new El(), querySelector: find, getElementById: (s) => find('#' + s), querySelectorAll: () => [] });
  const window = Object.assign(new El(), { innerWidth: 390, innerHeight: 664, devicePixelRatio: 1, document });
  const never = () => 0, env = { window, document, self: window, navigator: { userAgent: '', vibrate: none, language: 'ja' }, location: { hostname: 'replay', href: '', search: '', pathname: '/' }, localStorage: { getItem: () => null, setItem: none, removeItem: none }, performance: { now: () => 0 }, requestAnimationFrame: never, setTimeout: never, clearTimeout: none, setInterval: never, clearInterval: none, getComputedStyle: () => ({ getPropertyValue: () => '', paddingTop: '0px', paddingBottom: '0px' }), fetch: () => new Promise(none), AudioContext: undefined, webkitAudioContext: undefined, Image: El, matchMedia: () => ({ matches: false, addEventListener: none }) };
  const names = Object.keys(env); return new Function(...names, '"use strict";' + code + '\nreturn { replayRun, RUN, CONFIG, SCRIPT };')(...names.map((n) => env[n]));
}
