import type { Catalog, Tag, TagKind, Track, TrackFeatures } from '@/types/catalog';
import type { ScoreBreakdown, ScoredTrack, UserSignals } from '@/types/recommend';

import { type ComfortRange, type KeySuggestion, suggestKey } from '@/vocal/keySuggestion';

import { buildReasons } from './reasons';
import { LOW_CONFIDENCE, REPEAT_PENALTY, SINGABILITY_COST_SCALE, TASTE_MIX, WEIGHTS } from './weights';

const DAY_MS = 24 * 60 * 60 * 1000;

/** スコア計算で何度も引く情報を、カタログから一度だけ作っておく */
export interface CatalogIndex {
  catalog: Catalog;
  featuresByTrack: Map<string, TrackFeatures>;
  tagsByTrack: Map<string, Map<string, number>>; // track_id → (tag_id → weight)
  tagsById: Map<string, Tag>;
  artistNameById: Map<string, string>;
}

export function indexCatalog(catalog: Catalog): CatalogIndex {
  const tagsByTrack = new Map<string, Map<string, number>>();
  for (const tt of catalog.track_tags) {
    if (!tagsByTrack.has(tt.track_id)) tagsByTrack.set(tt.track_id, new Map());
    tagsByTrack.get(tt.track_id)!.set(tt.tag_id, tt.weight);
  }
  return {
    catalog,
    featuresByTrack: new Map(catalog.track_features.map((f) => [f.track_id, f])),
    tagsByTrack,
    tagsById: new Map(catalog.tags.map((t) => [t.id, t])),
    artistNameById: new Map(catalog.artists.map((a) => [a.id, a.name])),
  };
}

/** 2つのベクトル（キー → 値）のコサイン類似度。どちらかが空なら 0 */
export function cosineSimilarity(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
  let dot = 0;
  for (const [k, v] of a) dot += v * (b.get(k) ?? 0);
  const norm = (m: ReadonlyMap<string, number>) => Math.sqrt([...m.values()].reduce((s, v) => s + v * v, 0));
  const denom = norm(a) * norm(b);
  return denom === 0 ? 0 : dot / denom;
}

/** ユーザーが好みを答えた種類（genre など）のタグだけで曲のタグを比べる。答えていない種類で類似度が薄まらないように */
function tagSimilarity(index: CatalogIndex, track: Track, userTags: ReadonlyMap<string, number>): number {
  const kinds = new Set<TagKind>();
  for (const id of userTags.keys()) {
    const kind = index.tagsById.get(id)?.kind;
    if (kind) kinds.add(kind);
  }
  const trackTags = new Map(
    [...(index.tagsByTrack.get(track.id) ?? new Map<string, number>())].filter(([id]) => {
      const kind = index.tagsById.get(id)?.kind;
      return kind !== undefined && kinds.has(kind);
    }),
  );
  return cosineSimilarity(userTags, trackTags);
}

export function isRangeEstimated(f: TrackFeatures | undefined): boolean {
  return !f || f.low_midi === null || f.confidence < LOW_CONFIDENCE;
}

/** 本人の音域と曲の音域の両方があれば、最適なキーを返す */
function keyFor(f: TrackFeatures | undefined, vocal: ComfortRange | null): KeySuggestion | null {
  if (!vocal || !f || f.low_midi === null || f.high_midi === null || f.tessitura_low_midi === null || f.tessitura_high_midi === null) {
    return null;
  }
  return suggestKey(
    { low: f.low_midi, high: f.high_midi, tessituraLow: f.tessitura_low_midi, tessituraHigh: f.tessitura_high_midi },
    vocal,
  );
}

export interface ScoreOptions {
  sceneTagId: string | null; // 例 'scene:友達'。場面を選んでいなければ null
  now: Date;
}

export function scoreTrack(index: CatalogIndex, track: Track, user: UserSignals, opts: ScoreOptions): ScoredTrack {
  const features = index.featuresByTrack.get(track.id);
  const key = keyFor(features, user.vocal);
  const artistMatch = Math.max(0, ...track.artist_ids.map((id) => user.artistWeights.get(id) ?? 0));

  const lastSung = user.lastSungAt.get(track.id);
  const daysSinceSung = lastSung ? (opts.now.getTime() - lastSung.getTime()) / DAY_MS : Infinity;

  const breakdown: ScoreBreakdown = {
    familiarity: user.familiarity.get(track.id) ?? 0,
    taste: TASTE_MIX.artist * artistMatch + TASTE_MIX.tags * tagSimilarity(index, track, user.tagWeights),
    // 最適キーでの key_cost から計算する。音域が未入力・曲の音域データなしのときは難易度で代用する
    singability: key
      ? Math.max(0, 1 - key.cost / SINGABILITY_COST_SCALE)
      : features
        ? 1 - features.difficulty
        : 0.5,
    scene: opts.sceneTagId ? (index.tagsByTrack.get(track.id)?.get(opts.sceneTagId) ?? 0) : 0,
    recognition: features?.recognition ?? track.popularity,
    feedback: user.feedback.get(track.id) ?? 0,
    repeatPenalty: REPEAT_PENALTY.max * Math.max(0, 1 - daysSinceSung / REPEAT_PENALTY.windowDays),
  };

  const score =
    WEIGHTS.familiarity * breakdown.familiarity +
    WEIGHTS.taste * breakdown.taste +
    WEIGHTS.singability * breakdown.singability +
    WEIGHTS.scene * breakdown.scene +
    WEIGHTS.recognition * breakdown.recognition +
    WEIGHTS.feedback * breakdown.feedback -
    breakdown.repeatPenalty;

  return {
    track,
    score,
    breakdown,
    reasons: buildReasons(index, track, breakdown, user, opts.sceneTagId, key),
    rangeEstimated: isRangeEstimated(features),
    key,
  };
}
