# Web 版を公開するときのメモ

スマホ（主に iPhone の Safari）で使う Web アプリとして公開するときに、やることと注意点をまとめたもの。
**2026-12-21 に公開した：https://utanavi.expo.app**（EAS Hosting、プロジェクト ID は app.json の extra.eas.projectId）。
更新して出し直すとき：`npx expo export --platform web` → `npx eas-cli deploy --prod`（出し直す前に開発者に確認する）。
出し直したあと、本番がまだ前の版を返すことがあった（2026-12-22）。`curl -s https://utanavi.expo.app/ | Select-String entry-` の名前が `dist/_expo/static/js/web/entry-*.js` と違ったら、`npx eas-cli deploy:alias --prod --id=<Deployment URL の -- の後ろ>` で本番に割り当て直す。割り当て直しても切り替わるまで数分かかることがある（2026-12-22 は5分ほど）ので、少し待ってから見直す。

## 公開までの手順

### 1. SQLite 用のヘッダーを Safari に対応した値に変える（済：2026-12-08、feature/web-prep）

Web 版の SQLite（expo-sqlite）は SharedArrayBuffer を使うので、ページに COOP / COEP ヘッダーが要る。
前は `Cross-Origin-Embedder-Policy: credentialless` にしていたが、**iPhone の Safari はこの値に対応していない**ので `require-corp` に変えた。

- 変更する場所（2か所とも同じ値にする）
  - `app.json` の `plugins` → `expo-router` → `headers`（公開先で付くヘッダー）
  - `metro.config.js` の `enhanceMiddleware`（開発サーバーで付くヘッダー）
- 変更後の値：`Cross-Origin-Embedder-Policy: require-corp`（`Cross-Origin-Opener-Policy: same-origin` はそのまま）
- `require-corp` で、PC の Chrome の開発サーバーでは Spotify ログイン・ListenBrainz・自動追加（MusicBrainz）・ファイル取り込みが動いた（2026-12-15）

### 2. ホーム画面に追加したときの見た目を整える（済：manifest・アイコン「うたなび」・案内・バックアップ）

Safari は7日間開かれなかったサイトのデータを消すことがある。ホーム画面に追加した Web アプリは別扱いになると言われているので、ホーム画面に追加して使ってもらう前提にする。

- アプリ名・アイコン・テーマ色：`public/manifest.json`・`public/icon-*.png`・`public/apple-touch-icon.png`、`src/app/+html.tsx` で読み込む
- 案内とバックアップ：「設定」タブ →「データの保存と復元」（`src/app/backup.tsx`、`src/db/backup.ts`）。Spotify のログイン情報はファイルに入れない

### 2.5. 出力の形式と安全用のヘッダー（済：2026-12-15、feature/deploy-prep）

- **`app.json` の `web.output` は `static`**（前もって作った HTML を配るだけ）。`server` だとページを開くたびにサーバーで画面を作り、Expo Hosting の無料枠（1リクエストあたり CPU 10ms まで）を超えるおそれがある
  - `static` では `/sung/<曲ID>` のような可変のパスを直接開くと 404 になるので、歌った記録の画面は `/sung?trackId=…` にした。**可変のパス（`[id].tsx`）の画面を足さない**
- `app.json` の `headers` に足したもの（公開先・`npx expo serve`・開発サーバーで付く）
  - 開発サーバーは分割したコードを eval で読み込むので、`app.config.js` が**開発中だけ** CSP に `'unsafe-eval'` を足す（`npx expo export` では足さない）。CSP を書き換えるときは `app.json` を直す
  - `Content-Security-Policy`：スクリプトは自分のサイトからだけ、通信は自分のサイトと Spotify・ListenBrainz・MusicBrainz だけ、ほかのサイトに埋め込ませない
  - `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`
- **CSP の中の `sha256-…` は、Expo が HTML に入れる1行のスクリプト（`globalThis.__EXPO_ROUTER_HYDRATE__=true;`）を許すためのもの。** Expo を上げたらこの1行が変わっていないか確かめる（変わっていたら画面が出なくなる）：

  ```powershell
  npx expo export --platform web
  Select-String -Path dist/index.html -Pattern '<script id="_R_">[^<]*' | ForEach-Object { $_.Matches.Value }
  # → <script id="_R_">globalThis.__EXPO_ROUTER_HYDRATE__=true; なら OK。違ったら app.json の sha256 を作り直す
  ```
