# うたなび　システム構成と開発環境

カラオケで「知っていて、歌えて、場に合う」1曲を選ぶアプリ。公開先：https://utanavi.expo.app（2026-12-22 時点）

> 構成図は Mermaid で書いている。GitHub ではそのまま図になる。VS Code のプレビュー（Ctrl+Shift+V）で図にするには拡張機能「Markdown Preview Mermaid Support」が要る。

## 1. 構成図

```mermaid
flowchart LR
  subgraph Device["利用者の端末（iPhone の Safari・ホーム画面／Expo Go）<br/>サーバーなし。計算もデータもすべて端末の中"]
    UI["画面<br/>React Native ＋ Expo Router<br/>ホーム・グループ・十八番・設定"]
    Rec["推薦エンジン<br/>src/recommend"]
    Imp["取り込み・自動追加<br/>src/import ・ src/adapters"]
    DB[("端末内 SQLite<br/>expo-sqlite（Web は WASM 版）<br/>好み・歌った記録・再生履歴・<br/>自動追加したアーティスト")]
    Cat[("同梱カタログ<br/>catalog.json<br/>175組・2589曲")]
    File["再生履歴の書き出しファイル<br/>Spotify JSON / Apple Music CSV /<br/>YouTube Music Takeout<br/>（端末の中で読むだけ）"]
    UI --> Rec
    UI --> Imp
    Rec <--> DB
    Rec --> Cat
    Imp --> DB
    File --> Imp
  end

  subgraph Ext["外部サービス（すべて無料）"]
    SP["Spotify Web API<br/>PKCE ログイン・よく聴く曲と最近の再生<br/>（許可した5人まで）"]
    LB["ListenBrainz<br/>公開の統計・似たアーティスト"]
    MB["MusicBrainz<br/>カタログにいない人の検索<br/>ジャンル・シングル（1秒に1回）"]
    GG["Google 検索<br/>歌詞は検索リンクだけ"]
    EAS["EAS Hosting（Expo）<br/>アプリのファイルを配るだけ"]
  end

  subgraph Dev["開発者の PC（Windows 11）"]
    Tools["カタログ整備（Python）<br/>fetch_musicbrainz.py → build_catalog.py"]
    App["アプリ開発（Expo）<br/>VS Code・Expo Go・ブラウザ"]
    GH["GitHub<br/>feature → develop → main"]
  end

  Imp --> SP
  Imp --> LB
  Imp --> MB
  UI -. リンクを開く .-> GG
  EAS -. 配信 .-> UI
  Tools -- 曲・発売年・再生数を集める --> MB
  Tools --> LB
  Tools -- アプリに同梱 --> Cat
  App --> GH
  GH -- "expo export → eas deploy --prod" --> EAS
```

- 実線：データの流れ。点線：リンクを開くだけ・配るだけ。
- ListenBrainz の再生数はカタログを作るときだけ使い、アプリからは読まない。
- グループモードはサーバーを使わず、メンバーの好みをリンクで送り合う。

## 2. データの置き場所

| データ | 置き場所 | 外に出るか |
|---|---|---|
| 曲とアーティストのカタログ | アプリに同梱（catalog.json）＋ 端末の SQLite（自動追加分） | 出ない |
| 好み・「歌える／知ってる」 | 端末の SQLite | 出ない |
| 歌った記録・十八番 | 端末の SQLite | 出ない |
| 再生履歴（API から） | 端末の SQLite（聴いていた証拠として集計して保存） | 出ない（取りに行くだけ） |
| 再生履歴の書き出しファイル | 端末の中で読むだけ。ファイル自体は保存しない | 出ない |
| Spotify のログイン情報 | 端末の SQLite（refresh token）。バックアップには入れない | Spotify にだけ送る |
| MusicBrainz への検索 | — | アーティスト名・ID だけを送る |
| グループのメンバー | リンクの中身を端末の SQLite に保存 | 利用者が自分でリンクを送る |

Web 版はブラウザの中に保存するので、設定の「データの保存と復元」でファイルに書き出して残せる。

## 3. おすすめが出るまで

