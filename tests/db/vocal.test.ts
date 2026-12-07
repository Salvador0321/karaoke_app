import { loadVocalProfile, saveVocalProfile } from '@/db/vocal';

import { openMigratedDb } from '../helpers/testDb';

describe('vocal profile', () => {
  test('未入力なら null、保存すると読み出せ、保存し直すと上書きされる', async () => {
    const { raw, db } = await openMigratedDb();
    expect(await loadVocalProfile(db)).toBeNull();

    await saveVocalProfile(db, { low: 48, high: 67 });
    await saveVocalProfile(db, { low: 50, high: 69 });
    expect(await loadVocalProfile(db)).toEqual({ low: 50, high: 69 });
    expect(raw.prepare('SELECT COUNT(*) AS n FROM vocal_profile').get()).toEqual({ n: 1 });
  });

  test('下限が上限より高い・整数でない音域は保存しない', async () => {
    const { db } = await openMigratedDb();
    await expect(saveVocalProfile(db, { low: 70, high: 60 })).rejects.toThrow();
    await expect(saveVocalProfile(db, { low: 48.5, high: 60 })).rejects.toThrow();
    expect(await loadVocalProfile(db)).toBeNull();
  });
});
