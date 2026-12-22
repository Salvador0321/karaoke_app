# うたなび（karaoke_app）

好きなアーティスト・ジャンル・再生履歴から、カラオケで **「知っていて、歌えて、場に合う」1曲** を決めるスマホ向けアプリです。

**Web 版を公開しています：https://utanavi.expo.app**（2026-12-21〜。iPhone の Safari で開き、共有ボタン →「ホーム画面に追加」して使う想定。公開の手順は [docs/DEPLOY.md](docs/DEPLOY.md)）

## できること

- 最初の設定：好きなジャンル → アーティスト（MusicBrainz で検索して足せる）を選び、曲カードに「歌える／知ってる／知らない」で答える
- おすすめを5曲出す（カードを1枚ずつめくる。左へスワイプで次の曲、右へで「歌った」。PC のブラウザでは矢印キーでも）
  - **本命**（1曲）：知っている曲のうち、いちばん合う曲
  - **安全枠**（2曲）：本命と別のアーティストを優先した、知っている曲
  - **発見枠**（2曲）：まだ知らないけれど好みに合う曲
- 「よく聴いている」「○○が好きなら」のように、おすすめの理由を表示する
- 場面（友達と・職場/年上と・盛り上げたい・一人で練習）を選ぶと、場に合う曲を上げる
- 歌った記録（手応え・歌ったキー）と十八番の一覧。カードには「いつものキー」と歌った回数を出す
- 聴いている曲の取り込み：Spotify（ログイン）・ListenBrainz（ユーザー名）・再生履歴ファイル（Spotify / Apple Music / YouTube Music）。カタログにいないアーティストは自動で足す
- グループモード：自分の曲リストをリンクで送り合い、メンバー全員が知っている曲を出す
- データの保存と復元（ファイル1つ）

音域の入力・測定と、歌いやすいキーの提案は**ありません**（キーは歌った記録の「いつものキー」を表示するだけです）。

## 方針

- **すべて端末の中で動く**：推薦・履歴の解析はスマホの中で計算し、サーバーは持たない
- **データを外に送らない**：取り込んだ再生履歴は端末の外に送らない（アーティストを調べるときの名前・ID だけを MusicBrainz / ListenBrainz に送る）
- **歌詞は表示しない**：外部の検索リンクだけを出す。歌詞サイトやカラオケ会社のサイトはスクレイピングしない
- **運用費0円**：有料のAPIやサーバーを前提にしない（Web 版は EAS Hosting の無料枠）

## 技術スタック

| 用途 | 使うもの |
|---|---|
| アプリ | React Native（Expo、Expo Router）＋ TypeScript。Web 版は静的出力 |
| 端末内DB | SQLite（expo-sqlite） |
| 曲カタログの整備 | Python（MusicBrainz / ListenBrainz → CSV → JSON に変換してアプリに同梱） |

## おすすめの仕組み

各曲に、次の要素を組み合わせたスコアを付けます（それぞれ0〜1。値は `src/recommend/weights.ts`）。

| 要素 | 重み | 内容 |
|---|---|---|
| 知っている度 | 28 | 曲カードの回答・再生履歴・歌った記録 |
| 好み | 24 | アーティスト（似たアーティストを含む）・ジャンルの一致 |
| 場面 | 20 | 選んだ場面に合うか（場面を選んだときだけ効く） |
| 知名度 | 7 | みんなが知っている曲か |
| フィードバック | 5 | 前に歌ったときの手応え（まだ歌っていない曲は中立の値） |

最近歌った曲や、同じアーティストが続く場合は減点します。

## ディレクトリ構成

機能ごとのファイルは [docs/CODEMAP.md](docs/CODEMAP.md) にまとめています。

```
src/
  app/            画面（Expo Router）
  components/     画面の部品
  recommend/      スコア計算・枠の選び方・理由文・場面
  import/         再生履歴の取り込み・自動追加・似たアーティスト
  group/          グループモード（リンクの中身・全員向けの曲選び）
  db/             SQLite のスキーマとクエリ
  catalog/        同梱カタログの読み込み・検索
  adapters/       外部API（Spotify・ListenBrainz・MusicBrainz・歌詞検索リンク）
  vocal/          キーの表示（「原キー」「キー−2」）
  types/          型
  theme.ts        色・文字サイズ・余白
assets/catalog/   catalog.json・genre-map.json（tools/ で作る）
public/           Web 版の manifest・アイコン
tools/            Python のカタログ整備スクリプト
tests/            Jest のテスト（src/ と同じ名前で置く）
docs/             ARCHITECTURE.md（構成図と開発環境）・CODEMAP.md・DEPLOY.md・TODO.md
```

## 動かし方

```sh
npm install
npx expo start --web     # Web で開く（iPhone の Expo Go なら npx expo start）
npm test                 # テスト
npm run typecheck        # 型チェック
npm run lint
python -m unittest discover -s tools   # カタログ整備スクリプトのテスト
```

- `assets/catalog/catalog.json` がないと動かない（テスト・型チェックも）。`python tools/fetch_musicbrainz.py` → `python tools/build_catalog.py` で作る（手順は `tools/fetch_musicbrainz.py` の先頭）
- Spotify につなぐときは、プロジェクト直下の `.env` に `EXPO_PUBLIC_SPOTIFY_CLIENT_ID=…` を書く

## データの出どころとライセンス

- **コード**：[MIT License](LICENSE)
- **曲カタログ**（`assets/catalog/catalog.json`、`tools/artists.csv`、`tools/catalog.csv`）は次のデータから作っています。コードの MIT License とは別に、それぞれのライセンスに従います。
  - [MusicBrainz](https://musicbrainz.org/)：アーティスト・曲・発売年（基本のデータは CC0）、ジャンル（タグなどの補足データは [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)）
  - [ListenBrainz](https://listenbrainz.org/)：曲の再生数（人気度・認知度の元。CC0）と、似たアーティスト
- アプリの中でも MusicBrainz / ListenBrainz に問い合わせます（カタログにいないアーティストの追加、似たアーティストの取得）。
- 歌詞はアプリに含めず、検索結果へのリンクだけを出します。
