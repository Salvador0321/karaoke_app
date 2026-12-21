/** キー変更量の表示（0 → '原キー'、-2 → 'キー−2'、3 → 'キー+3'） */
export function formatKeyShift(shift: number): string {
  if (shift === 0) return '原キー';
  return `キー${shift > 0 ? '+' : '−'}${Math.abs(shift)}`;
}
