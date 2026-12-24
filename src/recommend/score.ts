import type { Catalog, Tag, TagKind, Track, TrackFeatures } from '@/types/catalog';
import type { ScoreBreakdown, ScoredTrack, UserSignals } from '@/types/recommend';

import { buildReasons } from './reasons';
import { type SceneId, sceneFit } from './scenes';
import { type ThemeId, themeFit } from './themes';
import { FEEDBACK_NEUTRAL, REPEAT_PENALTY, TASTE_MIX, WEIGHTS } from './weights';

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
// ユーザーの好みのタグの種類は全曲で同じなので、好みの Map ごとに1回だけ数える
const kindsCache = new WeakMap<ReadonlyMap<string, number>, Set<TagKind>>();

function tagSimilarity(index: CatalogIndex, track: Track, userTags: ReadonlyMap<string, number>): number {
  let kinds = kindsCache.get(userTags);
  if (!kinds) {
    kinds = new Set<TagKind>();
    for (const id of userTags.keys()) {
      const kind = index.tagsById.get(id)?.kind;
      if (kind) kinds.add(kind);
    }
    kindsCache.set(userTags, kinds);
  }
  const userKinds = kinds;
  const trackTags = new Map(
    [...(index.tagsByTrack.get(track.id) ?? new Map<string, number>())].filter(([id]) => {
      const kind = index.tagsById.get(id)?.kind;
      return kind !== undefined && userKinds.has(kind);
    }),
  );
  return cosineSimilarity(userTags, trackTags);
}

export interface ScoreOptions {
  scene: SceneId | null; // 場面を選んでいなければ null
  theme?: ThemeId | null; // テーマ（クリスマスなど）。省略か null ならテーマなし
  now: Date;
}

export function scoreTrack(index: CatalogIndex, track: Track, user: UserSignals, opts: ScoreOptions): ScoredTrack {
  const features = index.featuresByTrack.get(track.id);
  const artistMatch = Math.max(0, ...track.artist_ids.map((id) => user.artistWeights.get(id) ?? 0));

  const lastSung = user.lastSungAt.get(track.id);
  const daysSinceSung = lastSung ? (opts.now.getTime() - lastSung.getTime()) / DAY_MS : Infinity;

  const taste = TASTE_MIX.artist * artistMatch + TASTE_MIX.tags * tagSimilarity(index, track, user.tagWeights);
  const recognition = features?.recognition ?? track.popularity;
  const familiarity = user.familiarity.get(track.id) ?? 0;
  const feedback = user.feedback.get(track.id) ?? FEEDBACK_NEUTRAL; // 歌っていない曲は中立（難しかった曲より上）
  const breakdown: ScoreBreakdown = {
    familiarity,
    taste,
    scene: opts.scene ? sceneFit(opts.scene, index, track, { recognition, taste, familiarity, feedback }, opts.now) : 0,
    theme: opts.theme ? themeFit(opts.theme, index, track) : 0,
    recognition,
    feedback,
    repeatPenalty: REPEAT_PENALTY.max * Math.max(0, 1 - daysSinceSung / REPEAT_PENALTY.windowDays),
  };

  const score =
    WEIGHTS.familiarity * breakdown.familiarity +
    WEIGHTS.taste * breakdown.taste +
    WEIGHTS.scene * breakdown.scene +
    WEIGHTS.theme * breakdown.theme +
    WEIGHTS.recognition * breakdown.recognition +
    WEIGHTS.feedback * breakdown.feedback -
    breakdown.repeatPenalty;

  return {
    track,
    score,
    breakdown,
    reasons: buildReasons(index, track, breakdown, user, opts.scene, opts.theme ?? null),
  };
}
