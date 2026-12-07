import type { Recommendation, Role, ScoredTrack, UserSignals } from '@/types/recommend';

import { type CatalogIndex, type ScoreOptions, scoreTrack } from './score';
import { KNOWN_THRESHOLD, SAME_ARTIST_PENALTY } from './weights';

/**
 * 候補を集める：好きなアーティストの曲 / 歌える・知ってる曲 / 好きなタグの曲。
 * 3曲に満たなければカタログ全体を候補にする。
 */
export function collectCandidates(index: CatalogIndex, user: UserSignals) {
  const candidates = index.catalog.tracks.filter(
    (t) =>
      t.artist_ids.some((id) => (user.artistWeights.get(id) ?? 0) > 0) ||
      (user.familiarity.get(t.id) ?? 0) > 0 ||
      [...(index.tagsByTrack.get(t.id)?.keys() ?? [])].some((id) => (user.tagWeights.get(id) ?? 0) > 0),
  );
  return candidates.length >= 3 ? candidates : index.catalog.tracks;
}

const sharesArtist = (a: ScoredTrack, b: ScoredTrack) => a.track.artist_ids.some((id) => b.track.artist_ids.includes(id));

/**
 * 本命・予備1・予備2 を選ぶ。各枠は条件に合う曲がなければ条件を緩めて選ぶ（曲が3曲未満なら返す数も減る）。
 * - 本命：知っている曲の中で最高点
 * - 予備1：本命と別アーティストの、知っている曲
 * - 予備2：知らない曲（発見枠）
 * 2枠目以降は、すでに選んだ曲と同じアーティストなら減点してから比べる。
 */
export function recommend(index: CatalogIndex, user: UserSignals, opts: ScoreOptions): Recommendation[] {
  const scored = collectCandidates(index, user).map((t) => scoreTrack(index, t, user, opts));
  const picked: Recommendation[] = [];

  const isKnown = (s: ScoredTrack) => s.breakdown.familiarity >= KNOWN_THRESHOLD;
  const isUnknown = (s: ScoredTrack) => s.breakdown.familiarity === 0;
  const differentFromMain = (s: ScoredTrack) => picked.length === 0 || !sharesArtist(s, picked[0]);

  // 条件のリストを前から順に試し、最初に候補が見つかった条件で最高点の曲を選ぶ
  function pick(role: Role, ...conditions: ((s: ScoredTrack) => boolean)[]) {
    const remaining = scored.filter((s) => !picked.some((p) => p.track.id === s.track.id));
    const adjusted = (s: ScoredTrack) => s.score - (picked.some((p) => sharesArtist(p, s)) ? SAME_ARTIST_PENALTY : 0);
    for (const condition of [...conditions, () => true]) {
      const best = remaining.filter(condition).sort((a, b) => adjusted(b) - adjusted(a))[0];
      if (best) {
        picked.push({ ...best, role });
        return;
      }
    }
  }

  pick('main', isKnown);
  pick('safe', (s) => isKnown(s) && differentFromMain(s), differentFromMain);
  pick('discovery', isUnknown, (s) => !isKnown(s));
  return picked;
}
