import type { SQLiteDatabase } from 'expo-sqlite';

// アプリのクエリが使うメソッドだけに絞った DB の型。テストでは Node の SQLite で同じ形を作って渡す。
export type Db = Pick<SQLiteDatabase, 'execAsync' | 'getFirstAsync' | 'getAllAsync' | 'runAsync' | 'withTransactionAsync'>;
