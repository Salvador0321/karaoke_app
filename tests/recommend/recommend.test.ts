import { DUMMY_CATALOG as catalog } from '../fixtures/dummyCatalog';
import { collectCandidates, recommend } from '@/recommend/recommend';
import { cosineSimilarity, indexCatalog, scoreTrack } from '@/recommend/score';
import { FEEDBACK_NEUTRAL, RESULT_SCORE, THEME_KEYWORD, WEIGHTS } from '@/recommend/weights';

import { CATALOG, NOW, user } from './fixtures';

const index = indexCatalog(CATALOG);
const opts = { scene: null, now: NOW };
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
    // k1：歌える(1)、好きなアーティスト(1)＋ロック一致(1)、認知度0.5、まだ歌っていないので feedback は中立
    expect(s.breakdown).toMatchObject({ familiarity: 1, taste: 1, scene: 0, recognition: 0.5, feedback: FEEDBACK_NEUTRAL });
    expect(s.score).toBeCloseTo(WEIGHTS.familiarity + WEIGHTS.taste + WEIGHTS.recognition * 0.5 + WEIGHTS.feedback * FEEDBACK_NEUTRAL);
  });

  test('ユーザーが答えていない種類のタグ（scene）で好みの類似度が薄まらない', () => {
    const s = scoreTrack(index, track('k3'), user({ artistWeights: new Map(), tagWeights: new Map([['genre:pop', 1]]) }), opts);
    expect(s.breakdown.taste).toBeCloseTo(0.5); // pop が完全一致（0.5 × 1）。scene:friends は比較に入れない
  });

  test('友達と：認知度がそのまま場面の点になる', () => {
    const withScene = scoreTrack(index, track('k3'), user(), { ...opts, scene: 'friends' });
    const without = scoreTrack(index, track('k3'), user(), opts);
    expect(withScene.breakdown.scene).toBe(0.5);
    expect(withScene.score - without.score).toBeCloseTo(WEIGHTS.scene * 0.5);
    expect(withScene.reasons).toEqual(['よく知っている曲', '誰とでも盛り上がる定番']);
  });

  test('盛り上げたい：ロックの曲には点が入り、ポップには入らない', () => {
    const hype = { ...opts, scene: 'hype' as const }; // as const で 'hype' という決まった文字列の型にする
    expect(scoreTrack(index, track('k1'), user(), hype).breakdown.scene).toBeCloseTo(0.75); // ロック1 ×（0.5 + 0.5 × 認知度0.5）
    expect(scoreTrack(index, track('k3'), user(), hype).breakdown.scene).toBe(0);
  });

  test('職場・年上と：古い定番ほど点が高い', () => {
    const work = { ...opts, scene: 'work' as const };
    const k1Old = { ...track('k1'), release_year: 2000 };
    expect(scoreTrack(index, k1Old, user(), work).breakdown.scene).toBeCloseTo(0.5); // 古さ1 × 認知度0.5
    expect(scoreTrack(index, track('k1'), user(), work).breakdown.scene).toBeLessThan(0.5); // 2020年
  });

  test('一人で（練習）：うまく歌えた曲は0、知っている曲が一番上、知らない曲はその間', () => {
    const solo = { ...opts, scene: 'solo' as const };
    // k1 は歌って「まあまあ」以上、k2 は知っている、u1 は知らない
    const u = user({ familiarity: new Map([['k1', 1], ['k2', 0.75]]), feedback: new Map([['k1', 0.6]]) });
    expect(scoreTrack(index, track('k1'), u, solo).breakdown.scene).toBe(0);
    const known = scoreTrack(index, track('k2'), u, solo);
    expect(known.breakdown.scene).toBe(known.breakdown.taste);
    const unknown = scoreTrack(index, track('u1'), u, solo);
    expect(unknown.breakdown.scene).toBeCloseTo(unknown.breakdown.taste * 0.6);
  });

  test('昨日歌った曲は減点、15日前なら減点なし', () => {
    const yesterday = new Date(NOW.getTime() - 24 * 3600 * 1000);
    const longAgo = new Date(NOW.getTime() - 15 * 24 * 3600 * 1000);
    expect(scoreTrack(index, track('k1'), user({ lastSungAt: new Map([['k1', yesterday]]) }), opts).breakdown.repeatPenalty).toBeGreaterThan(15);
    expect(scoreTrack(index, track('k1'), user({ lastSungAt: new Map([['k1', longAgo]]) }), opts).breakdown.repeatPenalty).toBe(0);
  });

  test('理由は寄与の大きい順に最大2つ', () => {
    expect(scoreTrack(index, track('k1'), user({ canSing: new Set(['k1']) }), opts).reasons).toEqual(['歌える曲', '好きなアーティスト1の曲']);
  });

  test('再生履歴だけで familiarity が高い曲は「歌える曲」にしない', () => {
    expect(scoreTrack(index, track('k1'), user({ canSing: new Set() }), opts).reasons[0]).toBe('よく知っている曲');
  });

  test('知らない曲でアーティストが違えば、ジャンルを理由にする', () => {
    expect(scoreTrack(index, track('u1'), user(), opts).reasons).toContain('好きなロックの曲');
  });

  test('feedback：難しかった曲 < まだ歌っていない曲（中立） < まあまあだった曲', () => {
    const scoreWith = (feedback?: number) =>
      scoreTrack(index, track('k2'), user({ feedback: new Map(feedback === undefined ? [] : [['k2', feedback]]) }), opts).score;
    expect(scoreWith(RESULT_SCORE.hard)).toBeLessThan(scoreWith());
    expect(scoreWith()).toBeLessThan(scoreWith(RESULT_SCORE.ok));
  });

  test('「前に歌って好評だった」は中立より高い評価の曲だけ（歌っていない曲・難しかった曲には付けない）', () => {
    const u = (feedback: [string, number][] = []) => user({ artistWeights: new Map(), tagWeights: new Map(), familiarity: new Map(), feedback: new Map(feedback) });
    expect(scoreTrack(index, track('u1'), u(), opts).reasons).toEqual(['みんな知ってる定番']);
    expect(scoreTrack(index, track('u1'), u([['u1', RESULT_SCORE.hard]]), opts).reasons).toEqual(['みんな知ってる定番']);
    expect(scoreTrack(index, track('u1'), u([['u1', RESULT_SCORE.great]]), opts).reasons).toContain('前に歌って好評だった');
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

  test('「難しかった」曲は、同じくらい知っている未歌唱の曲より下（本命にしない）', () => {
    // k2・k3 はどちらも「知ってる」で好みの差もない。k2 だけ歌って「難しかった」
    const u = user({
      artistWeights: new Map(),
      tagWeights: new Map(),
      familiarity: new Map([['k2', 0.75], ['k3', 0.75]]),
      feedback: new Map([['k2', RESULT_SCORE.hard]]),
    });
    expect(ids(recommend(index, u, opts)).slice(0, 2)).toEqual(['main:k3', 'safe:k2']);
  });

  test('知っている曲がなくても3曲出す', () => {
    const recs = recommend(index, user({ familiarity: new Map() }), opts);
    expect(recs).toHaveLength(3);
    expect(new Set(recs.map((r) => r.track.id)).size).toBe(3);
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

describe('テーマ', () => {
  // 小さなカタログに、好みの外（a3）のクリスマスの曲 w1 を足したもの
  const XMAS = {
    ...CATALOG,
    tracks: [
      ...CATALOG.tracks,
      { id: 'w1', title: 'ホワイトクリスマス', normalized_title: 'ホワイトクリスマス', release_year: 2020, artist_ids: ['a3'], popularity: 0.5 },
    ],
  };
  const xmasIndex = indexCatalog(XMAS);
  const xmas = { ...opts, theme: 'christmas' as const };

  test('テーマに合う曲は breakdown.theme が入り、その分だけ点が上がる。理由の1つ目はテーマ', () => {
    const w1 = XMAS.tracks.find((t) => t.id === 'w1')!;
    const withTheme = scoreTrack(xmasIndex, w1, user(), xmas);
    const without = scoreTrack(xmasIndex, w1, user(), opts);
    expect(withTheme.breakdown.theme).toBe(1);
    expect(without.breakdown.theme).toBe(0);
    expect(withTheme.score - without.score).toBeCloseTo(WEIGHTS.theme);
    expect(withTheme.reasons[0]).toBe('クリスマスの曲');
  });

  test('弱いキーワードでも、ほかの理由が強くてもテーマの理由を出す', () => {
    const k1 = { ...track('k1'), title: 'さよならの日' }; // 「さよなら」は失恋の弱いキーワード
    const s = scoreTrack(index, k1, user(), { ...opts, theme: 'heartbreak' });
    expect(s.breakdown.theme).toBe(THEME_KEYWORD.weak);
    expect(s.reasons).toEqual(['よく知っている曲', '失恋・別れの曲']);
  });

  test('テーマを選ぶと、好みの外のテーマの曲も候補に入り、発見枠に出る', () => {
    expect(collectCandidates(xmasIndex, user()).map((t) => t.id)).not.toContain('w1');
    expect(collectCandidates(xmasIndex, user(), 'christmas').map((t) => t.id)).toContain('w1');
    expect(ids(recommend(xmasIndex, user(), xmas))).toEqual(['main:k1', 'safe:k3', 'safe:k2', 'discovery:w1', 'discovery:u1']);
  });

  test('同じくらい知っている曲なら、テーマに合う曲が本命になる（枠の選び方は変わらない）', () => {
    const u = user({ familiarity: new Map([['k1', 0.75], ['w1', 0.75]]) });
    expect(recommend(xmasIndex, u, opts)[0].track.id).toBe('k1');
    expect(recommend(xmasIndex, u, xmas)[0].track.id).toBe('w1');
  });

  test('固定カタログ：冬を選ぶと、好みの外の「冬のプラネタリウム」が発見枠に出る', () => {
    const real = indexCatalog(catalog);
    const u = user({
      artistWeights: new Map([['a02', 1]]),
      tagWeights: new Map([['genre:ロック', 1]]),
      familiarity: new Map([['t002', 1], ['t010', 0.75], ['t007', 0.75]]),
    });
    expect(recommend(real, u, opts).map((r) => r.track.id)).not.toContain('t011');
    const recs = recommend(real, u, { ...opts, theme: 'winter' });
    const t011 = recs.find((r) => r.track.id === 't011');
    expect(t011?.role).toBe('discovery');
    expect(t011?.reasons).toContain('冬の曲');
    expect(recs.map((r) => r.role)).toEqual(['main', 'safe', 'safe', 'discovery', 'discovery']);
  });

  test('テーマを省略・null にしたときは、これまでと同じ結果（テーマの曲がないカタログでは選んでも同じ）', () => {
    const base = recommend(xmasIndex, user(), opts);
    expect(ids(base)).toEqual(['main:k1', 'safe:k3', 'safe:k2', 'discovery:u1']);
    expect(recommend(xmasIndex, user(), { ...opts, theme: null })).toEqual(base);
    expect(base.every((r) => r.breakdown.theme === 0)).toBe(true);
    expect(recommend(index, user(), xmas)).toEqual(recommend(index, user(), opts));
  });
});
