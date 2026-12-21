import { loadEvidence } from '@/db/history';
import { parseCsv } from '@/import/csv';
import { importHistoryFiles } from '@/import/fileImport';
import { parseAppleMusicCsv, parseYouTubeMusicHistory } from '@/import/otherFiles';

import { openMigratedDb } from '../helpers/testDb';

const NOW = new Date('2026-12-01T00:00:00Z');

test('parseCsv：引用符・"" ・改行入りの値・CRLF・BOM・空行を扱う', () => {
  const text = '﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n"line1\nline2",z\n';
  expect(parseCsv(text)).toEqual([
    ['a', 'b'],
    ['x, y', 'say "hi"'],
    ['line1\nline2', 'z'],
  ]);
});

describe('parseAppleMusicCsv', () => {
  test('Daily Tracks：再生回数とスキップ回数のぶんだけ展開し、最初の " - " でアーティストと曲名を分ける', () => {
    const csv = [
      'Country,Track Identifier,Date Played,Hours,Play Duration Milliseconds,Source Type,Play Count,Skip Count,Track Description',
      'JP,1,20261120,21,600000,IPHONE,2,1,星屑ランナー - ミライシグナル - Live',
      'JP,2,壊れた日付,21,600000,IPHONE,1,0,星屑ランナー - 夜明けのサイダー',
    ].join('\n');
    const plays = parseAppleMusicCsv(csv);
    expect(plays).toHaveLength(3);
    expect(plays[0]).toEqual({
      artistName: '星屑ランナー',
      title: 'ミライシグナル - Live',
      playedAt: new Date('2026-11-20T12:00:00Z'),
      skipped: false,
    });
    expect(plays.filter((p) => p.skipped)).toHaveLength(1);
  });

  test('Play Activity：1行1回。End Reason の SKIP と30秒未満はスキップ、アーティスト列がなければ読まない', () => {
    const csv = [
      'Song Name,Artist Name,Event Start Timestamp,End Reason Type,Play Duration Milliseconds',
      'ミライシグナル,星屑ランナー,2026-11-20T12:00:00.000Z,NATURAL_END_OF_TRACK,200000',
      'ミライシグナル,星屑ランナー,2026-11-21T12:00:00.000Z,TRACK_SKIPPED_FORWARDS,100000',
      '夜明けのサイダー,星屑ランナー,2026-11-22T12:00:00.000Z,PLAYBACK_MANUALLY_PAUSED,5000',
    ].join('\n');
    expect(parseAppleMusicCsv(csv).map((p) => p.skipped)).toEqual([false, true, true]);
    expect(parseAppleMusicCsv('Song Name,Event Start Timestamp\nA,2026-11-20T12:00:00Z')).toEqual([]);
  });
});

test('parseYouTubeMusicHistory：YouTube Music の行だけ使い、「Watched」「を視聴しました」「 - Topic」を外す', () => {
  const json = [
    {
      header: 'YouTube Music',
      title: 'Watched ミライシグナル',
      subtitles: [{ name: '星屑ランナー - Topic' }],
      time: '2026-11-20T12:00:00.000Z',
    },
    { header: 'YouTube Music', title: '夜明けのサイダー を視聴しました', subtitles: [{ name: '星屑ランナー' }], time: '2026-11-21T12:00:00Z' },
    { header: 'YouTube', title: 'Watched 猫の動画', subtitles: [{ name: '猫チャンネル' }], time: '2026-11-21T12:00:00Z' },
    { header: 'YouTube Music', title: 'Watched 削除された動画', time: '2026-11-21T12:00:00Z' }, // チャンネルがない
  ];
  expect(parseYouTubeMusicHistory(json).map((p) => [p.artistName, p.title])).toEqual([
    ['星屑ランナー', 'ミライシグナル'],
    ['星屑ランナー', '夜明けのサイダー'],
  ]);
  expect(parseYouTubeMusicHistory({ not: 'array' })).toEqual([]);
});

test('importHistoryFiles：ファイルの種類でサービスを見分け、サービスごとに取り込む', async () => {
  const { db } = await openMigratedDb();
  const apple = 'Date Played,Play Count,Skip Count,Track Description\n20261120,3,0,星屑ランナー - ミライシグナル';
  const youtube = JSON.stringify([
    { header: 'YouTube Music', title: 'Watched 夜明けのサイダー', subtitles: [{ name: '星屑ランナー - Topic' }], time: '2026-11-20T12:00:00Z' },
  ]);
  const r = await importHistoryFiles(
    db,
    [
      { name: 'Apple Music - Play History Daily Tracks.csv', text: apple },
      { name: 'watch-history.json', text: youtube },
      { name: 'other.csv', text: 'foo,bar\n1,2' },
    ],
    NOW,
  );
  expect(r.imported).toEqual([
    { service: 'Apple Music', plays: 3, songs: 1 },
    { service: 'YouTube Music', plays: 1, songs: 1 },
  ]);
  expect(r.skippedFiles).toEqual(['other.csv']);
  const titles = new Set((await loadEvidence(db)).map((e) => e.title));
  expect(titles).toEqual(new Set(['ミライシグナル', '夜明けのサイダー']));
});
