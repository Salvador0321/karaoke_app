// Spotify の「データをダウンロード」で届く再生履歴ファイル（JSON）を読む。ファイルはこの端末の中だけで読み、外に送らない。
// 形式は2種類（Spotify の公式ページには項目名が載っていないので、実物の形に合わせている）：
// - 通常（過去1年）：StreamingHistory_music_0.json など。[{ endTime: "2024-01-31 12:34", artistName, trackName, msPlayed }]（UTC）
// - 拡張（全期間）：Streaming_History_Audio_2024_0.json など。[{ ts: "2024-01-31T12:34:56Z", master_metadata_track_name,
//   master_metadata_album_artist_name, ms_played, skipped, ... }]。IP アドレスなども入っているが、曲名・アーティスト名・時刻・再生時間・スキップだけ取り出す
import { HISTORY } from '@/recommend/weights';

import { type Evidence, playScore } from './history';

export interface FilePlay {
  artistName: string;
  title: string;
  playedAt: Date;
  skipped: boolean;
}

const MIN_PLAY_MS = 30_000; // Spotify も30秒以上で1回の再生と数える。それより短いものはスキップ扱い
const EVIDENCE_LIMIT = 3000; // shortcut: よく聴いた上位3000曲だけ保存する（全部入れると Web の SQLite で遅い）。足りなければ増やす

// 日時の形を先に確かめる（JavaScript の Date は「こわれた文字列」でも適当な日付にしてしまうことがある）
const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const END_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** ファイル1つ分を読む。再生履歴でないファイル（Userdata.json やポッドキャストの履歴など）は空の配列を返す */
export function parseSpotifyHistory(json: unknown): FilePlay[] {
  if (!Array.isArray(json)) return [];
  const plays: FilePlay[] = [];
  for (const row of json) {
    if (typeof row !== 'object' || row === null) continue;
    const r = row as Record<string, unknown>; // ファイルの中身は信用できないので、1つずつ型を確かめる
    if (typeof r.ts === 'string' && ISO_TS.test(r.ts)) {
      const title = r.master_metadata_track_name;
      const artist = r.master_metadata_album_artist_name;
      if (typeof title !== 'string' || typeof artist !== 'string') continue; // ポッドキャスト・オーディオブック
      const ms = num(r.ms_played);
      plays.push({ artistName: artist, title, playedAt: new Date(r.ts), skipped: r.skipped === true || ms < MIN_PLAY_MS });
    } else if (typeof r.endTime === 'string' && END_TIME.test(r.endTime) && typeof r.trackName === 'string' && typeof r.artistName === 'string') {
      const playedAt = new Date(`${r.endTime.replace(' ', 'T')}:00Z`); // "2024-01-31 12:34" は UTC
      plays.push({ artistName: r.artistName, title: r.trackName, playedAt, skipped: num(r.msPlayed) < MIN_PLAY_MS });
    }
  }
  return plays.filter((p) => !Number.isNaN(p.playedAt.getTime()));
}

/**
 * 再生を曲ごとにまとめて証拠にする。
 * 点 = 再生回数（log1p）と最後に聴いた日の減衰 × スキップ率による減点（全部スキップなら skipPenalty だけ下がる）。
 * 30秒以上聴いたことが一度もない曲は入れない。
 */
export function filePlaysToEvidence(plays: readonly FilePlay[], now: Date): Evidence[] {
  const songs = new Map<string, { artistName: string; title: string; count: number; skips: number; last: number }>();
  for (const p of plays) {
    const key = `${p.artistName}\n${p.title}`;
    const s = songs.get(key) ?? { artistName: p.artistName, title: p.title, count: 0, skips: 0, last: 0 };
    if (p.skipped) s.skips++;
    else s.count++;
    s.last = Math.max(s.last, p.playedAt.getTime());
    songs.set(key, s);
  }
  const listened = [...songs.values()].filter((s) => s.count > 0);
  const max = listened.reduce((m, s) => Math.max(m, s.count), 0); // ... で広げると、曲が多いとき（数万）に落ちる
  return listened
    .map((s) => ({
      kind: 'track' as const,
      artistName: s.artistName,
      title: s.title,
      artistMbid: null,
      recordingMbid: null,
      score: playScore(s.count, max, new Date(s.last), now) * (1 - (HISTORY.skipPenalty * s.skips) / (s.count + s.skips)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, EVIDENCE_LIMIT);
}
