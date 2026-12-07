import type { Catalog, TrackFeatures } from '@/types/catalog';
import type { UserSignals } from '@/types/recommend';

const features = (track_id: string, overrides: Partial<TrackFeatures> = {}): TrackFeatures => ({
  track_id,
  low_midi: 48,
  high_midi: 69,
  tessitura_low_midi: 52,
  tessitura_high_midi: 65,
  difficulty: 0.5,
  energy: 0.5,
  recognition: 0.5,
  source: 'manual',
  confidence: 0.9,
  ...overrides, // Partial<T> は「T のキーをすべて省略可能にした型」。指定したキーだけ上書きする
});

const track = (id: string, artist: string) => ({
  id,
  title: id,
  normalized_title: id,
  release_year: 2020,
  artist_ids: [artist],
  popularity: 0.5,
});

/**
 * テスト用の小さなカタログ。
 * a1 = 好きなアーティスト。k = 知っている曲、u = 知らない曲。
 */
export const CATALOG: Catalog = {
  artists: [
    { id: 'a1', name: 'アーティスト1', normalized_name: 'アーティスト1', country: 'JP', debut_year: 2010 },
    { id: 'a2', name: 'アーティスト2', normalized_name: 'アーティスト2', country: 'JP', debut_year: 2010 },
    { id: 'a3', name: 'アーティスト3', normalized_name: 'アーティスト3', country: 'JP', debut_year: 2010 },
  ],
  tracks: [track('k1', 'a1'), track('k2', 'a1'), track('k3', 'a2'), track('u1', 'a3'), track('u2', 'a2')],
  tags: [
    { id: 'genre:rock', name: 'ロック', kind: 'genre' },
    { id: 'genre:pop', name: 'ポップ', kind: 'genre' },
    { id: 'scene:friends', name: '友達', kind: 'scene' },
  ],
  track_tags: [
    { track_id: 'k1', tag_id: 'genre:rock', weight: 1 },
    { track_id: 'k3', tag_id: 'genre:pop', weight: 1 },
    { track_id: 'k3', tag_id: 'scene:friends', weight: 1 },
    { track_id: 'u1', tag_id: 'genre:rock', weight: 1 },
    { track_id: 'u2', tag_id: 'genre:pop', weight: 1 },
  ],
  track_features: [
    features('k1'),
    features('k2'),
    features('k3'),
    features('u1', { difficulty: 0.2 }),
    features('u2', { low_midi: null, high_midi: null, tessitura_low_midi: null, tessitura_high_midi: null, confidence: 0 }),
  ],
  external_ids: [],
};

/** a1 とロックが好きで、k1 は歌える、k2・k3 は知っている */
export function user(overrides: Partial<UserSignals> = {}): UserSignals {
  return {
    artistWeights: new Map([['a1', 1]]),
    tagWeights: new Map([['genre:rock', 1]]),
    familiarity: new Map([
      ['k1', 1],
      ['k2', 0.75],
      ['k3', 0.75],
    ]),
    feedback: new Map(),
    lastSungAt: new Map(),
    vocal: null,
    ...overrides,
  };
}

export const NOW = new Date('2026-12-07T12:00:00Z');
