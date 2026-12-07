/** 曲の音域（MIDI ノート番号） */
export interface SongRange {
  low: number;
  high: number;
  tessituraLow: number; // メロディがよくいる音域の下端
  tessituraHigh: number;
}

/** 本人の快適音域（MIDI ノート番号） */
export interface ComfortRange {
  low: number;
  high: number;
}

export interface KeySuggestion {
  shift: number; // キー変更量（-6〜+6）
  cost: number; // key_cost（小さいほど歌いやすい）
  outOfRange: number; // キーを変えた後でも快適音域からはみ出す半音数
}

export const MAX_SHIFT = 6;

const COST = { outOfRange: 3, centerGap: 1, shift: 0.3 } as const;

/** キー変更量 shift のときの key_cost（CLAUDE.md の式） */
export function keyCost(song: SongRange, comfort: ComfortRange, shift: number): KeySuggestion {
  const outOfRange = Math.max(0, comfort.low - (song.low + shift)) + Math.max(0, song.high + shift - comfort.high);
  const songCenter = (song.tessituraLow + song.tessituraHigh) / 2 + shift;
  const comfortCenter = (comfort.low + comfort.high) / 2;
  const cost =
    COST.outOfRange * outOfRange + COST.centerGap * Math.abs(songCenter - comfortCenter) + COST.shift * Math.abs(shift);
  return { shift, cost, outOfRange };
}

/**
 * -6〜+6 をすべて試して key_cost が最小のキーを返す。
 * 同点なら変更量の小さいほう、それも同じなら下げるほう（0, -1, +1, -2, +2, … の順に試し、より小さいときだけ更新）。
 */
export function suggestKey(song: SongRange, comfort: ComfortRange): KeySuggestion {
  let best = keyCost(song, comfort, 0);
  for (let step = 1; step <= MAX_SHIFT; step++) {
    for (const shift of [-step, step]) {
      const candidate = keyCost(song, comfort, shift);
      if (candidate.cost < best.cost) best = candidate;
    }
  }
  return best;
}
