import { isSungResult, nextFamiliarity, nextFeedbackScore } from '@/recommend/feedback';

describe('nextFeedbackScore', () => {
  test('初めてなら結果の値そのもの', () => {
    expect(nextFeedbackScore(null, 'great')).toBe(1);
    expect(nextFeedbackScore(null, 'hard')).toBe(0.2);
  });

  test('2回目以降は前回までと半々で混ぜる', () => {
    expect(nextFeedbackScore(1, 'hard')).toBeCloseTo(0.6);
    expect(nextFeedbackScore(0.2, 'ok')).toBeCloseTo(0.4);
  });
});

describe('nextFamiliarity', () => {
  test('うまく歌えたら「歌える」(1.0)', () => {
    expect(nextFamiliarity(0, 'great')).toBe(1);
    expect(nextFamiliarity(null, 'great')).toBe(1);
  });

  test('まあまあ・難しかった でも歌った以上は「知ってる」(0.75) 以上', () => {
    expect(nextFamiliarity(0, 'hard')).toBe(0.75);
    expect(nextFamiliarity(null, 'ok')).toBe(0.75);
  });

  test('下げることはしない', () => {
    expect(nextFamiliarity(1, 'hard')).toBe(1);
  });
});

test('isSungResult', () => {
  expect(isSungResult('great')).toBe(true);
  expect(isSungResult('perfect')).toBe(false);
  expect(isSungResult(undefined)).toBe(false);
});
