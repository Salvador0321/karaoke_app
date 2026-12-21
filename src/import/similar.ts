// 似たアーティストを推薦に混ぜる（純粋な関数）。データは ListenBrainz から取って DB に置いたもの（src/db/similar.ts）
import type { SimilarArtist } from '@/adapters/listenbrainz';
import { SIMILAR } from '@/recommend/weights';
import type { UserSignals } from '@/types/recommend';

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/; // ListenBrainz に聞けるのは MBID の人だけ

/** 似た人を調べる元にするアーティスト（重みの大きい順に SIMILAR.references 組） */
export function referenceArtists(artistWeights: ReadonlyMap<string, number>): string[] {
  return [...artistWeights]
    .filter(([id, w]) => w > 0 && MBID.test(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, SIMILAR.references)
    .map(([id]) => id);
}

export interface SimilarSignals {
  weights: Map<string, number>; // 似た人の artist_id → 0〜1
  via: Map<string, string>; // 似た人の artist_id → いちばん効いた元のアーティスト名（理由文に使う）
  names: Map<string, string>; // 似た人の artist_id → 名前（カタログにいない人を自動追加するときに使う）
}

/**
 * 好きな人それぞれの「似た人」に重みを付ける。すでに好きな人（重みがある人）は対象外。
 * 元の人を調べていなければ（similar に無ければ）何もしない。
 */
export function similarArtistSignals(
  similar: ReadonlyMap<string, { similar: SimilarArtist[] }>,
  artistWeights: ReadonlyMap<string, number>,
  artistNameById: ReadonlyMap<string, string>,
): SimilarSignals {
  const out: SimilarSignals = { weights: new Map(), via: new Map(), names: new Map() };
  for (const ref of referenceArtists(artistWeights)) {
    const list = similar.get(ref)?.similar ?? [];
    const max = Math.max(0, ...list.map((s) => s.score));
    if (max <= 0) continue;
    const refWeight = artistWeights.get(ref) ?? 0;
    for (const s of list) {
      if ((artistWeights.get(s.mbid) ?? 0) > 0) continue;
      const w = refWeight * SIMILAR.factor * (s.score / max);
      if (w <= (out.weights.get(s.mbid) ?? 0)) continue;
      out.weights.set(s.mbid, w);
      out.via.set(s.mbid, artistNameById.get(ref) ?? '');
      out.names.set(s.mbid, s.name);
    }
  }
  return out;
}

/** 似た人の重みを足した UserSignals（推薦の候補に入り、理由文で「○○が好きなら」と出せるようにする） */
export function withSimilar(user: UserSignals, s: SimilarSignals): UserSignals {
  const artistWeights = new Map(user.artistWeights);
  for (const [id, w] of s.weights) if (w > (artistWeights.get(id) ?? 0)) artistWeights.set(id, w);
  return { ...user, artistWeights, similarVia: s.via };
}
