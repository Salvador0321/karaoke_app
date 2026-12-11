import { oldness } from '@/recommend/scenes';

test('oldness：発売3年以内は0、15年以上前は1、年が分からなければ0', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  expect(oldness(2024, now)).toBe(0);
  expect(oldness(2017, now)).toBeCloseTo(0.5); // 9年前：(9−3)/(15−3)
  expect(oldness(2000, now)).toBe(1);
  expect(oldness(null, now)).toBe(0);
});
