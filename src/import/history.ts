import { normalizeForSearch } from '@/catalog/artistSearch';
import type { CatalogIndex } from '@/recommend/score';
import { HISTORY } from '@/recommend/weights';
import type { Catalog, Track } from '@/types/catalog';
import type { UserSignals } from '@/types/recommend';

/** 「この曲（アーティスト）を聴いていた」という証拠1件。各サービスのアダプタがこの形にそろえる */
export interface Evidence {
  kind: 'track' | 'artist';
  artistName: string;
  title: string; // kind が 'artist' のときは ''
  artistMbid: string | null; // ListenBrainz なら付いている。Spotify は null
  recordingMbid: string | null;
  score: number; // 0〜1。どれだけよく聴いているか
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 再生回数（と最後に聴いた日）→ 0〜1 */
export function playScore(count: number, maxCount: number, lastPlayedAt: Date | null, now: Date): number {
  if (count <= 0 || maxCount <= 0) return 0;
  const base = HISTORY.playMin + ((1 - HISTORY.playMin) * Math.log1p(count)) / Math.log1p(Math.max(count, maxCount));
  const days = lastPlayedAt ? Math.max(0, (now.getTime() - lastPlayedAt.getTime()) / DAY_MS) : 0;
  return base * 0.5 ** (days / HISTORY.halfLifeDays);
}

/** ランキングの順位（0 始まり）→ 1位が 1、最下位が bottom */
export function rankScore(rank: number, total: number, bottom: number = HISTORY.rankBottom): number {
  return total <= 1 ? 1 : 1 - ((1 - bottom) * rank) / (total - 1);
}

/** 貯めた再生記録（曲ごとの回数と最後に聴いた日）を証拠にする */
export function playsToEvidence(
  plays: readonly { artistName: string; title: string; count: number; lastPlayedAt: Date }[],
  now: Date,
): Evidence[] {
  const max = Math.max(0, ...plays.map((p) => p.count));
  return plays.map((p) => ({
    kind: 'track',
    artistName: p.artistName,
    title: p.title,
    artistMbid: null,
    recordingMbid: null,
    score: playScore(p.count, max, p.lastPlayedAt, now),
  }));
}

/**
 * 曲名から版の表記を外す：「曲 - Remastered 2011」「曲 (feat. X)」「曲 (TV Size Ver.)」「【MV】曲 (Official Video)」→「曲」。
 * \b は英字の境目なので「(Forever)」の ver には当たらない。【】は YouTube の動画名によく付く飾りなので中身ごと外す
 */
export function cleanTitle(title: string): string {
  return title
    .replace(/【[^】]*】/g, ' ')
    .replace(/\s+-\s+.*$/, '')
    .replace(
      /\s*[(（[][^()（）[\]]*\b(feat|ft|with|version|ver|remaster(ed)?|edit|from|size|official|mv|music\s*video|lyrics?|audio|video)\b[^()（）[\]]*[)）\]]\s*$/i,
      '',
    )
    .trim();
}

export interface HistorySignals {
  familiarity: Map<string, number>; // track_id → 0〜1
  artistWeights: Map<string, number>; // artist_id → 0〜1
  tagWeights: Map<string, number>; // ジャンルの tag_id → 0〜1
  unmatchedArtists: string[]; // よく聴いているのにカタログにいないアーティスト（多い順）
}

/** 同じキーなら大きいほうを残す */
function raise(map: Map<string, number>, key: string, value: number) {
  if (value > (map.get(key) ?? 0)) map.set(key, value);
}

/**
 * 証拠のアーティストをカタログのアーティスト ID にする関数を作る。
 * MBID → カタログの名前 → 別名（aliases：自動追加で調べた「履歴での表記 → MBID」。「Aimyon」→ あいみょん など）の順に探す
 */
export function artistResolver(catalog: Pick<Catalog, 'artists'>, aliases: ReadonlyMap<string, string>) {
  const artistIds = new Set(catalog.artists.map((a) => a.id));
  const artistByName = new Map(catalog.artists.map((a) => [normalizeForSearch(a.name), a.id]));
  return (e: Pick<Evidence, 'artistMbid' | 'artistName'>): string | undefined => {
    if (e.artistMbid && artistIds.has(e.artistMbid)) return e.artistMbid;
    const key = normalizeForSearch(e.artistName);
    return artistByName.get(key) ?? aliases.get(key);
  };
}

/**
 * 証拠をカタログと突き合わせて、曲の familiarity・アーティストとジャンルの好みにする。
 * 曲は MBID が一致すればそれ、なければ「アーティスト + 版の表記を外した曲名」を正規化して比べる。
 */
// 索引ごとに1回だけ作る（索引はカタログが変わったときだけ作り直されるので、それに合わせて作り直される）
const lookups = new WeakMap<CatalogIndex, { trackById: Map<string, Track>; trackByArtistTitle: Map<string, string> }>();

function trackLookup(index: CatalogIndex) {
  let found = lookups.get(index);
  if (!found) {
    const tracks = index.catalog.tracks;
    const trackByArtistTitle = new Map<string, string>();
    const put = (title: string, t: Track) => {
      for (const a of t.artist_ids) if (!trackByArtistTitle.has(`${a}\n${title}`)) trackByArtistTitle.set(`${a}\n${title}`, t.id);
    };
    // 題名そのままを先に全部入れる。そのあと、履歴の題名は cleanTitle してから探すので、カタログの題名を cleanTitle したものも
    // 空いているところにだけ入れる（「Lemon」がある人の「Lemon (Remastered)」が「Lemon」を横取りしないように）
    for (const t of tracks) put(normalizeForSearch(t.title), t);
    for (const t of tracks) put(normalizeForSearch(cleanTitle(t.title)), t);
    found = { trackById: new Map(tracks.map((t) => [t.id, t])), trackByArtistTitle };
    lookups.set(index, found);
  }
  return found;
}

export function deriveHistory(
  index: CatalogIndex,
  evidence: readonly Evidence[],
  aliases: ReadonlyMap<string, string> = new Map(),
): HistorySignals {
  const { catalog } = index;
  const { trackById, trackByArtistTitle } = trackLookup(index);
  const resolveArtist = artistResolver(catalog, aliases);

  const familiarity = new Map<string, number>();
  const artistWeights = new Map<string, number>();
  const unmatched = new Map<string, number>();

  for (const e of evidence) {
    const artistId = resolveArtist(e);
    if (e.kind === 'artist') {
      if (artistId) raise(artistWeights, artistId, e.score);
      else unmatched.set(e.artistName, (unmatched.get(e.artistName) ?? 0) + e.score);
      continue;
    }
    const trackId =
      e.recordingMbid && trackById.has(e.recordingMbid)
        ? e.recordingMbid
        : artistId && trackByArtistTitle.get(`${artistId}\n${normalizeForSearch(cleanTitle(e.title))}`);
    if (trackId) {
      raise(familiarity, trackId, e.score);
      for (const a of trackById.get(trackId)!.artist_ids) raise(artistWeights, a, e.score * HISTORY.artistFromTrack);
    } else if (artistId) {
      raise(artistWeights, artistId, e.score * HISTORY.artistFromTrack); // 曲はカタログにないがアーティストはいる
    } else {
      unmatched.set(e.artistName, (unmatched.get(e.artistName) ?? 0) + e.score);
    }
  }

  return {
    familiarity,
    artistWeights,
    tagWeights: genreWeights(catalog, artistWeights),
    unmatchedArtists: [...unmatched].sort((a, b) => b[1] - a[1]).map(([name]) => name),
  };
}

/** アーティストごとのジャンル（その人の曲のジャンルの最大の重み） */
export function artistGenres(catalog: Pick<Catalog, 'tracks' | 'tags' | 'track_tags'>): Map<string, Map<string, number>> {
  const genreIds = new Set(catalog.tags.filter((t) => t.kind === 'genre').map((t) => t.id));
  const artistsOf = new Map(catalog.tracks.map((t) => [t.id, t.artist_ids]));
  const out = new Map<string, Map<string, number>>();
  for (const tt of catalog.track_tags) {
    if (!genreIds.has(tt.tag_id)) continue;
    for (const a of artistsOf.get(tt.track_id) ?? []) {
      if (!out.has(a)) out.set(a, new Map());
      raise(out.get(a)!, tt.tag_id, tt.weight);
    }
  }
  return out;
}

/** アーティストの好み × そのアーティストのジャンル を足し合わせ、最大を 1 にする */
function genreWeights(catalog: Catalog, artistWeights: ReadonlyMap<string, number>): Map<string, number> {
  const genresOf = artistGenres(catalog);
  const sums = new Map<string, number>();
  for (const [artistId, aw] of artistWeights) {
    for (const [tagId, gw] of genresOf.get(artistId) ?? []) sums.set(tagId, (sums.get(tagId) ?? 0) + aw * gw);
  }
  const max = Math.max(0, ...sums.values());
  return new Map([...sums].map(([id, v]) => [id, v / max]));
}

/** 回答や設定から作った好みに、再生履歴の好みを足す（同じ曲・アーティスト・タグは大きいほう） */
export function withHistory(user: UserSignals, history: HistorySignals): UserSignals {
  const merge = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) => {
    const out = new Map(a);
    for (const [k, v] of b) raise(out, k, v);
    return out;
  };
  return {
    ...user, // ... はオブジェクトの中身をそのまま写す（スプレッド構文）。下の3つだけ差し替える
    familiarity: merge(user.familiarity, history.familiarity),
    artistWeights: merge(user.artistWeights, history.artistWeights),
    tagWeights: merge(user.tagWeights, history.tagWeights),
  };
}
