import { cardTones } from '@/theme';
import type { Recommendation } from '@/types/recommend';

export type Tone = { background: string; accent: string };

/** 文字列 → 0以上の整数。同じ文字列なら必ず同じ値になる */
function hash(text: string): number {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)!) >>> 0; // >>> 0 で 32bit の正の整数に収める
  return h;
}

/**
 * 曲ごとの色。role で色の系統、reasons でその中の1色を選ぶ（乱数は使わないので、同じおすすめなら毎回同じ色）。
 * 直前の曲と同じ色になるときは同じ系統の次の色にずらし、カードをめくるたびに必ず色が変わるようにする
 */
export function recommendationTones(recs: readonly Recommendation[]): Tone[] {
  const tones: Tone[] = [];
  for (const rec of recs) {
    const palette: readonly Tone[] = cardTones[rec.role];
    const i = hash(rec.reasons.join('\n')) % palette.length;
    tones.push(palette[i] === tones.at(-1) ? palette[(i + 1) % palette.length] : palette[i]);
  }
  return tones;
}
