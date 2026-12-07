const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** MIDI ノート番号を音名にする（69 → 'A4'、60 → 'C4'） */
export function midiToNoteName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** キー変更量の表示（0 → '原キー'、-2 → 'キー−2'、3 → 'キー+3'） */
export function formatKeyShift(shift: number): string {
  if (shift === 0) return '原キー';
  return `キー${shift > 0 ? '+' : '−'}${Math.abs(shift)}`;
}
