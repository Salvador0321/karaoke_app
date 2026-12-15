// DB に入れた JSON の列を読む。壊れていても（古いバックアップなど）アプリが起動しなくならないように、配列でなければ null を返す
export function parseArray<T>(text: string | null): T[] | null {
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? (v as T[]) : null;
  } catch {
    return null;
  }
}
