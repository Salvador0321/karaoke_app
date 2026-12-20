// デザイントークン。画面の色・文字サイズ・余白・角丸はここから使い、直書きしない。
// +html.tsx（Node.js 側）からも読むので、react-native は import しない

/** 色（見た目ではなく意味で名前を付ける） */
export const colors = {
  primary: '#3D3AD8',
  onPrimary: '#FFFFFF', // primary や error で塗った上の文字
  primarySoft: '#ECECFC', // 薄い塗り（理由のタグなど）
  onPrimarySoft: '#2B2A99',
  background: '#F6F6F9',
  surface: '#FFFFFF', // カード・メニュー
  surfaceMuted: '#F0F0F4', // カードの中の入力欄、押している間の行
  text: '#222222',
  textMuted: '#555555', // 補足・プレースホルダー
  border: '#E2E2EA', // 区切り線・カードの枠
  borderStrong: '#8A8A94', // 操作できるものの枠（入力欄・チップ）
  success: '#1F6B3A',
  error: '#B42318', // エラーと、元に戻せない操作
  warning: '#8A5A00',
  backdrop: 'rgba(0, 0, 0, 0.2)',
  shadow: '#000000',
} as const;

/**
 * おすすめの色。役割（本命・安全枠・発見枠）ごとに色の系統を分け、その中の1色を理由で選ぶ（recommendationTone.ts）。
 * background は画面の背景（primary の文字を載せても読める薄さ）、accent は白いカードの枠と文字
 */
export const cardTones = {
  main: [
    { background: '#D9D8FB', accent: '#3D3AD8' },
    { background: '#E6D6FA', accent: '#6B2FB3' },
    { background: '#D3E3FC', accent: '#1F55A8' },
  ],
  safe: [
    { background: '#CFEEDB', accent: '#1F6B3A' },
    { background: '#CCEDEE', accent: '#0F6468' },
    { background: '#E1EDC6', accent: '#4C661A' },
  ],
  discovery: [
    { background: '#FCE3C4', accent: '#8A5A00' },
    { background: '#FBD6DF', accent: '#A3284F' },
    { background: '#FBD9CD', accent: '#A23C17' },
  ],
} as const;

/** 文字サイズ */
export const fontSize = {
  xs: 13, // タグ・細かい情報
  sm: 14, // 補足・説明
  md: 16, // 本文・ボタン・入力欄
  lg: 18, // カードの見出し
  xl: 22, // 画面の見出し・曲名
  xxl: 28, // いちばん目立たせる曲名
} as const;

/** 行の高さ（2行以上になる文に使う） */
export const lineHeight = { sm: 21, md: 24 } as const;

/** 余白 */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

/** 角丸（sm：タグ、md：ボタン・入力欄、lg：カード） */
export const radius = { sm: 8, md: 12, lg: 16 } as const;

/** タップしやすい最小サイズ */
export const touchTarget = 44;

/** よく使う文字の組み合わせ */
export const textStyles = {
  heading: { fontSize: fontSize.lg, fontWeight: 'bold', color: colors.text },
  note: { fontSize: fontSize.sm, lineHeight: lineHeight.sm, color: colors.textMuted },
} as const;
