import { chooseArtist, fetchSingles, singleTitles, type LocalArtist, lookupArtist, mapGenres, searchQuery } from '@/adapters/musicbrainz';
import { normalizeForSearch } from '@/catalog/artistSearch';
import { replaceEvidence } from '@/db/history';
import { loadLocalArtists, saveLocalArtist, saveSingles } from '@/db/localArtists';
import { saveArtistSelection } from '@/db/preferences';
import { saveSimilarArtists } from '@/db/similar';
import { catalog } from '@/catalog';
import { addArtistByName, addMissingArtists, refreshLocalCatalog } from '@/import/autoAdd';
import { deriveHistory, type Evidence } from '@/import/history';
import { buildLocalCatalog } from '@/import/localCatalog';
import { indexCatalog } from '@/recommend/score';

import { DUMMY_CATALOG } from '../fixtures/dummyCatalog';
import { openMigratedDb } from '../helpers/testDb';

const track = (artistName: string, title: string, score = 0.9, recordingMbid: string | null = null): Evidence => ({
  kind: 'track',
  artistName,
  title,
  artistMbid: null,
  recordingMbid,
  score,
});
const noWait = async () => {};

/** URL に含まれる文字列ごとに返す JSON を決めた偽の fetch */
function fakeFetch(routes: [string, unknown][]) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(decodeURIComponent(url));
    const hit = routes.find(([k]) => decodeURIComponent(url).includes(k));
    return { ok: !!hit, status: hit ? 200 : 503, json: async () => hit?.[1] } as Response;
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('MusicBrainz の純粋な関数', () => {
  test('chooseArtist：名前・別名の完全一致を優先し、同じなら日本の人', () => {
    const picked = chooseArtist(
      [
        { id: 'us', name: 'Aimyon', country: 'US', score: 100 },
        { id: 'jp', name: 'あいみょん', country: 'JP', score: 90, aliases: [{ name: 'Aimyon' }] },
      ],
      'aimyon',
    );
    expect(picked?.id).toBe('jp');
    expect(chooseArtist([{ id: 'x', name: '別人', score: 80 }], 'だれか')).toBeNull(); // 一致せずスコアも低い
  });

  test('mapGenres：対応表にあるジャンルだけ・最多を1に。日本の人で何もなければ J-POP 0.5', () => {
    expect(mapGenres([{ name: 'Rock', count: 4 }, { name: 'j-pop', count: 2 }, { name: 'shoegaze', count: 9 }], 'JP')).toEqual([
      { name: 'ロック', weight: 1 },
      { name: 'J-POP', weight: 0.5 },
    ]);
    expect(mapGenres([], 'JP')).toEqual([{ name: 'J-POP', weight: 0.5 }]);
    expect(mapGenres(undefined, 'US')).toEqual([]);
  });

  test('searchQuery：検索の記号を空白にする', () => {
    expect(searchQuery('3markets[ ]')).toBe('artist:"3markets" OR alias:"3markets"');
  });

  test('fetchSingles：シングルの題名を返し、リミックスやライブ（secondary-types あり）は除く', async () => {
    const { f, calls } = fakeFetch([
      ['/release-group?', { 'release-groups': [{ title: '曲A', 'secondary-types': [] }, { title: '曲A (Remix)', 'secondary-types': ['Remix'] }, { title: '曲B' }] }],
    ]);
    expect(await fetchSingles('mbX', { fetchFn: f, sleep: noWait })).toEqual(['曲A', '曲B']);
    expect(calls[0]).toContain('artist=mbX');
    expect(calls[0]).toContain('type=single');
  });

  test('singleTitles：同じ日の日本語題名があるローマ字版は除き、別の日の英語題名は残す', () => {
    expect(
      singleTitles([
        { title: '踊り子', 'first-release-date': '2021-11-17' },
        { title: 'odoriko', 'first-release-date': '2021-11-17' },
        { title: 'Tokimeki', 'first-release-date': '2021-09-22' },
        { title: 'benefits' }, // 日付なしは残す
      ]),
    ).toEqual(['踊り子', 'Tokimeki', 'benefits']);
  });

  test('lookupArtist：検索→詳細の2回通信。見つからなければ mbid は null', async () => {
    const { f, calls } = fakeFetch([
      ['/artist/?', { artists: [{ id: 'mb1', name: 'SUPER BEAVER', country: 'JP', score: 100 }] }],
      ['/artist/mb1?inc=genres', { id: 'mb1', name: 'SUPER BEAVER', country: 'JP', genres: [{ name: 'j-rock', count: 3 }] }],
    ]);
    const a = await lookupArtist('super beaver', { fetchFn: f, sleep: noWait });
    expect(a).toEqual({ lookupKey: 'superbeaver', mbid: 'mb1', name: 'SUPER BEAVER', country: 'JP', genres: [{ name: 'ロック', weight: 1 }] });
    expect(calls).toHaveLength(2);

    const { f: empty } = fakeFetch([['/artist/?', { artists: [] }]]);
    expect((await lookupArtist('だれでもない', { fetchFn: empty, sleep: noWait })).mbid).toBeNull();
  });
});

