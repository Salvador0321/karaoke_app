import { DUMMY_CATALOG as catalog } from '../fixtures/dummyCatalog';
import { recommend } from '@/recommend/recommend';
import { cosineSimilarity, indexCatalog, isRangeEstimated, scoreTrack } from '@/recommend/score';
import { WEIGHTS } from '@/recommend/weights';

import { CATALOG, NOW, user } from './fixtures';

const index = indexCatalog(CATALOG);
const opts = { sceneTagId: null, now: NOW };
const track = (id: string) => CATALOG.tracks.find((t) => t.id === id)!;
const ids = (recs: { role: string; track: { id: string } }[]) => recs.map((r) => `${r.role}:${r.track.id}`);

describe('cosineSimilarity', () => {
  test('同じ向きなら 1、重ならなければ 0、空なら 0', () => {
    expect(cosineSimilarity(new Map([['x', 1]]), new Map([['x', 0.5]]))).toBeCloseTo(1);
    expect(cosineSimilarity(new Map([['x', 1]]), new Map([['y', 1]]))).toBe(0);
    expect(cosineSimilarity(new Map(), new Map([['y', 1]]))).toBe(0);
  });
});

describe('scoreTrack', () => {
  test('各要素に重みを掛けた合計になる', () => {
    const s = scoreTrack(index, track('k1'), user(), opts);
    // k1：歌える(1)、好きなアーティスト(1)＋ロック一致(1)、難易度0.5、認知度0.5
    expect(s.breakdown).toMatchObject({ familiarity: 1, taste: 1, singability: 0.5, scene: 0, recognition: 0.5 });
    expect(s.score).toBeCloseTo(WEIGHTS.familiarity + WEIGHTS.taste + WEIGHTS.singability * 0.5 + WEIGHTS.recognition * 0.5);
  });

  test('ユーザーが答えていない種類のタグ（scene）で好みの類似度が薄まらない', () => {
    const s = scoreTrack(index, track('k3'), user({ artistWeights: new Map(), tagWeights: new Map([['genre:pop', 1]]) }), opts);
    expect(s.breakdown.taste).toBeCloseTo(0.5); // pop が完全一致（0.5 × 1）。scene:friends は比較に入れない
  });

  test('場面を指定すると、その場面タグを持つ曲に点が入る', () => {
    const withScene = scoreTrack(index, track('k3'), user(), { ...opts, sceneTagId: 'scene:friends' });
    const without = scoreTrack(index, track('k3'), user(), opts);
    expect(withScene.breakdown.scene).toBe(1);
    expect(withScene.score - without.score).toBeCloseTo(WEIGHTS.scene);
  });

  test('場面の理由文', () => {
    const hard = { ...index, featuresByTrack: new Map(index.featuresByTrack) };
    hard.featuresByTrack.set('k3', { ...index.featuresByTrack.get('k3')!, difficulty: 1 }); // 歌いやすさの寄与を消す
    const s = scoreTrack(hard, track('k3'), user(), { ...opts, sceneTagId: 'scene:friends' });
    expect(s.reasons).toEqual(['よく知っている曲', '友達向けの定番']);
  });

  test('昨日歌った曲は減点、15日前なら減点なし', () => {
    const yesterday = new Date(NOW.getTime() - 24 * 3600 * 1000);
    const longAgo = new Date(NOW.getTime() - 15 * 24 * 3600 * 1000);
    expect(scoreTrack(index, track('k1'), user({ lastSungAt: new Map([['k1', yesterday]]) }), opts).breakdown.repeatPenalty).toBeGreaterThan(15);
    expect(scoreTrack(index, track('k1'), user({ lastSungAt: new Map([['k1', longAgo]]) }), opts).breakdown.repeatPenalty).toBe(0);
  });

  test('理由は寄与の大きい順に最大2つ', () => {
    expect(scoreTrack(index, track('k1'), user(), opts).reasons).toEqual(['歌えると回答', '好きなアーティスト1の曲']);
  });

  test('知らない曲でアーティストが違えば、ジャンルを理由にする', () => {
    expect(scoreTrack(index, track('u1'), user(), opts).reasons[0]).toBe('難易度が低めで歌いやすい');
    expect(scoreTrack(index, track('u1'), user(), opts).reasons).toContain('好きなロックの曲');
  });
});

