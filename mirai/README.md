# 未来の答え合わせ（X @tkver005 の自動投稿）

占いの投稿係（`queue/`・`post.yml`）とは別の仕組み。こちらを動かしても、占いの投稿・Threads・Instagram は動かない。

- `config.json` … `enabled` が全体のスイッチ。`false` なら1本も出ない
- `posts.json` … 投稿の予定。1本は `{ id, at, text, reply, image, ok }`
- `posted.json` … 出した記録
- `images/` … 画像（JPEG）

## 出るための条件（全部そろったときだけ）
1. `enabled` が true
2. `ok` の印が、日時・本文・返信・画像と合っている（TKさんがOKしたあとに付ける。1文字でも変えると無効になる）
3. 〔 〕が残っていない、全角140字以内、URLなし、「必ず」「絶対」なし
4. 鍵のアカウントが `config.json` の `account` と同じ
5. 予定時刻から3時間以内（過ぎたら見送り。あとから勝手に出さない）

## 使い方
- `node mirai/post.js list` … 予定と点検結果
- `node mirai/post.js check` … 鍵のアカウント名だけ確認
- `DRY_RUN=1 node mirai/post.js` … 出さずに流れを確認
- `node --test mirai/test/*.test.js` … 自動テスト

いいね・フォロー・他人への返信は自動化しない。返信を付けるのは、自分の投稿への「判定のしかた」だけ。
