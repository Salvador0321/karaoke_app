import { listRecommendationHistory, saveRecommendations } from '@/db/recommendationHistory';
import type { Recommendation } from '@/types/recommend';

import { openMigratedDb } from '../helpers/testDb';

const rec = (id: string, role: Recommendation['role'] = 'safe') =>
  ({ track: { id }, role, score: 50, reasons: ['理由'], breakdown: {} }) as unknown as Recommendation; // テストに要る項目だけ
const at = (iso: string) => new Date(iso);

test('1回分をまとめて保存し、新しい順に読める', async () => {
  const { db } = await openMigratedDb();
  expect(await saveRecommendations(db, [rec('t1', 'main'), rec('t2')], null, at('2026-12-01T00:00:00Z'))).toBe(true);
  expect(await saveRecommendations(db, [rec('t3', 'main')], 'work', at('2026-12-02T00:00:00Z'))).toBe(true);
  const list = await listRecommendationHistory(db);
  expect(list.map((b) => [b.scene, b.items.map((i) => i.trackId)])).toEqual([
    ['work', ['t3']],
    [null, ['t1', 't2']],
  ]);
  expect(list[1].items[0]).toEqual({ trackId: 't1', role: 'main', reasons: ['理由'] });
});

test('直前と同じ曲・同じ場面なら保存しない（開き直しただけ）。場面が違えば保存する', async () => {
  const { db } = await openMigratedDb();
  await saveRecommendations(db, [rec('t1'), rec('t2')], null, at('2026-12-01T00:00:00Z'));
  expect(await saveRecommendations(db, [rec('t1'), rec('t2')], null, at('2026-12-01T01:00:00Z'))).toBe(false);
  expect(await saveRecommendations(db, [rec('t1'), rec('t2')], 'friends', at('2026-12-01T02:00:00Z'))).toBe(true);
  expect(await saveRecommendations(db, [], null, at('2026-12-01T03:00:00Z'))).toBe(false);
});

test('90日より古い履歴は消える', async () => {
  const { db } = await openMigratedDb();
  await saveRecommendations(db, [rec('old')], null, at('2026-01-01T00:00:00Z'));
  await saveRecommendations(db, [rec('new')], null, at('2026-12-01T00:00:00Z'));
  expect((await listRecommendationHistory(db)).map((b) => b.items[0].trackId)).toEqual(['new']);
});
