# Web 版を公開するときのメモ

スマホ（主に iPhone の Safari）で使う Web アプリとして公開するときに、やることと注意点をまとめたもの。
まだ公開していない（2026-12-08 時点）。公開するときは上から順に進める。

## 公開までの手順

### 1. SQLite 用のヘッダーを Safari に対応した値に変える（済：2026-12-08、feature/web-prep）

Web 版の SQLite（expo-sqlite）は SharedArrayBuffer を使うので、ページに COOP / COEP ヘッダーが要る。
前は `Cross-Origin-Embedder-Policy: credentialless` にしていたが、**iPhone の Safari はこの値に対応していない**ので `require-corp` に変えた。

- 変更する場所（2か所とも同じ値にする）
  - `app.json` の `plugins` → `expo-router` → `headers`（公開先で付くヘッダー）
  - `metro.config.js` の `enhanceMiddleware`（開発サーバーで付くヘッダー）
- 変更後の値：`Cross-Origin-Embedder-Policy: require-corp`（`Cross-Origin-Opener-Policy: same-origin` はそのまま）
- `require-corp` でも、Spotify・ListenBrainz・MusicBrainz への通信は CORS に対応しているので動くはず（**未確認**）
- 変えたら PC の Chrome でも一通り動くか確かめる（ログイン、読み込み、ファイル取り込み、自動追加）

### 2. ホーム画面に追加したときの見た目を整える（済：manifest・アイコン・案内・バックアップ。アイコンはまだ Expo の初期のもの）

Safari は7日間開かれなかったサイトのデータを消すことがある。ホーム画面に追加した Web アプリは別扱いになると言われているので、ホーム画面に追加して使ってもらう前提にする。

- アプリ名・アイコン・テーマ色：`public/manifest.json`・`public/icon-*.png`・`public/apple-touch-icon.png`、`src/app/+html.tsx` で読み込む
- 案内とバックアップ：☰ →「データの保存と復元」（`src/app/backup.tsx`、`src/db/backup.ts`）。Spotify のログイン情報はファイルに入れない
- 残り：アプリのアイコンを自分のものにする（`assets/images/icon.png` を差し替え、public/ の3つも作り直す）

### 3. ホスティング先に公開する

**ヘッダーを付けられるところ**でないと SQLite が動かない。

| 候補 | 使えるか | メモ |
|---|---|---|
| EAS Hosting（Expo 公式） | ○（第一候補） | `app.json` の `headers` 設定がそのまま使える。`app.json` の `web.output` は今 `server` |
| Cloudflare Pages / Netlify / Vercel | ○ | それぞれのヘッダー設定ファイルに COOP / COEP を書く。`web.output` を `single` か `static` にする必要がありそう |
| GitHub Pages | × | ヘッダーを付けられない |

EAS Hosting の流れ（コマンドは公開する前に Expo の最新のドキュメントで確認する）：

```powershell
npm install -g eas-cli        # 初回だけ
eas login                     # 自分の Expo アカウント（salvador_0321）
npx expo export --platform web
eas deploy                    # 本番にするときは --prod
```

- **無料枠の上限は未確認**。公開する前に確かめる（運用費0円の前提）
- `.env` の `EXPO_PUBLIC_…` は `npx expo export` のときに JavaScript に埋め込まれる。**export する PC に `.env` があること**を確かめる
- `EXPO_PUBLIC_…` に入れた値は、公開すると誰でもブラウザから読める。Spotify の Client ID と MusicBrainz の連絡先（GitHub の URL）は見られても問題ない値。**ListenBrainz のトークンなどの秘密の値は絶対に入れない**

### 4. Spotify の開発者ダッシュボードを更新する

- Redirect URIs に `https://<公開した URL>/spotify-auth` を追加する（`http://127.0.0.1:8081/spotify-auth` は PC での開発用に残す）
- 友達にも使ってもらう場合は User Management に追加する（**開発モードは5人まで**。アプリの持ち主は Premium が必要）

### 5. iPhone で確かめる

- [ ] Safari で公開 URL を開ける
- [ ] 最初の設定（ジャンル → アーティスト → 曲カード）が終わり、再読み込みしても設定が残っている（＝SQLite が動いている）
- [ ] Spotify でログインでき、戻ってきて取り込まれる
- [ ] ListenBrainz のユーザー名で読み込める
- [ ] 「今すぐ読み込む」でアーティストが自動追加される（MusicBrainz）
- [ ] 「ファイルを選んで取り込む」で、ファイル アプリから JSON を選べる
- [ ] ☰ メニュー、ほかの曲を出す、音域、歌った記録、十八番リストが動く
- [ ] ホーム画面に追加して開いても同じように動き、データが残っている

## 注意点（覚えておくこと）

- **同じ Wi-Fi で `http://192.168.…:8081` を iPhone で開いても SQLite は動かない**。SharedArrayBuffer は https（か localhost）でしか使えないため。iPhone での確認は公開後（https）にする
- Safari の「7日でデータを消す」は、ホーム画面に追加すれば対象外と言われているが、資料によって説明がばらつく。大事なデータが消えても困らないよう、バックアップの機能があるとよい
- ブラウザからは User-Agent を付けられないので、MusicBrainz への問い合わせはブラウザの User-Agent になる（iPhone アプリ版なら連絡先入りの User-Agent を付ける）
- 再生履歴・データファイル・マイクの音声は端末の外に送らない。公開しても、サーバーに履歴を置かない作りは変えない
- 将来のマイクでの音域測定は、https なら Web でも使える

## まだ確かめていないこと

- `require-corp` にしたとき、iPhone の Safari と PC の Chrome で全部の機能が動くか
- ホーム画面に追加した Web アプリで、データ（SQLite）が7日以上残るか
- EAS Hosting の無料枠の上限と、今の `eas deploy` のやり方
- iPhone の Safari で、ファイル アプリから JSON を選べるか

## 参考

- [caniuse: Cross-Origin-Embedder-Policy: credentialless](https://caniuse.com/mdn-http_headers_cross-origin-embedder-policy_credentialless)（Safari は非対応）
- [WebKit Bugzilla 230550](https://bugs.webkit.org/show_bug.cgi?id=230550)
- [web.dev: Storage for the web](https://web.dev/articles/storage-for-the-web)（Safari の7日ルール）
- [Apple Developer Forums: Safari iOS PWA Data Persistence Beyond 7 Days](https://developer.apple.com/forums/thread/710157)
- [Expo: expo-sqlite の Web の設定](https://docs.expo.dev/versions/latest/sdk/sqlite/)
