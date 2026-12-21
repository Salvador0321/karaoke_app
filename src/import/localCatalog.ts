import type { LocalArtist } from '@/adapters/musicbrainz';
import { normalizeForSearch } from '@/catalog/artistSearch';
import { LOCAL_TRACK } from '@/recommend/weights';
import type { Catalog } from '@/types/catalog';

import { artistGenres, artistResolver, cleanTitle, type Evidence } from './history';

/**
 * 自動追加の中身を作る：MusicBrainz で調べたアーティストと、再生履歴にあるのにカタログにない曲。
 * 曲は「実際に聴いた曲」と、自動追加したアーティストのシングル（代表曲の代わり。両A面の「A / B」は分ける）。
 * base にすでにあるもの（ID・同じアーティストの同じ曲名）は足さないので、何度呼んでも同じ結果になる。
 * aliases は「履歴での表記（正規化済み）→ アーティスト ID」。カタログの名前と違う表記（Aimyon など）をつなぐ。
 */
export function buildLocalCatalog(
  base: Catalog,
  localArtists: readonly LocalArtist[],
  evidence: readonly Evidence[],
): { extra: Catalog; aliases: Map<string, string>; oldIds: Map<string, string> } {
  const extra: Catalog = { artists: [], tracks: [], tags: [], track_tags: [], track_features: [] };
  const aliases = new Map(localArtists.flatMap((a) => (a.mbid ? [[a.lookupKey, a.mbid] as const] : [])));

  // アーティストとジャンルのタグ
  const artistIds = new Set(base.artists.map((a) => a.id));
  const tagIds = new Set(base.tags.map((t) => t.id));
  const genresOf = artistGenres(base);
  for (const a of localArtists) {
    if (!a.mbid || artistIds.has(a.mbid)) continue; // 見つからなかった人・もういる人（表記ゆれ）は足さない
    artistIds.add(a.mbid);
    extra.artists.push({ id: a.mbid, name: a.name, normalized_name: normalizeForSearch(a.name), country: a.country, debut_year: null });
    genresOf.set(a.mbid, new Map(a.genres.map((g) => [`genre:${g.name}`, g.weight])));
    for (const g of a.genres) {
      const id = `genre:${g.name}`;
      if (tagIds.has(id)) continue;
      tagIds.add(id);
      extra.tags.push({ id, name: g.name, kind: 'genre' });
    }
  }

  // 曲
  const resolveArtist = artistResolver({ artists: [...base.artists, ...extra.artists] }, aliases);
  const trackIds = new Set(base.tracks.map((t) => t.id));
  const known = new Set(base.tracks.flatMap((t) => t.artist_ids.map((a) => `${a}\n${normalizeForSearch(t.title)}`)));
  const addTrack = (artistId: string | undefined, rawTitle: string, popularity: number) => {
    const title = cleanTitle(rawTitle);
    const normalized = normalizeForSearch(title);
    const key = `${artistId}\n${normalized}`;
    if (!artistId || normalized === '' || known.has(key)) return;
    // 録音の MBID は履歴によって付いたり付かなかったりするので使わない。アーティストと曲名から作れば、いつ作っても同じ ID になる
    const id = `local:${artistId}:${normalized}`;
    if (trackIds.has(id)) return;
    known.add(key);
    trackIds.add(id);
    extra.tracks.push({ id, title, normalized_title: normalized, release_year: null, artist_ids: [artistId], popularity });
    for (const [tagId, weight] of genresOf.get(artistId) ?? []) extra.track_tags.push({ track_id: id, tag_id: tagId, weight });
    extra.track_features.push({ track_id: id, recognition: popularity });
  };

  // 前の版では、録音の MBID が分かる曲はそれを ID にしていた。その古い ID → 今の ID（記録の付け替えに使う）
  const oldIds = new Map<string, string>();
  for (const e of evidence) {
    if (e.kind !== 'track' || (e.recordingMbid && trackIds.has(e.recordingMbid))) continue;
    const artistId = resolveArtist(e);
    addTrack(artistId, e.title, LOCAL_TRACK.popularity);
    const normalized = normalizeForSearch(cleanTitle(e.title));
    if (e.recordingMbid && artistId && normalized !== '') oldIds.set(e.recordingMbid, `local:${artistId}:${normalized}`);
  }
  const added = new Set(extra.artists.map((a) => a.id)); // 同梱カタログにいる人の曲は足さない（もう揃っている）
  for (const a of localArtists) {
    if (!a.mbid || !added.has(a.mbid)) continue;
    for (const s of a.singles ?? []) for (const title of s.split(' / ')) addTrack(a.mbid, title, LOCAL_TRACK.singlePopularity);
  }
  return { extra, aliases, oldIds };
}
