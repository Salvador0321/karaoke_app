import type { Track } from '@/types/catalog';
import type { ScoreBreakdown, UserSignals } from '@/types/recommend';
import type { KeySuggestion } from '@/vocal/keySuggestion';
import { formatKeyShift } from '@/vocal/notes';

import type { CatalogIndex } from './score';
import { REASON_MIN_CONTRIBUTION, WEIGHTS } from './weights';

type Factor = keyof typeof WEIGHTS; // 'familiarity' | 'taste' | ...

/** 要素ごとの理由文。その曲のどの値が効いたかを見て言葉を選ぶ */
function reasonText(
  factor: Factor,
  index: CatalogIndex,
  track: Track,
  b: ScoreBreakdown,
  user: UserSignals,
  sceneTagId: string | null,
  key: KeySuggestion | null,
): string {
  switch (factor) {
    case 'familiarity':
      return b.familiarity >= 1 ? '歌えると回答' : 'よく知っている曲';
    case 'taste': {
      const likedArtist = track.artist_ids.find((id) => (user.artistWeights.get(id) ?? 0) > 0);
      const via = likedArtist && user.similarVia?.get(likedArtist);
      if (via) return `${via}が好きなら`;
      if (likedArtist) return `好きな${index.artistNameById.get(likedArtist)}の曲`;
      const genre = [...(index.tagsByTrack.get(track.id) ?? [])]
        .filter(([id]) => (user.tagWeights.get(id) ?? 0) > 0)
        .sort((x, y) => y[1] - x[1])[0];
      return genre ? `好きな${index.tagsById.get(genre[0])?.name}の曲` : '好みに近い';
    }
    case 'singability':
      if (!key) return '難易度が低めで歌いやすい';
      return key.outOfRange === 0 ? `${formatKeyShift(key.shift)}で音域内` : `${formatKeyShift(key.shift)}なら歌いやすい`;
    case 'scene':
      return `${sceneTagId ? index.tagsById.get(sceneTagId)?.name : ''}向けの定番`;
    case 'recognition':
      return 'みんな知ってる定番';
    case 'feedback':
      return '前に歌って好評だった';
  }
}

/** スコアの内訳から、寄与が大きい順に最大2つの理由文を作る。どれも小さければ一番大きいものを1つだけ */
export function buildReasons(
  index: CatalogIndex,
  track: Track,
  b: ScoreBreakdown,
  user: UserSignals,
  sceneTagId: string | null,
  key: KeySuggestion | null,
): string[] {
  const ranked = (Object.keys(WEIGHTS) as Factor[])
    .map((factor) => ({ factor, contribution: WEIGHTS[factor] * b[factor] }))
    .filter((x) => x.contribution > 0)
    .sort((x, y) => y.contribution - x.contribution);

  const strong = ranked.filter((x) => x.contribution >= REASON_MIN_CONTRIBUTION).slice(0, 2);
  const chosen = strong.length > 0 ? strong : ranked.slice(0, 1);
  return chosen.map((x) => reasonText(x.factor, index, track, b, user, sceneTagId, key));
}