describe('音域を使った歌いやすさ', () => {
  // フィクスチャの曲は C3〜A4、よくいる音域 E3〜F4（中心 58.5）
  test('音域が合えば原キーで singability が高く、理由に「原キーで音域内」が出る', () => {
    // 好みの寄与を消して、理由の2つ目に歌いやすさが入るようにする。本人の中心 58.5 は曲と同じ
    const u = user({ vocal: { low: 46, high: 71 }, artistWeights: new Map(), tagWeights: new Map() });
    const s = scoreTrack(index, track('k1'), u, opts);
    expect(s.key).toMatchObject({ shift: 0, outOfRange: 0 });
    expect(s.breakdown.singability).toBe(1);
    expect(s.reasons).toContain('原キーで音域内');
  });

  test('本人の音域が2半音低ければ キー−2 を提案する', () => {
    const s = scoreTrack(index, track('k1'), user({ vocal: { low: 44, high: 69 } }), opts);
    expect(s.key).toMatchObject({ shift: -2, outOfRange: 0 });
    expect(s.breakdown.singability).toBeGreaterThan(0.9);
  });

  test('音域が大きく合わないと singability が下がる', () => {
    const narrowHigh = scoreTrack(index, track('k1'), user({ vocal: { low: 66, high: 76 } }), opts);
    expect(narrowHigh.breakdown.singability).toBeLessThan(0.3);
  });

  test('音域が未入力なら key は null で、難易度で代用する', () => {
    const s = scoreTrack(index, track('k1'), user(), opts);
    expect(s.key).toBeNull();
    expect(s.breakdown.singability).toBe(0.5);
  });

  test('曲に音域データがなければ、音域を入力していても key は null', () => {
    expect(scoreTrack(index, track('u2'), user({ vocal: { low: 48, high: 67 } }), opts).key).toBeNull();
  });
});

describe('isRangeEstimated', () => {
  test('音域がない・confidence が低い・特徴量がない なら推定', () => {
    const f = CATALOG.track_features;
    expect(isRangeEstimated(f[0])).toBe(false);
    expect(isRangeEstimated(f[4])).toBe(true); // 音域なし
    expect(isRangeEstimated({ ...f[0], confidence: 0.3 })).toBe(true);
    expect(isRangeEstimated(undefined)).toBe(true);
  });
});

describe('recommend', () => {
  test('本命＝知っている曲の最高点、安全枠＝知っている曲（別アーティストを先に）、発見枠＝知らない曲', () => {
    // 候補は4曲なので4枠だけ埋まる。2つ目の安全枠は、別アーティストの知っている曲がないので同じアーティストの k2
    expect(ids(recommend(index, user(), opts))).toEqual(['main:k1', 'safe:k3', 'safe:k2', 'discovery:u1']);
  });

  test('exclude の曲は選ばない。除くと枠が埋まらないなら除かずに選ぶ', () => {
    const recs = recommend(index, user({ tagWeights: new Map([['genre:rock', 1], ['genre:pop', 1]]) }), { ...opts, exclude: new Set(['k1']) });
    // 候補5曲から1曲除くと4曲で5枠に足りないので、除かずに選ぶ
    expect(recs.map((r) => r.track.id)).toContain('k1');

    const real = indexCatalog(catalog);
    const u = user({ tagWeights: new Map([['genre:J-POP', 1]]), familiarity: new Map() });
    const first = recommend(real, u, opts).map((r) => r.track.id);
    const next = recommend(real, u, { ...opts, exclude: new Set(first) }).map((r) => r.track.id);
    expect(next).toHaveLength(5);
    expect(next.filter((id) => first.includes(id))).toEqual([]);
  });

  test('本命を最近歌っていたら、別の曲が本命になる', () => {
    const yesterday = new Date(NOW.getTime() - 24 * 3600 * 1000);
    const recs = recommend(index, user({ lastSungAt: new Map([['k1', yesterday]]) }), opts);
    expect(recs[0].track.id).toBe('k2');
  });

  test('知っている曲がなくても3曲出す', () => {
    const recs = recommend(index, user({ familiarity: new Map() }), opts);
    expect(recs).toHaveLength(3);
    expect(new Set(recs.map((r) => r.track.id)).size).toBe(3);
  });

  test('音域データのない曲には「音域は推定」が付く', () => {
    // u2 だけが知らない曲になるようにし、ポップも好きにして u2 を候補に入れる
    const u = user({
      tagWeights: new Map([['genre:rock', 1], ['genre:pop', 1]]),
      familiarity: new Map([['k1', 1], ['k2', 0.75], ['k3', 0.75], ['u1', 0.75]]),
    });
    const discovery = recommend(index, u, opts).find((r) => r.role === 'discovery')!;
    expect(discovery.track.id).toBe('u2');
    expect(discovery.rangeEstimated).toBe(true);
  });

  test('固定カタログでも、5曲が別々で、本命と安全枠のアーティストが違う', () => {
    const real = indexCatalog(catalog);
    const recs = recommend(
      real,
      user({
        artistWeights: new Map([['a02', 1]]),
        tagWeights: new Map([['genre:ロック', 1]]),
        familiarity: new Map([['t002', 1], ['t010', 0.75], ['t007', 0.75]]),
      }),
      opts,
    );
    expect(recs.map((r) => r.role)).toEqual(['main', 'safe', 'safe', 'discovery', 'discovery']);
    expect(new Set(recs.map((r) => r.track.id)).size).toBe(5);
    expect(recs[1].track.artist_ids).not.toContain(recs[0].track.artist_ids[0]);
    expect(recs[3].breakdown.familiarity).toBe(0);
  });
});
