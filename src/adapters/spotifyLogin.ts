// Spotify のログイン（PKCE）の後半：もらったコードをトークンに換えて保存する。
// expo-auth-session を使うので、テストで読み込む spotify.ts とは分けている
import { exchangeCodeAsync, makeRedirectUri } from 'expo-auth-session';

import { setSetting } from '@/db/history';
import type { Db } from '@/db/types';

import { SPOTIFY_CLIENT_ID, SPOTIFY_DISCOVERY } from './spotify';

/** Web なら http://127.0.0.1:8081/spotify-auth、Expo Go なら exp://<PCのIP>:8081/--/spotify-auth のようになる */
export const spotifyRedirectUri = () => makeRedirectUri({ path: 'spotify-auth' });

/** Web はページごと Spotify へ移動するので、戻ってくるまで PKCE の合言葉をタブの中（sessionStorage）に預けておく */
export const PKCE_STORAGE_KEY = 'spotify_pkce';

export async function saveSpotifyLogin(db: Db, code: string, codeVerifier: string): Promise<void> {
  const tokens = await exchangeCodeAsync(
    { clientId: SPOTIFY_CLIENT_ID, code, redirectUri: spotifyRedirectUri(), extraParams: { code_verifier: codeVerifier } },
    SPOTIFY_DISCOVERY,
  );
  if (!tokens.refreshToken) throw new Error('refresh token が返ってきませんでした');
  await setSetting(db, 'spotify_refresh_token', tokens.refreshToken);
}
