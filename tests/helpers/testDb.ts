// Node 標準の SQLite（node:sqlite）を expo-sqlite と同じ形に見せかける、テスト専用の DB。
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { migrate } from '@/db/migrations';
import type { Db } from '@/db/types';

// expo-sqlite は runAsync(sql, a, b) と runAsync(sql, [a, b]) の両方を受け付けるので揃える
const flat = (params: unknown[]) => (Array.isArray(params[0]) ? params[0] : params) as SQLInputValue[];

export function openTestDb() {
  const raw = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => raw.exec(sql),
    getFirstAsync: async (sql: string, ...p: unknown[]) => raw.prepare(sql).get(...flat(p)) ?? null,
    getAllAsync: async (sql: string, ...p: unknown[]) => raw.prepare(sql).all(...flat(p)),
    runAsync: async (sql: string, ...p: unknown[]) => {
      const r = raw.prepare(sql).run(...flat(p));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as Db; // expo-sqlite の型は引数の書き方が何通りもあるので、ここでは型チェックを緩める
  return { raw, db };
}

/** マイグレーション済みのテスト DB */
export async function openMigratedDb() {
  const t = openTestDb();
  await migrate(t.db);
  return t;
}
