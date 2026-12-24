// 推薦の重みと閾値。調整するときはここだけを触る。

/** score = Σ 重み × 要素(0〜1) − repeat_penalty */
export const WEIGHTS = {
  familiarity: 28,
  taste: 24,
  scene: 20, // 場面を選んだときだけ効く
  // テーマを選んだときだけ効く。好みや「知っている」より強くして、テーマに合う曲が上に来るようにする
  theme: 30,
  recognition: 7,
  feedback: 5,
} as const;

/** テーマの判定：曲名やタグ名に強いキーワードがあれば strong、弱いキーワードだけなら weak（weak でも理由文の最低寄与は超える） */
export const THEME_KEYWORD = { strong: 1, weak: 0.6 } as const;

/** 場面モード：古さは発売から oldFrom 年で 0、oldFull 年で 1。一人で（練習）の境目。盛り上げたいときのジャンル */
export const SCENE = {
  oldFrom: 3,
  oldFull: 15,
  soloSungWell: 0.6, // 歌った記録の評価（feedback）がこれ以上なら「もう歌える」（まあまあ = 0.6）
  soloKnown: 0.5, // これ以上なら「知っている」
  soloUnknown: 0.6, // 知らない曲の練習向き度（知っている曲より下）
  hypeGenres: ['ロック', 'パンク', 'メタル', 'ダンス', 'アニソン', 'アイドル', 'ヒップホップ'] as readonly string[],
} as const;

/** taste の内訳：アーティストの一致とタグのコサイン類似度をこの割合で混ぜる */
export const TASTE_MIX = { artist: 0.5, tags: 0.5 } as const;

/** 最近歌った曲の減点：歌った直後が最大で、WINDOW_DAYS 日かけて 0 に戻る */
// max は「昨日歌った歌える曲」が、ほかの知っている曲より下がる程度の大きさにしてある
export const REPEAT_PENALTY = { max: 30, windowDays: 14 } as const;

/** すでに選んだ曲と同じアーティストの曲を次の枠で選ぶときの減点 */
export const SAME_ARTIST_PENALTY = 10;

/** 一度に出す枠と順番（本命1・安全枠2・発見枠2） */
export const SLOTS = ['main', 'safe', 'safe', 'discovery', 'discovery'] as const;

/** familiarity がこれ以上なら「知っている曲」（知ってる = 0.75） */
export const KNOWN_THRESHOLD = 0.75;

/** 歌った後の手応えを feedback_score（0〜1）に換算する値 */
export const RESULT_SCORE = { great: 1, ok: 0.6, hard: 0.2 } as const;

/**
 * まだ歌っていない曲の feedback（評価がないので中立の値）。
 * 0 にすると「難しかった（hard = 0.2）」曲のほうが未歌唱の曲より上になってしまうので、hard より上・ok より下にしておく
 */
export const FEEDBACK_NEUTRAL = 0.5;

/** feedback_score を更新するとき、今回の結果をどれだけ重く見るか（残りは前回までの値） */
export const FEEDBACK_SMOOTHING = 0.5;

/** 理由文に出す最低の寄与点（重み × 要素） */
export const REASON_MIN_CONTRIBUTION = 3;

/**
 * 再生履歴（Spotify / ListenBrainz など）を 0〜1 の「よく聴いている度」にする値。
 * - 再生回数は log1p で縮め、1回でも聴いていれば playMin 以上、最多の曲で 1
 * - 最後に聴いてから halfLifeDays 日で半分になる
 * - 最後に聴いた日が分からない全期間の集計は allTimeFactor 倍（昔よく聴いた曲かもしれないので少し下げる）
 * - ランキングは1位を1、最下位を rankBottom にする（Spotify のトップ50は全部「知っている」扱いにしたいので 0.75）
 * - 曲を聴いているアーティストへの好みは、曲の値 × artistFromTrack
 * - スキップ（30秒未満）ばかりの曲は最大 skipPenalty の割合だけ下げる（データファイルの取り込みで使う）
 */
export const HISTORY = {
  playMin: 0.6,
  halfLifeDays: 180,
  allTimeFactor: 0.9,
  rankBottom: 0.75,
  artistRankBottom: 0.5,
  artistFromTrack: 0.8,
  skipPenalty: 0.5,
} as const;

/**
 * 再生履歴から自動で足した曲の、分からない値の仮の値。
 * 世間での人気は分からないので低めにし、「知っている度」は再生履歴の familiarity のほうで効かせる。
 * shortcut: 人気度が一律。ListenBrainz の人気度などを取れるようにしたら置き換える
 */
// singlePopularity：聴いていないがシングルとして出ている曲（代表曲の代わり）。人気の数字がないので、聴いた曲より少し上の固定値
export const LOCAL_TRACK = { popularity: 0.3, singlePopularity: 0.5 } as const;

/**
 * 似たアーティスト（ListenBrainz）。好きな人の上位 references 組それぞれに、似た人を similarPerArtist 組まで使う。
 * 似た人の重み = 元の人の重み × factor × (似ている度合い ÷ その一覧の最大)。好きな人本人よりは必ず低くなる
 */
export const SIMILAR = { references: 5, similarPerArtist: 15, factor: 0.6, refreshDays: 30, addPerRun: 5 } as const;
