// GitHub の身分証（OIDC）の確かめを、手元で作った鍵で試す
const W = (await import('../src/index.js')).default;
const { generateKeyPairSync, createSign } = await import('node:crypto');
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
globalThis.fetch = async (u) => { if (String(u).includes('jwks')) return new Response(JSON.stringify({ keys: [jwk] })); throw new Error('net ' + u); };
const b64u = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const make = (body, kid = 'k1', key = privateKey) => { const h = b64u({ alg: 'RS256', kid, typ: 'JWT' }), p = b64u(body); const s = createSign('RSA-SHA256').update(h + '.' + p).sign(key).toString('base64url'); return h + '.' + p + '.' + s; };
const now = Math.floor(Date.now() / 1000), good = { iss: 'https://token.actions.githubusercontent.com', aud: 'nkw-rank', repository: 'nkworks-games/rank', exp: now + 300, nbf: now - 5 };
const env = { GH_REPO: 'nkworks-games/rank', DB: { prepare: () => ({ bind() { return this; }, first: async () => null, run: async () => ({ meta: { changes: 1 } }), all: async () => ({ results: [] }) }) } };
const call = (tok) => W.fetch(new Request('https://nkworks-games.com/api/rank/export', { headers: { authorization: 'Bearer ' + tok } }), env).then((r) => r.status);
let ng = 0; const ok = (n, c, i = '') => { console.log((c ? 'OK ' : 'NG ') + n + ' ' + i); if (!c) ng++; };
ok('正しい身分証は通る', (await call(make(good))) === 200);
ok('ほかのリポジトリの身分証は断る', (await call(make({ ...good, repository: 'someone/rank' }))) === 401);
ok('宛先（aud）がちがうと断る', (await call(make({ ...good, aud: 'other' }))) === 401);
ok('期限切れは断る', (await call(make({ ...good, exp: now - 10 }))) === 401);
ok('ちがう鍵で署名した物は断る', (await call(make(good, 'k1', generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey))) === 401);
ok('合言葉が入っていない時、ただの文字では通らない', (await call('anything')) === 401);
console.log(ng ? ng + ' 件 NG' : '全部OK'); process.exit(ng ? 1 : 0);
