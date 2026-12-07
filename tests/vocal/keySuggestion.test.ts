import { keyCost, suggestKey } from '@/vocal/keySuggestion';
import { formatKeyShift, midiToNoteName } from '@/vocal/notes';

// 曲：D3〜C5、よくいる音域 G3〜G4（中心 61）。本人：C3〜A#4（中心 59）→ 曲が全体に2半音高い
const song = { low: 50, high: 72, tessituraLow: 55, tessituraHigh: 67 };
const comfort = { low: 48, high: 70 };

describe('keyCost', () => {
  test('CLAUDE.md の式：3×はみ出し + 1×中心のずれ + 0.3×|s|', () => {
    expect(keyCost(song, comfort, 0)).toEqual({ shift: 0, cost: 3 * 2 + 2, outOfRange: 2 });
    expect(keyCost(song, comfort, -2).cost).toBeCloseTo(0.6);
    expect(keyCost(song, comfort, -4)).toMatchObject({ outOfRange: 2 }); // 下げすぎると下ではみ出す
  });
});

describe('suggestKey', () => {
  test('2半音高い曲は −2 を提案し、音域内に収まる', () => {
    expect(suggestKey(song, comfort)).toMatchObject({ shift: -2, outOfRange: 0 });
  });

  test('音域にぴったり合う曲は原キー', () => {
    expect(suggestKey({ low: 48, high: 70, tessituraLow: 55, tessituraHigh: 63 }, comfort)).toEqual({
      shift: 0,
      cost: 0,
      outOfRange: 0,
    });
  });

  test('中心が少しずれるだけで音域内なら、キーを変えないほうが得（0.3×|s| が効く）', () => {
    // 中心が 0.5 だけ高い：原キーは 0.5、−1 は 0.5 + 0.3 = 0.8
    expect(suggestKey({ low: 50, high: 68, tessituraLow: 56, tessituraHigh: 63 }, comfort).shift).toBe(0);
  });

  test('1オクターブ高い曲でも提案は −6 まで', () => {
    const high = { low: 62, high: 84, tessituraLow: 67, tessituraHigh: 79 };
    const s = suggestKey(high, comfort);
    expect(s.shift).toBe(-6);
    expect(s.outOfRange).toBeGreaterThan(0);
  });

  test('女性の目安の音域で低い曲を歌うと、キーを上げる', () => {
    const low = { low: 48, high: 69, tessituraLow: 52, tessituraHigh: 65 }; // C3〜A4
    expect(suggestKey(low, { low: 57, high: 74 }).shift).toBeGreaterThan(0);
  });
});

describe('notes', () => {
  test('midiToNoteName', () => {
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(61)).toBe('C#4');
    expect(midiToNoteName(36)).toBe('C2');
  });

  test('formatKeyShift', () => {
    expect(formatKeyShift(0)).toBe('原キー');
    expect(formatKeyShift(-2)).toBe('キー−2');
    expect(formatKeyShift(3)).toBe('キー+3');
  });
});
