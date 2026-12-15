import type { Db } from './types';

// expo-sqlite の withTransactionAsync は排他にならない。2つ重なると後の BEGIN が失敗し、
// その後始末の ROLLBACK が先のトランザクションを取り消してしまう。なので同じ DB へのトランザクションは1本ずつ順に流す。
// 注意：inTransaction の中で inTransaction を呼ぶと、前の終わりを待ち続けて止まる
const queues = new WeakMap<object, Promise<unknown>>();

export function inTransaction(db: Db, task: () => Promise<void>): Promise<void> {
  const previous = queues.get(db) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(() => db.withTransactionAsync(task)); // 前が失敗しても次は動かす
  queues.set(db, run);
  return run;
}

/** 1文あたりのパラメータの上限（SQLite の古い既定値 999 より少なめ） */
const MAX_PARAMS = 900;

/**
 * 複数行を数百行ずつ1文にまとめて INSERT する。Web の SQLite は1文ごとにワーカーとやりとりするので、1行ずつより何十倍も速い。
 * head は 'INSERT INTO t (a, b)' のような VALUES の前、tail は ON CONFLICT などの後ろ
 */
export async function insertRows(db: Db, head: string, rows: readonly (readonly unknown[])[], tail = ''): Promise<void> {
  if (rows.length === 0) return;
  const width = rows[0].length;
  const perStatement = Math.max(1, Math.floor(MAX_PARAMS / width));
  const placeholder = `(${new Array(width).fill('?').join(', ')})`;
  for (let i = 0; i < rows.length; i += perStatement) {
    const chunk = rows.slice(i, i + perStatement);
    await db.runAsync(`${head} VALUES ${chunk.map(() => placeholder).join(', ')} ${tail}`, ...(chunk.flat() as (string | number | null)[]));
  }
}
