import type { CatalogIndex } from '@/recommend/score';
import type { Track } from '@/types/catalog';

import { keyOf, type Member } from './member';

/** グループのおすすめの重み。調整するときはここを触る */
export const GROUP_WEIGHTS = {
  coverage: 60, // 何割のメンバーが知っているか
  fans: 15, // 何割のメンバーが好きなアーティストか
  recognition: 10, // みんな知ってる度
  singer: 10, // 歌える人が1人でもいる
} as const;

/** 一度に出す曲数 */
export const GROUP_PICKS = 5;

export interface GroupPick {
  track: Track;
  score: number;
  knownBy: string[]; // 知っている（歌える人を含む）メンバーの名前
  singers: string[]; // 歌えるメンバーの名前
  reasons: string[];
}

/**
 * 全員が知っている曲を中心に、グループ向けの曲を選ぶ。同じアーティストはなるべく続けない。
 * exclude の曲は出さない（「ほかの曲を出す」用）。残りが1曲もなければ exclude を無視して最初から
 */
export function recommendForGroup(index: CatalogIndex, members: readonly Member[], exclude: ReadonlySet<string> = new Set()): GroupPick[] {
  const n = members.length;
  if (n === 0) return [];
  const scored: GroupPick[] = [];
  for (const track of index.catalog.tracks) {
    const key = keyOf(track.id);
    if (!key) continue; // 端末内の自動追加の曲は、ほかの人と比べられない
    const singers = members.filter((m) => m.sing.has(key)).map((m) => m.name);
    const knownBy = members.filter((m) => m.sing.has(key) || m.know.has(key)).map((m) => m.name);
    const artistKeys = track.artist_ids.map(keyOf);
    const fans = members.filter((m) => artistKeys.some((k) => k !== null && m.artists.has(k))).length;
    if (knownBy.length === 0 && fans === 0) continue;

    const recognition = index.featuresByTrack.get(track.id)?.recognition ?? track.popularity;
    const score =
      GROUP_WEIGHTS.coverage * (knownBy.length / n) +
      GROUP_WEIGHTS.fans * (fans / n) +
      GROUP_WEIGHTS.recognition * recognition +
      (singers.length > 0 ? GROUP_WEIGHTS.singer : 0);

    const reasons = [knownBy.length > 0 ? `${n}人中${knownBy.length}人が知っている` : `${n}人中${fans}人が好きなアーティスト`];
    if (singers.length > 0) reasons.push(`${singers.slice(0, 2).join('・')}${singers.length > 2 ? 'など' : ''}が歌える`);
    scored.push({ track, score, knownBy, singers, reasons });
  }
  scored.sort((a, b) => b.score - a.score);

  const fresh = scored.filter((s) => !exclude.has(s.track.id));
  const pool = fresh.length > 0 ? fresh : scored;
  // まず別アーティストの曲から選び、足りなければ同じアーティストでも埋める
  const picks: GroupPick[] = [];
  const usedArtists = new Set<string>();
  for (const s of pool) {
    if (picks.length >= GROUP_PICKS) break;
    if (s.track.artist_ids.some((a) => usedArtists.has(a))) continue;
    picks.push(s);
    s.track.artist_ids.forEach((a) => usedArtists.add(a));
  }
  // それでも足りなければ（まだ出していない曲が少ないとき）、出したことのある曲でも埋める
  for (const s of [...pool, ...scored]) {
    if (picks.length >= GROUP_PICKS) break;
    if (!picks.includes(s)) picks.push(s);
  }
  return picks;
}
