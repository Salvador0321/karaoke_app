// Apple Music と YouTube Music の履歴ファイルを読む。どちらも公式の仕様書がないので、実物の形に合わせている。
// 形が合わなければ空の配列を返す（呼び出し側で「再生履歴ではないファイル」として扱う）。
import { parseCsv } from './csv';
import type { FilePlay } from './spotifyFile';

const MAX_EXPANDED_PER_ROW = 1000; // 1日分の再生回数として明らかにおかしい値は切り詰める（壊れたファイル対策）

/** 見出し行から、候補の名前のどれかに一致する列の番号を探す（大文字小文字は無視） */
function column(header: string[], ...names: string[]): number {
  const lower = header.map((h) => h.trim().toLowerCase());
  for (const n of names) {
    const i = lower.indexOf(n.toLowerCase());
    if (i >= 0) return i;
  }
  return -1;
}

const int = (v: string | undefined) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_EXPANDED_PER_ROW) : 0;
};

/**
 * Apple Music（privacy.apple.com から届く CSV）。2つの形に対応する：
 * - 「Apple Music - Play History Daily Tracks.csv」：1日・1曲ごとに Track Description（"アーティスト - 曲名"）、Date Played（YYYYMMDD）、
 *   Play Count、Skip Count
 * - 「Apple Music Play Activity.csv」：1回の再生ごとに Song Name、Artist Name、Event Start Timestamp、End Reason Type
 *   （アーティストの列がない版もあり、その場合は曲を特定できないので読まない）
 */
export function parseAppleMusicCsv(text: string): FilePlay[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const plays: FilePlay[] = [];

  const desc = column(header, 'Track Description');
  const date = column(header, 'Date Played');
  if (desc >= 0 && date >= 0) {
    const playCount = column(header, 'Play Count');
    const skipCount = column(header, 'Skip Count');
    for (const r of rows) {
      const m = /^(.+?) - (.+)$/.exec(r[desc] ?? ''); // 最初の " - " で分ける（アーティスト名に " - " があると曲名側にずれる）
      const d = /^(\d{4})(\d{2})(\d{2})$/.exec(r[date] ?? '');
      if (!m || !d) continue;
      const playedAt = new Date(`${d[1]}-${d[2]}-${d[3]}T12:00:00Z`); // 日付だけなので昼にしておく
      const base = { artistName: m[1].trim(), title: m[2].trim(), playedAt };
      for (let i = 0; i < int(r[playCount]); i++) plays.push({ ...base, skipped: false });
      for (let i = 0; i < int(r[skipCount]); i++) plays.push({ ...base, skipped: true });
    }
    return plays;
  }

  const song = column(header, 'Song Name');
  const artist = column(header, 'Artist Name', 'Container Artist Name');
  const start = column(header, 'Event Start Timestamp', 'Event Timestamp');
  if (song < 0 || artist < 0 || start < 0) return [];
  const endReason = column(header, 'End Reason Type');
  const duration = column(header, 'Play Duration Milliseconds');
  for (const r of rows) {
    const title = r[song]?.trim();
    const artistName = r[artist]?.trim();
    const playedAt = new Date(r[start] ?? '');
    if (!title || !artistName || !/^\d{4}-\d{2}-\d{2}T/.test(r[start] ?? '') || Number.isNaN(playedAt.getTime())) continue;
    const ms = Number(r[duration]);
    const skipped = /SKIP/i.test(r[endReason] ?? '') || (Number.isFinite(ms) && ms > 0 && ms < 30_000);
    plays.push({ artistName, title, playedAt, skipped });
  }
  return plays;
}

/**
 * YouTube Music（Google Takeout の watch-history.json）。YouTube（動画）の履歴も混ざっているので header が "YouTube Music" のものだけ使う。
 * - title は「Watched 曲名」（英語）や「曲名 を視聴しました」（日本語）の形なので、前後を外す
 * - アーティストは subtitles[0].name。自動で作られるチャンネルは「アーティスト名 - Topic」なので「 - Topic」を外す
 * - スキップの記録はないので、全部を1回の再生として数える
 */
export function parseYouTubeMusicHistory(json: unknown): FilePlay[] {
  if (!Array.isArray(json)) return [];
  const plays: FilePlay[] = [];
  for (const row of json) {
    if (typeof row !== 'object' || row === null) continue;
    const r = row as Record<string, unknown>;
    if (r.header !== 'YouTube Music' || typeof r.title !== 'string' || typeof r.time !== 'string') continue;
    const subtitles = Array.isArray(r.subtitles) ? (r.subtitles as { name?: unknown }[]) : [];
    const channel = typeof subtitles[0]?.name === 'string' ? subtitles[0].name : '';
    const artistName = channel.replace(/\s+-\s+Topic$/, '').trim();
    const title = r.title
      .replace(/^Watched\s+/, '')
      .replace(/\s*を視聴しました$/, '')
      .trim();
    const playedAt = new Date(r.time);
    if (!artistName || !title || !/^\d{4}-\d{2}-\d{2}T/.test(r.time) || Number.isNaN(playedAt.getTime())) continue;
    plays.push({ artistName, title, playedAt, skipped: false });
  }
  return plays;
}
