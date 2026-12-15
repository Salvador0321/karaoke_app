import { loadEvidence, replaceEvidence } from '@/db/history';
import { importHistoryFiles } from '@/import/fileImport';
import { filePlaysToEvidence, parseSpotifyHistory } from '@/import/spotifyFile';

import { openMigratedDb } from '../helpers/testDb';

const NOW = new Date('2026-12-01T00:00:00Z');

// 通常の履歴（StreamingHistory_music_0.json）の形
const basic = [
  { endTime: '2026-11-30 12:34', artistName: 'A', trackName: '曲1', msPlayed: 200000 },
  { endTime: '2026-11-29 08:00', artistName: 'A', trackName: '曲1', msPlayed: 5000 }, // 30秒未満 → スキップ
  { endTime: '2026-11-28 08:00', artistName: 'B', trackName: '曲2', msPlayed: 180000 },
];

// 拡張版（Streaming_History_Audio_2026_0.json）の形。関係ない項目も入っている
const extended = [
  {
    ts: '2026-11-30T10:00:00Z',
    platform: 'iOS',
    ms_played: 240000,
    conn_country: 'JP',
    ip_addr: '192.0.2.1',
    master_metadata_track_name: '曲3',
    master_metadata_album_artist_name: 'C',
    skipped: false,
  },
  { ts: '2026-11-30T11:00:00Z', ms_played: 100000, master_metadata_track_name: '曲3', master_metadata_album_artist_name: 'C', skipped: true },
  { ts: '2026-11-30T12:00:00Z', ms_played: 600000, master_metadata_track_name: null, episode_name: 'ポッドキャスト' },
];

describe('parseSpotifyHistory', () => {
  test('通常の履歴：endTime は UTC、30秒未満はスキップ', () => {
    const plays = parseSpotifyHistory(basic);
    expect(plays).toHaveLength(3);
    expect(plays[0]).toEqual({ artistName: 'A', title: '曲1', playedAt: new Date('2026-11-30T12:34:00Z'), skipped: false });
    expect(plays[1].skipped).toBe(true);
  });

  test('拡張版：曲名とアーティストだけ取り出し、skipped も見る。ポッドキャストは除く', () => {
    const plays = parseSpotifyHistory(extended);
    expect(plays).toEqual([
      { artistName: 'C', title: '曲3', playedAt: new Date('2026-11-30T10:00:00Z'), skipped: false },
      { artistName: 'C', title: '曲3', playedAt: new Date('2026-11-30T11:00:00Z'), skipped: true },
    ]);
  });

  test('再生履歴でないもの・壊れた行は空・読み飛ばし', () => {
    expect(parseSpotifyHistory({ username: 'me' })).toEqual([]); // Userdata.json のようなオブジェクト
    expect(parseSpotifyHistory([{ podcastName: 'P', episodeName: 'E', endTime: '2026-11-30 12:34' }])).toEqual([]);
    expect(parseSpotifyHistory([null, 1, { endTime: 'こわれた日時', artistName: 'A', trackName: 'x', msPlayed: 999999 }])).toEqual([]);
  });
});

test('filePlaysToEvidence：曲ごとにまとめ、よく聴いた曲ほど高く、スキップが多いと下がる。スキップだけの曲は入れない', () => {
  const plays = [
    ...Array.from({ length: 10 }, () => ({ artistName: 'A', title: 'よく聴く', playedAt: NOW, skipped: false })),
    { artistName: 'B', title: 'たまに', playedAt: NOW, skipped: false },
    { artistName: 'C', title: 'スキップ多め', playedAt: NOW, skipped: false },
    { artistName: 'C', title: 'スキップ多め', playedAt: NOW, skipped: true },
    { artistName: 'D', title: 'スキップだけ', playedAt: NOW, skipped: true },
  ];
  const ev = filePlaysToEvidence(plays, NOW);
  const score = (t: string) => ev.find((e) => e.title === t)?.score;
  expect(score('よく聴く')).toBeCloseTo(1);
  expect(score('たまに')!).toBeLessThan(1);
  expect(score('スキップ多め')!).toBeCloseTo(score('たまに')! * 0.75); // 半分スキップ → 0.5 × 0.5 = 25% 減
  expect(score('スキップだけ')).toBeUndefined();
  expect(ev[0].title).toBe('よく聴く'); // 点の高い順
});

test('importHistoryFiles：Spotify の複数ファイルをまとめて取り込み、前回分を置き換え、関係ないファイルは名前を返す', async () => {
  const { db } = await openMigratedDb();
  await replaceEvidence(db, 'spotify_file', [{ kind: 'track', artistName: '古い', title: '前回', artistMbid: null, recordingMbid: null, score: 1 }]);

  const r = await importHistoryFiles(
    db,
    [
      { name: 'StreamingHistory_music_0.json', text: JSON.stringify(basic) },
      { name: 'Streaming_History_Audio_2026_0.json', text: JSON.stringify(extended) },
      { name: 'Userdata.json', text: '{"username":"me"}' },
      { name: 'ReadMeFirst.pdf', text: '%PDF-1.4' },
    ],
    NOW,
  );

  expect(r).toEqual({ imported: [{ service: 'Spotify', plays: 5, songs: 3 }], skippedFiles: ['Userdata.json', 'ReadMeFirst.pdf'] });
  const titles = (await loadEvidence(db)).map((e) => e.title).sort();
  expect(titles).toEqual(['曲1', '曲2', '曲3']);
});

test('importHistoryFiles：再生履歴が1件もなければ前回分を消さない', async () => {
  const { db } = await openMigratedDb();
  await replaceEvidence(db, 'spotify_file', [{ kind: 'track', artistName: '古い', title: '前回', artistMbid: null, recordingMbid: null, score: 1 }]);
  const r = await importHistoryFiles(db, [{ name: 'Userdata.json', text: '{}' }], NOW);
  expect(r.imported).toEqual([]);
  expect((await loadEvidence(db)).map((e) => e.title)).toEqual(['前回']);
});

test('importHistoryFiles：同じ再生が2つのファイルにあっても1回と数える', async () => {
  const { db } = await openMigratedDb();
  const file = { name: 'StreamingHistory_music_0.json', text: JSON.stringify(basic) };
  const r = await importHistoryFiles(db, [file, { ...file, name: 'コピー.json' }], NOW);
  expect(r.imported).toEqual([{ service: 'Spotify', plays: 3, songs: 2 }]);
});

test('importHistoryFiles：1つのファイルの中の同じ時刻の再生は本当の再生なので残す', async () => {
  const { db } = await openMigratedDb();
  const twice = [basic[0], basic[0]];
  const file = { name: 'StreamingHistory_music_0.json', text: JSON.stringify(twice) };
  const r = await importHistoryFiles(db, [file, { ...file, name: 'コピー.json' }], NOW);
  expect(r.imported[0].plays).toBe(2); // 1（消しすぎ）でも 4（二重）でもない
});
