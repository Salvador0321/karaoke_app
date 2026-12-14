import { cleanTitle, deriveHistory, type Evidence, playScore, rankScore, withHistory } from '@/import/history';
import { indexCatalog } from '@/recommend/score';
import type { UserSignals } from '@/types/recommend';

import { DUMMY_CATALOG } from '../fixtures/dummyCatalog';

const INDEX = indexCatalog(DUMMY_CATALOG);
const NOW = new Date('2026-12-01T00:00:00Z');

const track = (artistName: string, title: string, score: number, ids: Partial<Evidence> = {}): Evidence => ({
  kind: 'track',
  artistName,
  title,
  artistMbid: null,
  recordingMbid: null,
  score,
  ...ids,
});

describe('playScore', () => {
  test('1回でも 0.6 以上、最多の曲で 1、半減期（180日）で半分', () => {
    expect(playScore(1, 100, null, NOW)).toBeGreaterThanOrEqual(0.6);
    expect(playScore(100, 100, null, NOW)).toBeCloseTo(1);
    expect(playScore(100, 100, new Date('2026-06-04T00:00:00Z'), NOW)).toBeCloseTo(0.5);
    expect(playScore(0, 100, null, NOW)).toBe(0);
  });

  test('rankScore：1位は 1、最下位は 0.75', () => {
    expect(rankScore(0, 50)).toBe(1);
    expect(rankScore(49, 50)).toBeCloseTo(0.75);
    expect(rankScore(0, 1)).toBe(1);
  });
});

test('cleanTitle：版の表記を外すが、普通の括弧は残す', () => {
  expect(cleanTitle('夜明けのサイダー - Remastered 2021')).toBe('夜明けのサイダー');
  expect(cleanTitle('ミライシグナル (feat. Lumen)')).toBe('ミライシグナル');
  expect(cleanTitle('ミライシグナル (TV Size Ver.)')).toBe('ミライシグナル');
  expect(cleanTitle('Love (Forever)')).toBe('Love (Forever)');
  // YouTube の動画タイトルによくある飾り
  expect(cleanTitle('【MV】ミライシグナル')).toBe('ミライシグナル');
  expect(cleanTitle('ミライシグナル (Official Music Video)')).toBe('ミライシグナル');
  expect(cleanTitle('ミライシグナル [Lyric Video]')).toBe('ミライシグナル');
});

describe('deriveHistory', () => {
  test('曲名の表記ゆれ・ひらがな/カタカナ・MBID で突き合わせる', () => {
    const h = deriveHistory(INDEX, [
      track('星野ミライ', 'ミライシグナル (feat. 誰か)', 0.9),
      track('ぶるーさいだー', '夜明けのサイダー - Remastered', 0.8), // ひらがなでもカタログのカタカナに当たる
      track('Unknown Name', 'Unknown Title', 0.7, { recordingMbid: 't003' }), // MBID が一致すれば名前は見ない
    ]);
    expect(Object.fromEntries(h.familiarity)).toEqual({ t001: 0.9, t002: 0.8, t003: 0.7 });
    expect(h.artistWeights.get('a01')).toBeCloseTo(0.72); // 曲の点 × 0.8
    expect(h.artistWeights.get('a03')).toBeCloseTo(0.56); // MBID で当たった曲のアーティスト
  });

  test('曲がカタログになくてもアーティストがいれば好みにし、いなければ「カタログにいない」に出す', () => {
    const h = deriveHistory(INDEX, [
      track('月島ハルカ', 'カタログにない曲', 1),
      track('誰も知らないバンド', '曲A', 0.5),
      track('誰も知らないバンド', '曲B', 0.5),
      track('もっと知らない人', '曲C', 0.6),
      { kind: 'artist', artistName: 'Kaito Rain', title: '', artistMbid: null, recordingMbid: null, score: 0.9 },
    ]);
    expect(h.familiarity.size).toBe(0);
    expect(h.artistWeights.get('a04')).toBeCloseTo(0.8);
    expect(h.artistWeights.get('a03')).toBe(0.9);
    expect(h.unmatchedArtists).toEqual(['誰も知らないバンド', 'もっと知らない人']); // 合計点の多い順
  });

  test('ジャンルの好みは聴いているアーティストのジャンルから作り、最大を 1 にする', () => {
    const h = deriveHistory(INDEX, [track('ブルーサイダー', '夜明けのサイダー', 1)]); // ロック 1・J-POP 0.6
    expect(h.tagWeights.get('genre:ロック')).toBeCloseTo(1);
    expect(h.tagWeights.get('genre:J-POP')).toBeLessThan(1);
    expect([...h.tagWeights.keys()].every((id) => id.startsWith('genre:'))).toBe(true);
  });
});

test('withHistory：回答と履歴を合わせ、同じものは大きいほう', () => {
  const user: UserSignals = {
    artistWeights: new Map([['a01', 1]]),
    tagWeights: new Map(),
    familiarity: new Map([['t001', 0.75]]),
    feedback: new Map(),
    lastSungAt: new Map(),
  };
  const merged = withHistory(user, {
    familiarity: new Map([['t001', 0.9], ['t002', 0.6]]),
    artistWeights: new Map([['a01', 0.5]]),
    tagWeights: new Map([['genre:ロック', 1]]),
    unmatchedArtists: [],
  });
  expect(Object.fromEntries(merged.familiarity)).toEqual({ t001: 0.9, t002: 0.6 });
  expect(merged.artistWeights.get('a01')).toBe(1);
  expect(merged.tagWeights.get('genre:ロック')).toBe(1);
});

test('deriveHistory：題名がそのまま同じ曲を、「(Remastered)」付きの曲より優先する', () => {
  const artist = DUMMY_CATALOG.artists[0].id;
  const t = (id: string, title: string) => ({ ...DUMMY_CATALOG.tracks[0], id, title, normalized_title: title, artist_ids: [artist] });
  // 「(Remastered)」付きが先に並んでいても、「題名X」は「題名X」に当たる
  const catalog = { ...DUMMY_CATALOG, tracks: [t('remaster', '題名X (Remastered 2020)'), t('plain', '題名X')], track_tags: [] };
  const h = deriveHistory(indexCatalog(catalog), [track(DUMMY_CATALOG.artists[0].name, '題名X', 1)]);
  expect([...h.familiarity.keys()]).toEqual(['plain']);
});