1. **起動**：同梱カタログと、端末に保存した自動追加分のアーティスト・曲を1つのカタログにまとめる。
2. **履歴の取り込み**：Spotify・ListenBrainz から再生履歴を取り、カタログの曲と突き合わせる。よく聴く度合いは `log1p(再生回数)` に、最後に聴いてからの日数で半減期180日の減衰を掛ける。
3. **自動追加**（取り込みの後ろで動く）：カタログにいないアーティストを MusicBrainz で調べ、聴いた曲とシングルを足す。好きな人に似たアーティストも ListenBrainz から取る（30日ごと）。
4. **候補を集める**：好きなアーティスト・答えた曲・好きなジャンル・再生履歴・似たアーティストの曲。
5. **スコア**：28×知っている度 ＋ 24×好みの一致 ＋ 20×場面 ＋ 7×認知度 ＋ 5×歌った後の評価 − 最近歌った曲などの減点（重みは `src/recommend/weights.ts`）。
6. **5曲を選ぶ**：迷ったらこれ（1曲）・外さない（2曲）・新しく挑戦（2曲）。カードを左にスワイプで次へ、右で「歌った」。5曲を見終えると、出した曲を除いて次の5曲。

## 4. 守っている決まり

- 運用費0円：サーバーを持たない。EAS Hosting・各 API の無料の範囲で動かす。
- 歌詞は表示しない（検索リンクだけ）。歌詞サイト・DAM / JOYSOUND・音域サイトのスクレイピングをしない。
- MusicBrainz は1秒に1回まで、連絡先入りの User-Agent を付ける（連絡先は環境変数から読む）。
- 外部 API は `src/adapters/` にまとめ、差し替えられるようにする。

## 5. 開発環境

| 項目 | 内容 |
|---|---|
| OS・シェル | Windows 11 Pro、PowerShell（Git Bash も使う） |
| エディタ | Visual Studio Code |
| 実機確認 | iPhone の Expo Go、iPhone の Safari（ホーム画面に追加）、PC のブラウザ。iOS シミュレーターは使わない |
| Node.js | 26.13.1 |
| Python | 3.11.9（標準ライブラリだけ。追加のパッケージなし） |
| ソース管理 | Git ＋ GitHub（https://github.com/Salvador0321/karaoke_app） |
| 公開 | EAS Hosting（Expo、無料枠）。eas-cli は npx で都度実行 |

### アプリの主なライブラリ

| ライブラリ | バージョン | 使いみち |
|---|---|---|
| Expo SDK | 58（expo 58.1） | アプリの土台。Web と iPhone に同じコードで出す |
| React / React Native | 19.3.0 / 0.88.2 | 画面。Web は react-native-web 0.21 |
| TypeScript | 6.0（strict） | 型のある JavaScript |
| expo-router | 58.1 | 画面の切り替え（`src/app` のファイル＝画面） |
| expo-sqlite | 58.0 | 端末内のデータベース |
| expo-auth-session | 58.0 | Spotify のログイン（PKCE） |
| react-native-reanimated / gesture-handler | 4.7 / 3.3 | カードのスワイプとアニメーション |
| expo-haptics・expo-linear-gradient | 58.0 | スワイプの振動（iPhone）・背景のグラデーション |
| expo-document-picker・expo-file-system | 58.0 | 再生履歴ファイルを選んで読む |

### テストとチェック

| コマンド | 内容 |
|---|---|
| `npx jest` | アプリのテスト（jest 30 ＋ jest-expo）。DB は Node 標準の node:sqlite で試す |
| `npx tsc --noEmit` | 型チェック |
| `npx expo lint` | ESLint 9（eslint-config-expo） |
| `python -m unittest` | カタログ整備スクリプトのテスト（`tools/test_*.py`） |

### 環境変数（`.env`。値はリポジトリに入れない）

| 名前 | 使うところ |
|---|---|
| `EXPO_PUBLIC_SPOTIFY_CLIENT_ID` | アプリ：Spotify のアプリ ID |
| `EXPO_PUBLIC_MB_CONTACT` | アプリ：MusicBrainz の User-Agent に入れる連絡先 |
| `MB_CONTACT`・`LB_TOKEN` | tools：MusicBrainz の連絡先・ListenBrainz のトークン（カタログを作るときだけ） |

### 作業の流れ

1. `develop` から `feature/名前` を作って作業する。
2. テスト・型チェック・lint が通り、見た目は iPhone か Web で確かめてから `develop` にマージ（`--no-ff`）して push。
3. 本番に出すときは `main` にマージ → `npx expo export --platform web` → `npx eas-cli deploy --prod` → 本番が新しい版に切り替わったかを確かめる（手順は [DEPLOY.md](DEPLOY.md)）。
4. やること・進み具合は [TODO.md](TODO.md)、機能とファイルの対応は [CODEMAP.md](CODEMAP.md)。