test('lookupArtist：混雑（503）なら待ってやり直し、3回目も駄目なら失敗にする', async () => {
  let n = 0;
  const flaky = (async () => {
    n++;
    if (n === 1) return { ok: false, status: 503, json: async () => ({}) } as Response;
    return { ok: true, status: 200, json: async () => ({ artists: [] }) } as Response;
  }) as unknown as typeof fetch;
  const waits: number[] = [];
  const sleep = async (ms: number) => {
    waits.push(ms);
  };
  expect((await lookupArtist('だれか', { fetchFn: flaky, sleep })).mbid).toBeNull();
  expect(n).toBe(2);
  expect(waits).toContain(5000);

  const down = (async () => ({ ok: false, status: 503, json: async () => ({}) }) as Response) as unknown as typeof fetch;
  await expect(lookupArtist('だれか', { fetchFn: down, sleep: noWait })).rejects.toThrow('503');

  // 画面の前で待たせるときは、やり直しを短くできる（1回だけやり直す＝2回送る）
  let sent = 0;
  const downCounted = (async () => {
    sent++;
    return { ok: false, status: 503, json: async () => ({}) } as Response;
  }) as unknown as typeof fetch;
  await expect(lookupArtist('だれか', { fetchFn: downCounted, sleep: noWait, retryWaitMs: [5000] })).rejects.toThrow('503');
  expect(sent).toBe(2);
});

describe('buildLocalCatalog', () => {
  const beaver: LocalArtist = { lookupKey: 'superbeaver', mbid: 'mb-beaver', name: 'SUPER BEAVER', country: 'JP', genres: [{ name: 'ロック', weight: 1 }, { name: '演歌', weight: 0.5 }] };
  const romaji: LocalArtist = { lookupKey: 'hoshinomirai', mbid: 'a01', name: '星野ミライ', country: 'JP', genres: [] }; // 同梱の a01 の別表記
  const notFound: LocalArtist = { lookupKey: 'だれか', mbid: null, name: 'だれか', country: null, genres: [] };

  test('新しいアーティストと聴いた曲を足し、ジャンルを付ける（足りないジャンルのタグも作る）', () => {
    const { extra } = buildLocalCatalog(DUMMY_CATALOG, [beaver, notFound], [
      track('SUPER BEAVER', '名前を呼ぶよ - Remastered'),
      track('super beaver', '名前を呼ぶよ'), // 同じ曲の表記ゆれは1曲にまとめる
      track('だれか', '曲'), // 見つからなかった人の曲は足さない
    ]);
    expect(extra.artists.map((a) => a.id)).toEqual(['mb-beaver']);
    expect(extra.tracks.map((t) => [t.title, t.artist_ids[0]])).toEqual([['名前を呼ぶよ', 'mb-beaver']]);
    expect(extra.tags.map((t) => t.id)).toEqual(['genre:演歌']); // ロックは同梱にある
    expect(extra.track_tags.map((tt) => tt.tag_id).sort()).toEqual(['genre:ロック', 'genre:演歌']);
    expect(Object.keys(extra.track_features[0]).sort()).toEqual(['recognition', 'track_id']);
  });

  test('別表記は同梱のアーティストにつなぎ、同梱にない曲だけ足す', () => {
    const { extra, aliases } = buildLocalCatalog(DUMMY_CATALOG, [romaji], [
      track('Hoshino Mirai', 'ミライシグナル'), // 同梱にある曲 → 足さない
      track('Hoshino Mirai', '同梱にない曲'),
    ]);
    expect(extra.artists).toEqual([]);
    expect(extra.tracks.map((t) => [t.title, t.artist_ids[0]])).toEqual([['同梱にない曲', 'a01']]);
    expect(extra.track_tags.length).toBeGreaterThan(0); // 星野ミライの同梱曲のジャンルを引き継ぐ

    // 合流後のカタログでは、別表記の履歴も同梱曲に当たる
    const merged = { ...DUMMY_CATALOG, tracks: [...DUMMY_CATALOG.tracks, ...extra.tracks] };
    const h = deriveHistory(indexCatalog(merged), [track('Hoshino Mirai', 'ミライシグナル', 0.8)], aliases);
    expect(h.familiarity.get('t001')).toBe(0.8);
    expect(h.unmatchedArtists).toEqual([]);
  });

  test('シングルを代表曲として足す：両A面は分け、聴いた曲と重ならず、同梱の人の分は足さない', () => {
    const { extra } = buildLocalCatalog(
      DUMMY_CATALOG,
      [
        { ...beaver, singles: ['名前を呼ぶよ', 'ひとりで生きていたならば / 東京流星群', 'アイラヴユー (TV Size Ver.)'] },
        { ...romaji, singles: ['同梱の人のシングル'] },
      ],
      [track('SUPER BEAVER', '名前を呼ぶよ')],
    );
    expect(extra.tracks.map((t) => [t.title, t.popularity])).toEqual([
      ['名前を呼ぶよ', 0.3], // 聴いた曲のほうが先
      ['ひとりで生きていたならば', 0.5],
      ['東京流星群', 0.5],
      ['アイラヴユー', 0.5],
    ]);
  });

  test('合流済みのカタログに対してもう一度作っても、何も増えない', () => {
    const ev = [track('SUPER BEAVER', '名前を呼ぶよ')];
    const { extra } = buildLocalCatalog(DUMMY_CATALOG, [beaver], ev);
    const merged = {
      ...DUMMY_CATALOG,
      artists: [...DUMMY_CATALOG.artists, ...extra.artists],
      tracks: [...DUMMY_CATALOG.tracks, ...extra.tracks],
      tags: [...DUMMY_CATALOG.tags, ...extra.tags],
    };
    const again = buildLocalCatalog(merged, [beaver], ev).extra;
    expect([again.artists, again.tracks, again.tags]).toEqual([[], [], []]);
  });
});

