import type { Track } from '@/types/catalog';

import type { CatalogIndex } from './score';
import { THEME_KEYWORD } from './weights';

/** テーマの一覧。label は画面のボタン、reason は理由文。「盛り上がる」は場面の hype と重なるので入れない */
export const THEMES = [
  { id: 'christmas', label: 'クリスマス', reason: 'クリスマスの曲' },
  { id: 'summer', label: '夏', reason: '夏の曲' },
  { id: 'winter', label: '冬', reason: '冬の曲' },
  { id: 'sakura', label: '桜・春', reason: '桜・春の曲' },
  { id: 'graduation', label: '卒業', reason: '卒業・旅立ちの曲' },
  { id: 'heartbreak', label: '失恋', reason: '失恋・別れの曲' },
] as const;

// THEMES の id だけを集めた型（'christmas' | 'summer' | ...）
export type ThemeId = (typeof THEMES)[number]['id'];

/**
 * テーマごとのキーワード。カタログにテーマの情報はないので、曲名とタグ名に含まれる言葉で決める。
 * - strong：入っていればほぼそのテーマ（THEME_KEYWORD.strong 点）
 * - weak：そのテーマのことが多いが、違うこともある（THEME_KEYWORD.weak 点）
 * - ignore：先に取り除く言葉（「青春」の「春」は季節の春ではない、など）
 * 英字はすべて小文字で書く（曲名は小文字にしてから比べる）。英字のキーワードは単語の頭からだけ一致させる（"sea" が "season" に当たらないように）
 * アーティスト名は見ない（「夏川」「桜井」などの名前で誤判定するため）
 */
const KEYWORDS: Record<ThemeId, { strong: string[]; weak: string[]; ignore?: string[] }> = {
  christmas: {
    strong: ['クリスマス', 'christmas', 'xmas', "x'mas", 'サンタ', 'santa claus', 'ジングル', 'jingle bell', 'トナカイ', '聖夜', 'メリクリ'],
    weak: ['santa', 'jingle', 'silent night', 'ホーリーナイト', 'holy night'], // 「イブ」は「ライブ」に当たるので入れない
  },
  summer: {
    strong: ['夏', 'サマー', 'summer', '花火', 'ひまわり', '向日葵'],
    weak: ['海', 'ビーチ', 'beach', '波乗り', 'サーフ', 'surf', '浴衣', '蝉', 'かき氷'], // 「セミ」は「セミナー」に当たるので入れない
  },
  winter: {
    strong: ['冬', 'ウィンター', 'ウインター', 'winter', '雪', 'スノー', 'snow', '粉雪'],
    weak: ['白い息', '凍', 'マフラー', '手袋'],
  },
  sakura: {
    strong: ['桜', 'さくら', 'サクラ', 'sakura', 'cherry blossom', '花吹雪'],
    weak: ['春', 'spring', '花びら', '花見'],
    ignore: ['青春', '思春期', '春日'],
  },
  graduation: {
    strong: ['卒業', 'graduation', '旅立', '門出', '巣立', '仰げば尊し'],
    weak: ['制服', '学び舎', '教室'],
  },
  heartbreak: {
    strong: ['失恋', '未練', '片思い', '片想い', '元カレ', '元カノ', 'heartbreak', 'broken heart', '別れ話'],
    weak: ['さよなら', 'さようなら', 'サヨナラ', 'goodbye', 'good-bye', 'good bye', '別れ', '涙', 'tears', '泣'],
  },
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// キーワード1つを、文字列に入っているかを調べる関数にする（英字は単語の頭から、それ以外はどこでも）
function matcher(keyword: string): (text: string) => boolean {
  if (/^[a-z]/.test(keyword)) {
    const re = new RegExp(`(^|[^a-z])${escapeRegExp(keyword)}`);
    return (text) => re.test(text);
  }
  return (text) => text.includes(keyword);
}

// 曲ごとに何度も作らないよう、テーマごとの判定関数を最初に一度だけ作っておく
const MATCHERS = Object.fromEntries(
  (Object.keys(KEYWORDS) as ThemeId[]).map((id) => {
    const k = KEYWORDS[id];
    return [id, { strong: k.strong.map(matcher), weak: k.weak.map(matcher), ignore: k.ignore ?? [] }];
  }),
) as Record<ThemeId, { strong: ((t: string) => boolean)[]; weak: ((t: string) => boolean)[]; ignore: string[] }>;

/** 全角・半角や大文字・小文字の違いをならす（「ＸＭＡＳ」も「xmas」にする） */
const normalize = (s: string) => s.normalize('NFKC').toLowerCase();

/** 1つの文字列がテーマにどれだけ合うか（strong なら THEME_KEYWORD.strong、weak なら THEME_KEYWORD.weak、なければ 0） */
export function textThemeFit(theme: ThemeId, text: string): number {
  const m = MATCHERS[theme];
  let t = normalize(text);
  for (const word of m.ignore) t = t.split(word).join(' ');
  if (m.strong.some((f) => f(t))) return THEME_KEYWORD.strong;
  if (m.weak.some((f) => f(t))) return THEME_KEYWORD.weak;
  return 0;
}

/**
 * その曲がそのテーマにどれだけ合うか（0〜1）。曲名（title と normalized_title）と、付いているタグの名前から決める。
 * タグは付いている強さ（weight）を掛ける。いちばん高いものを使う
 */
export function themeFit(theme: ThemeId, index: CatalogIndex, track: Track): number {
  let fit = Math.max(textThemeFit(theme, track.title), textThemeFit(theme, track.normalized_title));
  for (const [id, w] of index.tagsByTrack.get(track.id) ?? []) {
    if (fit >= 1) break;
    const name = index.tagsById.get(id)?.name;
    if (name) fit = Math.max(fit, textThemeFit(theme, name) * Math.min(1, w));
  }
  return fit;
}
