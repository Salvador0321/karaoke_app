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
  // 同じ再生が2つのファイルに入っていても（同じファイルを2回選んだときなど）二重に数えない。
  // 1つのファイルの中で同じ時刻に同じ曲が並ぶのは本当の再生（Apple Music の日ごとの集計など）なので、ファイルごとの数の多いほうを取る
  const bySource = new Map<FileSource, Map<string, FilePlay[]>>();
  for (const f of files) {
    const read = readHistoryFile(f.name, f.text);
    if (!read) {
      skippedFiles.push(f.name);
      continue;
    }
    const inFile = new Map<string, FilePlay[]>();
    for (const p of read.plays) {
      const key = `${p.playedAt.getTime()}\n${p.artistName}\n${p.title}`;
      const same = inFile.get(key);
      if (same) same.push(p);
      else inFile.set(key, [p]);
    }
    const merged = bySource.get(read.source) ?? new Map<string, FilePlay[]>();
    for (const [key, plays] of inFile) if (plays.length > (merged.get(key)?.length ?? 0)) merged.set(key, plays);
    bySource.set(read.source, merged);
    await new Promise((resolve) => setTimeout(resolve, 0)); // ファイルごとに画面に順番を譲る（大きいファイルで固まらないように）
  }

  const imported: FileImportResult['imported'] = [];
  for (const [source, merged] of bySource) {
    const plays = [...merged.values()].flat();
    const evidence = filePlaysToEvidence(plays, now);
    await replaceEvidence(db, source, evidence);
    imported.push({ service: SERVICE_NAME[source], plays: plays.length, songs: evidence.length });
  }
  return { imported, skippedFiles };
}
