# rank
N.K. Works のゲームのランキングのファイル置き場（https://nkworks-games.com/rank/ゲームID.json）。
中身は GitHub Actions（rank-export）が作って置くので、このリポジトリには記録を入れない。
仕組みは文書「お金がかからないランキングの付け方」のとおり。合言葉は Settings → Secrets の EXPORT_KEY。

## ほかのフォルダ
- `worker/` … 受付係（Cloudflare Workers の nkw-rank）の元のコード・表の形・手元の試験。本番の合言葉（TURNSTILE_SECRET・GH_TOKEN）は Cloudflare の設定にだけ入っていて、ここには書かない
- `client/nk-rank.js` … ゲームから読む共通のランキング部品（サイトの /assets/nk-rank.js と同じ物）
