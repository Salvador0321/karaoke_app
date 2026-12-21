import { FAMILIARITY } from '@/db/preferences';

import { FEEDBACK_SMOOTHING, RESULT_SCORE } from './weights';

export type SungResult = keyof typeof RESULT_SCORE; // 'great' | 'ok' | 'hard'

export const SUNG_RESULTS = Object.keys(RESULT_SCORE) as SungResult[];

export function isSungResult(value: unknown): value is SungResult {
  // 戻り値の型 `value is SungResult` は「true を返したら value は SungResult」と TypeScript に教える書き方
  return typeof value === 'string' && value in RESULT_SCORE;
}

/** 今回の結果を混ぜた新しい feedback_score。初めてなら今回の値そのもの */
export function nextFeedbackScore(prev: number | null, result: SungResult): number {
  const now = RESULT_SCORE[result];
  return prev === null ? now : FEEDBACK_SMOOTHING * now + (1 - FEEDBACK_SMOOTHING) * prev;
}

/** 歌ったなら少なくとも「知ってる」、うまく歌えたなら「歌える」にする。下げることはしない */
export function nextFamiliarity(prev: number | null, result: SungResult): number {
  const floor = result === 'great' ? FAMILIARITY.canSing : FAMILIARITY.know;
  return Math.max(prev ?? 0, floor);
}
