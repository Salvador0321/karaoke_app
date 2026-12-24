// Web の Spotify ログインで、ページを移動するあいだ sessionStorage に預けておく中身の読み書き。
// expo-auth-session を使わないので、テストから読み込める（spotifyLogin.ts とは分けている）

/** Web はページごと Spotify へ移動するので、戻ってくるまで PKCE の合言葉をタブの中（sessionStorage）に預けておく */
export const PKCE_STORAGE_KEY = 'spotify_pkce';

/** ログインのあとにどこへ戻るか。onboarding は初回起動の「Spotify とつなぐ」画面から、history は「聴いている曲」の画面から */
export type SpotifyLoginNext = 'onboarding' | 'history';

export type StoredPkce = { verifier: string; state: string; next: SpotifyLoginNext };

/** sessionStorage に入れる文字列を作る */
export const storedPkceText = (pkce: StoredPkce): string => JSON.stringify(pkce);

/**
 * sessionStorage から読んだ文字列を戻す。
 * missing：預けたものがない（別のタブで戻ってきた・戻り先を開き直した）。broken：中身が読めない。
 * next がない古い形式（この機能より前に預けたもの）は、履歴の画面から始めたものとして扱う
 */
export function parseStoredPkce(saved: string | null): { kind: 'missing' } | { kind: 'broken' } | { kind: 'ok'; pkce: StoredPkce } {
  if (saved === null) return { kind: 'missing' };
  let v: unknown;
  try {
    v = JSON.parse(saved);
  } catch {
    return { kind: 'broken' };
  }
  if (typeof v !== 'object' || v === null) return { kind: 'broken' };
  const { verifier, state, next } = v as Record<string, unknown>;
  if (typeof verifier !== 'string' || typeof state !== 'string') return { kind: 'broken' };
  return { kind: 'ok', pkce: { verifier, state, next: next === 'onboarding' ? 'onboarding' : 'history' } };
}