describe('addMissingArtists', () => {
  // 同梱カタログにいない（はずの）架空の名前を使う
  test('よく聴いている順に調べて保存し、調べた名前は調べ直さない。通信に失敗したらそこで止める', async () => {
    const { db } = await openMigratedDb();
    await saveLocalArtist(db, { lookupKey: normalizeForSearch('テスト調査済みバンド'), mbid: null, name: 'テスト調査済みバンド', country: null, genres: [] });
    await replaceEvidence(db, 'spotify_top', [
      track('テスト架空バンドA', '曲', 1),
      track('テスト調査済みバンド', '曲', 0.95),
      track('テスト架空バンドB', '曲', 0.9),
    ]);
    const { f, calls } = fakeFetch([
      ['テスト架空バンドA', { artists: [{ id: 'mbA', name: 'テスト架空バンドA', score: 100 }] }],
      ['/artist/mbA?inc=genres', { id: 'mbA', name: 'テスト架空バンドA', country: 'JP', genres: [] }],
      // B の検索は 503
    ]);

    const result = await addMissingArtists(db, { fetchFn: f, sleep: noWait });

    expect(result.added).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(calls.some((u) => u.includes('テスト調査済みバンド'))).toBe(false);
    const keys = (await loadLocalArtists(db)).map((a) => a.lookupKey).sort();
    expect(keys).toEqual(['テスト架空バンドA', 'テスト調査済みバンド'].map(normalizeForSearch).sort()); // B は失敗したので保存しない
  });
});

test('addMissingArtists：見つけた人のシングルも取って保存する（前に追加した人の分も）', async () => {
  const { db } = await openMigratedDb();
  await saveLocalArtist(db, { lookupKey: 'テスト前からいる人', mbid: 'mbOld', name: 'テスト前からいる人', country: 'JP', genres: [] });
  await replaceEvidence(db, 'spotify_top', [track('テスト架空バンドC', '曲', 1)]);
  const { f } = fakeFetch([
    ['テスト架空バンドC', { artists: [{ id: 'mbC', name: 'テスト架空バンドC', score: 100 }] }],
    ['/artist/mbC?inc=genres', { id: 'mbC', name: 'テスト架空バンドC', country: 'JP', genres: [] }],
    ['artist=mbC', { 'release-groups': [{ title: 'Cのシングル' }] }],
    ['artist=mbOld', { 'release-groups': [] }],
  ]);
  expect(await addMissingArtists(db, { fetchFn: f, sleep: noWait })).toEqual({ added: 1, errors: [] });
  const singles = Object.fromEntries((await loadLocalArtists(db)).map((a) => [a.mbid, a.singles]));
  expect(singles).toEqual({ mbC: ['Cのシングル'], mbOld: [] }); // 0件も「取った」として残し、取り直さない
});

