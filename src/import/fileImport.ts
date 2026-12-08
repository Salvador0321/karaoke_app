import { type EvidenceSource, replaceEvidence } from '@/db/history';
import type { Db } from '@/db/types';

import { parseAppleMusicCsv, parseYouTubeMusicHistory } from './otherFiles';
import { type FilePlay, filePlaysToEvidence, parseSpotifyHistory } from './spotifyFile';

type FileSource = Extract<EvidenceSource, 'spotify_file' | 'apple_file' | 'youtube_file'>; // Extract は「この中から指定したものだけ」の型

const SERVICE_NAME: Record<FileSource, string> = {
  spotify_file: 'Spotify',
  apple_file: 'Apple Music',
  youtube_file: 'YouTube Music',
};

export interface FileImportResult {
  imported: { service: string; plays: number; songs: number }[]; // 取り込んだサービスごとの、読めた再生の数と保存した曲の数
  skippedFiles: string[]; // 再生履歴ではなかったファイルの名前
}

/** ファイル1つの中身から、どのサービスの履歴かを見分けて読む。どれでもなければ null */
function readHistoryFile(name: string, text: string): { source: FileSource; plays: FilePlay[] } | null {
  if (/\.csv$/i.test(name)) {
    const plays = parseAppleMusicCsv(text);
    return plays.length > 0 ? { source: 'apple_file', plays } : null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null; // JSON でも CSV でもないファイル
  }
  const youtube = parseYouTubeMusicHistory(json);
  if (youtube.length > 0) return { source: 'youtube_file', plays: youtube };
  const spotify = parseSpotifyHistory(json);
  if (spotify.length > 0) return { source: 'spotify_file', plays: spotify };
  return null;
}

/**
 * 再生履歴のファイル（Spotify / Apple Music / YouTube Music）をまとめて取り込む。
 * サービスごとに、前回の取り込み分を置き換える（今回ファイルがなかったサービスはそのまま残す）。
 */
export async function importHistoryFiles(db: Db, files: readonly { name: string; text: string }[], now: Date): Promise<FileImportResult> {
  const skippedFiles: string[] = [];
  const bySource = new Map<FileSource, FilePlay[]>();
  for (const f of files) {
    const read = readHistoryFile(f.name, f.text);
    if (!read) {
      skippedFiles.push(f.name);
      continue;
    }
    bySource.set(read.source, [...(bySource.get(read.source) ?? []), ...read.plays]);
  }

  const imported: FileImportResult['imported'] = [];
  for (const [source, plays] of bySource) {
    const evidence = filePlaysToEvidence(plays, now);
    await replaceEvidence(db, source, evidence);
    imported.push({ service: SERVICE_NAME[source], plays: plays.length, songs: evidence.length });
  }
  return { imported, skippedFiles };
}
