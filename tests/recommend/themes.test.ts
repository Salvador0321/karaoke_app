import { indexCatalog } from '@/recommend/score';
import { textThemeFit, themeFit, THEMES } from '@/recommend/themes';
import { THEME_KEYWORD } from '@/recommend/weights';
import type { Catalog } from '@/types/catalog';

const track = (id: string, title: string, normalized_title = title, artist = 'a1') => ({
  id,
  title,
  normalized_title,
  release_year: 2020,
  artist_ids: [artist],
  popularity: 0.5,
});

/** テーマ判定用の小さなカタログ。x1 はタグだけ、x2 はアーティスト名だけがテーマっぽい */
const CATALOG: Catalog = {
  artists: [
    { id: 'a1', name: 'アーティスト1', normalized_name: 'アーティスト1', country: 'JP', debut_year: 2010 },
    { id: 'a2', name: '桜井サマー', normalized_name: '桜井サマー', country: 'JP', debut_year: 2010 },
  ],
  tracks: [
    track('c1', 'ラスト・クリスマス'),
    track('c2', 'ＸＭＡＳ　ＮＩＧＨＴ', 'xmas night'),
    track('x1', 'ふつうの曲'),
    track('x2', 'ふつうの曲2', 'ふつうの曲2', 'a2'),
    track('x3', 'ふつうの曲3'),
  ],
  tags: [
    { id: 'mood:heartbreak', name: '失恋', kind: 'mood' },
    { id: 'mood:sad', name: '切ない', kind: 'mood' },
  ],
  track_tags: [
    { track_id: 'x1', tag_id: 'mood:heartbreak', weight: 0.8 },
    { track_id: 'x3', tag_id: 'mood:sad', weight: 1 },
  ],
  track_features: [],
};
const index = indexCatalog(CATALOG);
const find = (id: string) => CATALOG.tracks.find((t) => t.id === id)!;

describe('textThemeFit', () => {
  test('強いキーワードは strong、弱いキーワードだけなら weak', () => {
    expect(textThemeFit('christmas', 'クリスマス・イブ')).toBe(THEME_KEYWORD.strong);
    expect(textThemeFit('christmas', 'Last Christmas')).toBe(THEME_KEYWORD.strong); // 大文字・小文字は区別しない
    expect(textThemeFit('summer', '夏祭り')).toBe(THEME_KEYWORD.strong);
    expect(textThemeFit('summer', '海の見える街')).toBe(THEME_KEYWORD.weak);
    expect(textThemeFit('winter', '粉雪')).toBe(THEME_KEYWORD.strong);
    expect(textThemeFit('sakura', 'さくら（独唱）')).toBe(THEME_KEYWORD.strong);
    expect(textThemeFit('sakura', '春よ、来い')).toBe(THEME_KEYWORD.weak);
    expect(textThemeFit('graduation', '旅立ちの日に')).toBe(THEME_KEYWORD.strong);
    expect(textThemeFit('heartbreak', '未練がましくて')).toBe(THEME_KEYWORD.strong);
    expect(textThemeFit('heartbreak', 'さよならの夏')).toBe(THEME_KEYWORD.weak);
  });

  test('誤判定しやすい言葉は当てない（青春の「春」、ライブの「イブ」、英単語の途中）', () => {
    expect(textThemeFit('sakura', '青春アミーゴ')).toBe(0);
    expect(textThemeFit('christmas', 'ライブハウス')).toBe(0);
    expect(textThemeFit('winter', 'Snowman')).toBe(THEME_KEYWORD.strong); // 単語の頭なら当たる
    expect(textThemeFit('summer', 'Sunrise')).toBe(0);
    expect(textThemeFit('heartbreak', 'ありがとう')).toBe(0);
  });

  test('すべてのテーマにキーワードがある（どれかの言葉で判定できる）', () => {
    const samples: Record<(typeof THEMES)[number]['id'], string> = {
      christmas: 'サンタが街にやってくる',
      summer: 'summer time',
      winter: 'スノーマジック',
      sakura: '桜坂',
      graduation: '卒業写真',
      heartbreak: '片想い',
    };
    for (const t of THEMES) expect(textThemeFit(t.id, samples[t.id])).toBeGreaterThan(0);
  });
});

describe('themeFit', () => {
  test('曲名（title と normalized_title のどちらでも）で判定する', () => {
    expect(themeFit('christmas', index, find('c1'))).toBe(1);
    expect(themeFit('christmas', index, find('c2'))).toBe(1); // 全角の「ＸＭＡＳ」もならして当てる
  });

  test('タグ名でも判定する（タグの強さを掛ける）', () => {
    expect(themeFit('heartbreak', index, find('x1'))).toBeCloseTo(0.8);
    expect(themeFit('heartbreak', index, find('x3'))).toBe(0); // 「切ない」だけでは失恋とは言えない
  });

  test('合わない曲は 0。アーティスト名は見ない', () => {
    expect(themeFit('christmas', index, find('x1'))).toBe(0);
    expect(themeFit('sakura', index, find('x2'))).toBe(0); // 「桜井サマー」の曲でも曲名がふつうなら 0
    expect(themeFit('summer', index, find('x2'))).toBe(0);
  });

  test('判定結果は 0〜1', () => {
    for (const t of THEMES) {
      for (const tr of CATALOG.tracks) {
        const fit = themeFit(t.id, index, tr);
        expect(fit).toBeGreaterThanOrEqual(0);
        expect(fit).toBeLessThanOrEqual(1);
      }
    }
  });
});
