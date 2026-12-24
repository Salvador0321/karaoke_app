import type { Track } from '@/types/catalog';
import type { ScoreBreakdown, UserSignals } from '@/types/recommend';

import { type SceneId, SCENES } from './scenes';
import type { CatalogIndex } from './score';
import { type ThemeId, THEMES } from './themes';
import { FEEDBACK_NEUTRAL, REASON_MIN_CONTRIBUTION, WEIGHTS } from './weights';

type Factor = keyof typeof WEIGHTS; // 'familiarity' | 'taste' | ...

/** 要素ごとの理由文。その曲のどの値が効いたかを見て言葉を選ぶ */
function reasonText(
  factor: Factor,
  index: CatalogIndex,
  track: Track,
  b: ScoreBreakdown,
  user: UserSignals,
  scene: SceneId | null,
  theme: ThemeId | null,
): string {
  switch (factor) {
    case 'familiarity':
      return user.canSing?.has(track.id) ? '歌える曲' : 'よく知っている曲'; // 「歌える」と答えたか、歌った記録が「よかった」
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
    case 'scene':
      return SCENES.find((s) => s.id === scene)?.reason ?? '場面に合う';
    case 'theme':
      return THEMES.find((t) => t.id === theme)?.reason ?? 'テーマに合う';
    case 'recognition':
      return 'みんな知ってる定番';
    case 'feedback':
      return '前に歌って好評だった';
  }
}

/**
 * スコアの内訳から、寄与が大きい順に最大2つの理由文を作る。どれも小さければ一番大きいものを1つだけ。
 * テーマに合う曲は、選んだテーマに合うことがいちばん伝えたいことなので、上位2つに入らなくても2つ目に入れる
 */
export function buildReasons(
  index: CatalogIndex,
  track: Track,
  b: ScoreBreakdown,
  user: UserSignals,
  scene: SceneId | null,
  theme: ThemeId | null, // テーマを選んでいなければ null（breakdown.theme も 0 なので理由に出ない）
): string[] {
  const ranked = (Object.keys(WEIGHTS) as Factor[])
    .map((factor) => ({ factor, contribution: WEIGHTS[factor] * b[factor] }))
    // feedback は中立の値（歌っていない曲）以下なら「好評だった」とは言えないので理由にしない
    .filter((x) => x.contribution > 0 && (x.factor !== 'feedback' || b.feedback > FEEDBACK_NEUTRAL))
    .sort((x, y) => y.contribution - x.contribution);

  let strong = ranked.filter((x) => x.contribution >= REASON_MIN_CONTRIBUTION).slice(0, 2);
  const themed = ranked.find((x) => x.factor === 'theme');
  if (themed && !strong.includes(themed)) strong = [...strong.slice(0, 1), themed];
  const chosen = strong.length > 0 ? strong : ranked.slice(0, 1);
  return chosen.map((x) => reasonText(x.factor, index, track, b, user, scene, theme));
}
