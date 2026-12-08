import { replaceEvidence } from '@/db/history';
import type { Db } from '@/db/types';

import { filePlaysToEvidence, parseSpotifyHistory } from './spotifyFile';

export interface FileImportResult {
  plays: number; // 読めた再生の数
  songs: number; // 保存した曲の数
  skippedFiles: string[]; // 再生履歴ではなかったファイルの名前
}

/**
 * Spotify のデータファイルをまとめて取り込む。前回の取り込み分は置き換える（届いたファイルを全部まとめて選んでもらう）。
 * 再生履歴が1件もなければ何も保存しない。
 */
export async function importSpotifyFiles(db: Db, files: readonly { name: string; text: string }[], now: Date): Promise<FileImportResult> {
  const skippedFiles: string[] = [];
  const plays = files.flatMap((f) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(f.text);
    } catch {
      parsed = null; // JSON でないファイル
    }
    const result = parseSpotifyHistory(parsed);
    if (result.length === 0) skippedFiles.push(f.name);
    return result;
  });
  if (plays.length === 0) return { plays: 0, songs: 0, skippedFiles };
  const evidence = filePlaysToEvidence(plays, now);
  await replaceEvidence(db, 'spotify_file', evidence);
  return { plays: plays.length, songs: evidence.length, skippedFiles };
}
