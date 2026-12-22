# rank
N.K. Works のゲームのランキングのファイル置き場（https://nkworks-games.com/rank/ゲームID.json）。
中身は GitHub Actions（rank-export）が作って置くので、このリポジトリには記録を入れない。
仕組みは文書「お金がかからないランキングの付け方」のとおり。合言葉は Settings → Secrets の EXPORT_KEY。

## ほかのフォルダ
- `worker/` … 受付係（Cloudflare Workers の nkw-rank）の元のコード・表の形・手元の試験。本番の合言葉（TURNSTILE_SECRET・GH_TOKEN）は Cloudflare の設定にだけ入っていて、ここには書かない
- `client/nk-rank.js` … ゲームから読む共通のランキング部品（サイトの /assets/nk-rank.js と同じ物）

## 「この氷、どこで切る？」の2つの表
- `kono-kori` … 定番の氷。歴代だけ（`boards: 'all'`）
- `kono-kori-day` … 今日の氷。今日だけ（`boards: 'day'`）。毎日0時にゼロから始まる。送る時は `day`（例 20261222）が要り、日付がちがう記録は断る。書き出しには、昨日の1位の切り方（`yday`）もつく

## 「皿はじき」の2つの表
- `sara-hajiki-3` … ふつう／`sara-hajiki-4` … チャレンジ／`sara-hajiki-5` … ULTRA（100打まで）。歴代だけ（`boards: 'all'`）。`v` は 打数×100000＋1/100秒で、小さいほど上（打数が先、同じ打数なら速い方が上）
- 送られた「打った時刻と場所の列」を、`games/sara-hajiki.mjs` がゲームのページの計算で再生し、合わない記録を消す。ゲームのページで `CONFIG`・`TEXT`・`DETMATH`・`SIM`・`PLATES` の区切りの名前と順番を変えない
- **打つ感触や難しさ（`CONFIG` の数字・`SIM` の中身）を変えると、前の記録とくらべられなくなる。** 変えた時は、表をゼロから始めるか決める
