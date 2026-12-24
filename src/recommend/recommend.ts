import type { Recommendation, Role, ScoredTrack, UserSignals } from '@/types/recommend';

import { type CatalogIndex, type ScoreOptions, scoreTrack } from './score';
import { type ThemeId, themeFit } from './themes';
import { KNOWN_THRESHOLD, SAME_ARTIST_PENALTY, SLOTS } from './weights';

/**
 * 候補を集める：好きなアーティストの曲 / 歌える・知ってる曲 / 好きなタグの曲。
 * テーマを選んでいれば、テーマに合う曲も入れる（好みの外のクリスマスの曲も出せるように）。
 * 3曲に満たなければカタログ全体を候補にする。
 */
export function collectCandidates(index: CatalogIndex, user: UserSignals, theme: ThemeId | null = null) {
  const candidates = index.catalog.tracks.filter(
    (t) =>
      t.artist_ids.some((id) => (user.artistWeights.get(id) ?? 0) > 0) ||
      (user.familiarity.get(t.id) ?? 0) > 0 ||
      [...(index.tagsByTrack.get(t.id)?.keys() ?? [])].some((id) => (user.tagWeights.get(id) ?? 0) > 0) ||
      (theme !== null && themeFit(theme, index, t) > 0),
  );
  return candidates.length >= 3 ? candidates : index.catalog.tracks;
}

const sharesArtist = (a: ScoredTrack, b: ScoredTrack) => a.track.artist_ids.some((id) => b.track.artist_ids.includes(id));

/**
 * SLOTS の順に枠を埋める（本命1・安全枠2・発見枠2）。各枠は条件に合う曲がなければ条件を緩めて選ぶ（候補が少なければ返す数も減る）。
 * - 本命：知っている曲の中で最高点
 * - 安全枠：すでに選んだ曲と別アーティストの、知っている曲
 * - 発見枠：知らない曲（できれば別アーティスト）
 * 2枠目以降は、すでに選んだ曲と同じアーティストなら減点してから比べる。
 * exclude の曲は選ばない（「ほかの曲を出す」用）。除くと全枠を埋められないときは、除かずに選ぶ。
 */
export function recommend(
  index: CatalogIndex,
  user: UserSignals,
  opts: ScoreOptions & { exclude?: ReadonlySet<string> }, // & は2つの型のキーを合わせた型
): Recommendation[] {
  const all = collectCandidates(index, user, opts.theme ?? null).map((t) => scoreTrack(index, t, user, opts));
  const fresh = all.filter((s) => !opts.exclude?.has(s.track.id));
  const scored = fresh.length >= SLOTS.length ? fresh : all;
  const picked: Recommendation[] = [];

  const isKnown = (s: ScoredTrack) => s.breakdown.familiarity >= KNOWN_THRESHOLD;
  const isUnknown = (s: ScoredTrack) => s.breakdown.familiarity === 0;
  const newArtist = (s: ScoredTrack) => !picked.some((p) => sharesArtist(p, s));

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

  const conditions: Record<Role, ((s: ScoredTrack) => boolean)[]> = {
    main: [isKnown],
    safe: [(s) => isKnown(s) && newArtist(s), isKnown, newArtist], // 知らない曲は発見枠に残す
    discovery: [(s) => isUnknown(s) && newArtist(s), isUnknown, (s) => !isKnown(s)],
  };
  for (const role of SLOTS) pick(role, ...conditions[role]);
  return picked;
}