- 通信先を増やしたら（新しい API など）、CSP の `connect-src` にも足す
- 本番と同じ形をこの PC で確かめる：`npx expo export --platform web` → `npx expo serve --port 8082` → Chrome で `http://127.0.0.1:8082`（8081 とはデータが別。Spotify のログインは Redirect URI が違うので試せない）

### 3. ホスティング先に公開する

**ヘッダーを付けられるところ**でないと SQLite が動かない。

| 候補 | 使えるか | メモ |
|---|---|---|
| EAS Hosting（Expo 公式） | ○（第一候補） | `app.json` の `headers` 設定がそのまま使える（`static` でも付く） |
| Cloudflare Pages / Netlify / Vercel | ○ | `app.json` の `headers` は効かないので、それぞれのヘッダー設定ファイルに同じヘッダー（COOP / COEP / CSP など）を書く |
| GitHub Pages | × | ヘッダーを付けられない |

EAS Hosting の流れ（コマンドは公開する前に Expo の最新のドキュメントで確認する）：

```powershell
npm install -g eas-cli        # 初回だけ
eas login                     # 自分の Expo アカウント（salvador_0321）
npx expo export --platform web
eas deploy                    # 本番にするときは --prod
```

- **無料枠（2026-12-15 に expo.dev/pricing で確認）**：月 10 万リクエスト、CPU 100 万 ms（1リクエスト 10ms まで）、保存 1GB、別名（alias）5つ、独自ドメインなし。プレビューの公開（本番にしていないもの）は 30 日で消える
  - 1回開くと HTML・JS・wasm などで数十リクエストになる。友達数人なら足りるが、人が増えたら数を見る
  - **無料プランで上限を超えたときにどうなるか（止まるのか）はページに書いていない。** 支払い方法を登録しなければ請求は来ないはずだが、公開する前にアカウントの Billing の画面で確かめる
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
- [ ] 下部タブ、場面、ほかの曲を出す、歌った記録、十八番リスト、おすすめの履歴、グループが動く
- [ ] 歌った記録の画面で再読み込みしても開ける（`/sung?trackId=…`）
- [ ] Safari の開発メニュー（Mac）か Chrome の DevTools で、CSP の違反（Refused to …）が出ていない
- [ ] ホーム画面に追加して開いても同じように動き、データが残っている

## 注意点（覚えておくこと）

- **同じ Wi-Fi で `http://192.168.…:8081` を iPhone の Safari で開いても SQLite は動かない**。SharedArrayBuffer は https（か localhost）でしか使えないため。Safari での確認は公開後（https）にする（Expo Go はアプリなので関係なく動く）
- **2つのタブで同時に開くと、後のタブは DB を開けない**（「別のタブで開いています」と出る）。Web の SQLite は1つのタブしかファイルを持てないため
- グループのリンクは Web では `#m=…`（# の後ろはサーバーに送られないので、公開先のログに曲リストが残らない）
- Safari の「7日でデータを消す」は、ホーム画面に追加すれば対象外と言われているが、資料によって説明がばらつく。大事なデータが消えても困らないよう、バックアップの機能があるとよい
- ブラウザからは User-Agent を付けられないので、MusicBrainz への問い合わせはブラウザの User-Agent になる（iPhone アプリ版なら連絡先入りの User-Agent を付ける）
- 再生履歴・データファイル・マイクの音声は端末の外に送らない。公開しても、サーバーに履歴を置かない作りは変えない

## まだ確かめていないこと

- `require-corp`・CSP にしたとき、iPhone の Safari で全部の機能が動くか（PC の Chrome の `npx expo serve` では確認する）
- ホーム画面に追加した Web アプリで、データ（SQLite）が7日以上残るか
- 無料プランで上限を超えたときの動き（止まるのか）、今の `eas deploy` のやり方
- iPhone の Safari で、ファイル アプリから JSON を選べるか

## 参考

- [caniuse: Cross-Origin-Embedder-Policy: credentialless](https://caniuse.com/mdn-http_headers_cross-origin-embedder-policy_credentialless)（Safari は非対応）
- [WebKit Bugzilla 230550](https://bugs.webkit.org/show_bug.cgi?id=230550)
- [web.dev: Storage for the web](https://web.dev/articles/storage-for-the-web)（Safari の7日ルール）
- [Apple Developer Forums: Safari iOS PWA Data Persistence Beyond 7 Days](https://developer.apple.com/forums/thread/710157)
- [Expo: expo-sqlite の Web の設定](https://docs.expo.dev/versions/latest/sdk/sqlite/)
