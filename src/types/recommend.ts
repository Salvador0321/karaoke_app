import type { ComfortRange, KeySuggestion } from '@/vocal/keySuggestion';

import type { Track } from './catalog';

/** 本命 / 予備1（安全枠） / 予備2（発見枠） */
export type Role = 'main' | 'safe' | 'discovery';

/** 推薦に使うユーザー側のデータ（DB から読み込む）。ReadonlyMap は読み取り専用の Map */
export interface UserSignals {
  artistWeights: ReadonlyMap<string, number>; // artist_id → 0〜1
  tagWeights: ReadonlyMap<string, number>; // tag_id → 0〜1
  familiarity: ReadonlyMap<string, number>; // track_id → 0〜1
  feedback: ReadonlyMap<string, number>; // track_id → 0〜1
  lastSungAt: ReadonlyMap<string, Date>; // track_id → 最後に歌った日時
  vocal: ComfortRange | null; // 快適音域。未入力なら null
  similarVia?: ReadonlyMap<string, string>; // 似たアーティストの artist_id → 元の好きなアーティスト名（? は「無くてもよい」）
}

/** スコアの内訳。各要素は 0〜1、repeatPenalty は減点の点数 */
export interface ScoreBreakdown {
  familiarity: number;
  taste: number;
  singability: number;
  scene: number;
  recognition: number;
  feedback: number;
  repeatPenalty: number;
}

export interface ScoredTrack {
  track: Track;
  score: number;
  breakdown: ScoreBreakdown;
  reasons: string[];
  rangeEstimated: boolean; // 音域データがない、または confidence が低い
  key: KeySuggestion | null; // おすすめのキー。音域が未入力か、曲の音域データがなければ null
}

export interface Recommendation extends ScoredTrack {
  // extends は ScoredTrack のキーをすべて引き継いで、さらにキーを足す
  role: Role;
}
