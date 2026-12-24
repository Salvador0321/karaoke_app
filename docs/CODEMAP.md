# 機能 → ファイル 対応表

作業の前に、ここで触るファイルの見当をつける。ファイルを足した・動かしたら、この表も直す。
（`src/` 以下。テストは同じ名前で `tests/` にある。例：src/import/similar.ts → tests/import/similar.test.ts）

## 画面（src/app/）
| 機能 | ファイル |
|---|---|
| ホーム（場面の選択・おすすめ5曲・ほかの曲を出す・開いたときの履歴の取り込み） | app/(tabs)/index.tsx |
| 初回起動の最初の画面（Spotify とつなぐと最初の設定を飛ばす・つながないなら最初の設定へ） | app/onboarding/spotify.tsx |
| 最初の設定：ジャンル → アーティスト（検索・MusicBrainz で追加）→ 曲カード | app/onboarding/genres.tsx, artists.tsx, cards.tsx |
| 歌った記録をつける（/sung?trackId=…） | app/sung.tsx |
| 十八番リスト（上に「歌いたい曲」のブックマーク一覧・外す・歌った！） | app/(tabs)/repertoire.tsx |
| グループ（リンクを送り合う・メンバー全員向けのおすすめ） | app/(tabs)/group.tsx |
| 設定（聴いている曲・保存と復元・最初の設定への入口。画面へのリンクはここに足す） | app/(tabs)/settings.tsx |
| 下部タブ（名前・アイコン・高さ） | app/(tabs)/_layout.tsx |
| おすすめの履歴（前に出た曲から「歌った！」・歌いたい曲に保存） | app/recommendations.tsx |
| 聴いている曲（Spotify・ListenBrainz・ファイルの取り込み、書き出しページへのリンク） | app/history.tsx |
| Spotify ログインから戻る先（next で履歴画面か初回起動の続きかを分ける） | app/spotify-auth.tsx |
| データの保存と復元 | app/backup.tsx |
| 全体の枠・DB の初期化・開けないときの待ち直しと説明 / Web の HTML（manifest など） | app/_layout.tsx（待ち方・ロックの判定は db/openRetry.ts） / app/+html.tsx |

## 部品（src/components/）
| 機能 | ファイル |
|---|---|
| おすすめの1曲カード（枠の名前・理由・歌詞検索リンク） | RecommendationCard.tsx |
| 選択式の画面の共通部分 / チップ / ボタン / 歌ったキーの上下ボタン | SelectionScreen.tsx / ChoiceChip.tsx / PrimaryButton.tsx / NoteStepper.tsx |
| 「保存しました」などの知らせ（読み上げにも伝える） | StatusText.tsx |
| 画面の枠（スクロール・余白） / 白い箱 / 一覧の1行 / 入力欄 / 何もないときの文 | Screen.tsx / Card.tsx / ListRow.tsx / TextField.tsx / EmptyState.tsx |
| 消す前に確かめる行（グループの「外す」・十八番の「取り消す」） | ConfirmRow.tsx |
| アイコン（足すときは ICONS に） / 押すと開く説明 | Icon.tsx / Details.tsx |
| 歌いたい曲のブックマークのアイコンボタン / 付け外しと状態の読み込み（カード・履歴・グループで共通） | BookmarkButton.tsx / useBookmarks.ts |
| 色・文字サイズ・余白（画面に直接書かず、ここから使う） | ../theme.ts |

## 推薦（src/recommend/）
| 機能 | ファイル |
|---|---|
| 重み・定数（WEIGHTS, SLOTS, HISTORY, SIMILAR, LOCAL_TRACK など） | weights.ts |
| スコア計算・カタログの索引 | score.ts |
| 候補集め・5曲の選び方（本命・安全・発見） | recommend.ts |
| 理由文（「よく聴いている」「○○が好きなら」など） | reasons.ts |
| 場面モード（場面の一覧・場面ごとの点数） | scenes.ts |
| 歌った結果 → feedback_score | feedback.ts |