test('addArtistByName：見つかればシングルも保存。見つからなければ何も残さない（綴りを直して試せるように）', async () => {
  const { db } = await openMigratedDb();
  const { f } = fakeFetch([
    ['テスト手動バンド', { artists: [{ id: 'mbM', name: 'テスト手動バンド', score: 100 }] }],
    ['/artist/mbM?inc=genres', { id: 'mbM', name: 'テスト手動バンド', country: 'JP', genres: [] }],
    ['artist=mbM', { 'release-groups': [{ title: '手動のシングル' }] }],
    ['だれもいない', { artists: [] }],
  ]);
  expect((await addArtistByName(db, 'テスト手動バンド', { fetchFn: f, sleep: noWait })).mbid).toBe('mbM');
  expect((await addArtistByName(db, 'だれもいない', { fetchFn: f, sleep: noWait })).mbid).toBeNull();
  expect((await loadLocalArtists(db)).map((a) => [a.mbid, a.singles])).toEqual([['mbM', ['手動のシングル']]]);
});

test('refreshLocalCatalog：あとから取ったシングルも、アプリを開き直さずにカタログに出る', async () => {
  const { db } = await openMigratedDb();
  await saveLocalArtist(db, { lookupKey: 'テスト後追い', mbid: 'mbLater', name: 'テスト後追い', country: 'JP', genres: [] });
  await refreshLocalCatalog(db); // この時点ではシングルなし → アーティストだけ合流
  expect(catalog.artists.some((a) => a.id === 'mbLater')).toBe(true);
  await saveSingles(db, 'mbLater', ['後から来た曲']);
  await refreshLocalCatalog(db);
  expect(catalog.tracks.some((t) => t.artist_ids[0] === 'mbLater' && t.title === '後から来た曲')).toBe(true);
});

test('addMissingArtists：似たアーティストと同じ表記の人がもう保存されていれば、調べ直さない（履歴の名前の対応を上書きしない）', async () => {
  const { db } = await openMigratedDb();
  await saveArtistSelection(db, ['00000000-0000-4000-8000-00000000aaaa']);
  await saveSimilarArtists(db, '00000000-0000-4000-8000-00000000aaaa', [{ mbid: '00000000-0000-4000-8000-00000000bbbb', name: 'テスト似た人', score: 1 }], new Date());
  await saveLocalArtist(db, { lookupKey: normalizeForSearch('テスト似た人'), mbid: 'テスト別の-id', name: 'テスト似た人', country: null, genres: [] });
  const { f, calls } = fakeFetch([]);
  await addMissingArtists(db, { fetchFn: f, sleep: noWait });
  expect(calls.filter((u) => u.includes('00000000-0000-4000-8000-00000000bbbb'))).toEqual([]);
  expect((await loadLocalArtists(db)).find((a) => a.lookupKey === normalizeForSearch('テスト似た人'))?.mbid).toBe('テスト別の-id');
});

test('refreshLocalCatalog：前の版の ID（録音の MBID）で残っている記録を、新しい ID に1回だけ付け替える', async () => {
  const { raw, db } = await openMigratedDb();
  await saveLocalArtist(db, { lookupKey: normalizeForSearch('テスト付け替え'), mbid: 'mbMove', name: 'テスト付け替え', country: 'JP', genres: [] });
  await replaceEvidence(db, 'listenbrainz', [track('テスト付け替え', '移る曲', 0.9, 'rec-old')]);
  raw.exec(`
    INSERT INTO user_track_states (track_id, familiarity) VALUES ('rec-old', 1);
    INSERT INTO sung_log (track_id, key_shift) VALUES ('rec-old', 0);
  `);
  await refreshLocalCatalog(db);
  const newId = `local:mbMove:${normalizeForSearch('移る曲')}`;
  expect(raw.prepare('SELECT track_id FROM user_track_states').all()).toEqual([{ track_id: newId }]);
  expect(raw.prepare('SELECT track_id FROM sung_log').all()).toEqual([{ track_id: newId }]);

  raw.exec("INSERT INTO user_track_states (track_id, familiarity) VALUES ('rec-old', 0.75)"); // 2回目は付け替えない
  await refreshLocalCatalog(db);
  expect(raw.prepare("SELECT COUNT(*) AS n FROM user_track_states WHERE track_id = 'rec-old'").get()).toEqual({ n: 1 });
});