## 再生履歴・自動追加・似たアーティスト（src/import/）
| 機能 | ファイル |
|---|---|
| つないだサービスから取り込む（1時間に1回） | sync.ts |
| 初回起動で Spotify から取り込めたら最初の設定を終える | spotifyOnboarding.ts |
| 履歴とカタログの突き合わせ・再生の点数（log1p・減衰）・曲名の掃除 | history.ts |
| Spotify のエクスポートファイル | spotifyFile.ts |
| Apple Music の CSV・YouTube Music の Takeout | otherFiles.ts（CSV の読み方は csv.ts） |
| ファイル取り込みの入口（どのサービスか判定） | fileImport.ts |
| 自動追加（MusicBrainz で調べる・シングル・似た人の取得・手動追加） | autoAdd.ts |
| 自動追加した人と曲を端末のカタログにする（純粋な関数） | localCatalog.ts |
| 似たアーティストの重みづけ（純粋な関数） | similar.ts |
| 推薦に渡すユーザーデータをまとめて読む（回答＋履歴＋似た人） | userSignals.ts |

## グループモード（src/group/、純粋な関数）
| 機能 | ファイル |
|---|---|
| メンバー情報・リンクの中身の作成と読み取り | member.ts |
| メンバー全員向けの曲選び・重み | recommend.ts |

## DB（src/db/）
| 機能 | ファイル |
|---|---|
| グループのメンバー（app_settings の group_members） | group.ts |
| テーブル定義・マイグレーション（バージョンを上げるならここ） | migrations.ts |
| 最初の設定の回答・familiarity の値 | preferences.ts |
| 回答から推薦の入力を作る | recommendInputs.ts |
| 再生履歴の証拠（listening_evidence） | history.ts |
| 自動追加したアーティスト（local_artists） | localArtists.ts |
| 似たアーティスト（similar_artists） | similar.ts |
| 歌った記録・十八番・記録の取り消し（歌うとブックマークを消し、取り消すと戻す） | sungLog.ts |
| 歌いたい曲のブックマーク（bookmarks） | bookmarks.ts |
| おすすめの履歴（recommendation_history。90日で消す） | recommendationHistory.ts |
| バックアップの書き出し・復元（テーブルを足したら TABLES にも） | backup.ts |
| まとめて書き込む（トランザクションを1つずつ順番に・複数行の INSERT） | tx.ts（書き込みのトランザクションは必ず inTransaction を使う） |
| JSON の列を壊れていても落ちずに読む | json.ts |
| DB の型 | types.ts |
| Web で DB を開けないとき：ほかのページのロックか・開き直すまでの待ち時間 | openRetry.ts |

## カタログ（src/catalog/）
| 機能 | ファイル |
|---|---|
| 同梱カタログの読み込み・bundledCatalog・自動追加分の合流 | index.ts |
| 索引の使い回し | catalogIndex.ts |
| アーティスト検索・ジャンル順の並べ替え | artistSearch.ts |
| 最初の設定の曲カードの選び方 | pickCardTracks.ts |

## キーの表示（src/vocal/）
notes.ts（「原キー」「キー−2」の表示）。歌ったキーの範囲 MAX_SHIFT は db/sungLog.ts

## 外部 API（src/adapters/）
| 機能 | ファイル |
|---|---|
| Spotify（API・ログイン前半 / トークン交換と保存） | spotify.ts / spotifyLogin.ts（Web でページを移るあいだ預ける合言葉・戻り先は spotifyPkce.ts） |
| ListenBrainz（公開統計・似たアーティスト） | listenbrainz.ts |
| MusicBrainz（アーティスト検索・詳細・シングル） | musicbrainz.ts |
| 歌詞検索リンク | lyricsSearch.ts |

## 型（src/types/）
catalog.ts（カタログの形）、recommend.ts（UserSignals・スコアの内訳）

## カタログ整備（tools/、Python）
| 機能 | ファイル |
|---|---|
| 集めるアーティスト（手で編集） | seed_artists.txt |
| アプリのバックアップ → seed_artists.txt に自動追加分を足す | seeds_from_backup.py |
| MusicBrainz / ListenBrainz から集めて CSV に（曲の発売年も） | fetch_musicbrainz.py |
| CSV → assets/catalog/catalog.json | build_catalog.py |
| 手で調べた音域（アプリでは使っていない） | ranges.csv |
| ジャンルの日本語対応表（アプリと共有） | assets/catalog/genre-map.json |

## そのほか
- Web の COOP/COEP・CSP ヘッダー：metro.config.js, app.json（開発中だけの CSP の変更は app.config.js）
- ホーム画面用の manifest・アイコン：public/
- Web 版の公開手順：docs/DEPLOY.md
- テスト用の DB / 固定カタログ：tests/helpers/testDb.ts, tests/fixtures/, tests/recommend/fixtures.ts
