// デザイントークン。画面の色・文字サイズ・余白・角丸はここから使い、直書きしない。
// +html.tsx（Node.js 側）からも読むので、react-native は import しない

/** 色（見た目ではなく意味で名前を付ける） */
export const colors = {
  primary: '#1D3F8F', // 藍
  onPrimary: '#FFFFFF', // primary や error で塗った上の文字
  positive: '#E8A500', // 山吹。「歌った」など前向きな操作の塗り
  onPositive: '#2A1F00', // positive で塗った上の文字（白は読めないので濃い色）
  primarySoft: '#EEEFF2', // 薄い塗り（選択中の背景など）。ほぼ灰色
  onPrimarySoft: '#1D3F8F',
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
 * accent はカードの色帯・理由タグの塗り・曲名の下半分（白地で 5:1 以上読める濃さなので、accent の上の白い文字も読める）。
 * background は画面の背景で、accent を薄い灰色に 14% だけ混ぜたもの（primary や textMuted の文字も 5:1 以上で読める）
 */
export const cardTones = {
  main: [
    { background: '#DADEF0', accent: '#2C4DB8' }, // 群青
    { background: '#D8DCEA', accent: '#1D3F8F' }, // 藍
    { background: '#EAD9DE', accent: '#A3263A' }, // 臙脂
  ],
  safe: [
    { background: '#D6E6E7', accent: '#0E7C74' }, // 青緑
    { background: '#DBE6E1', accent: '#2F7D46' }, // 深緑
    { background: '#D9E4EF', accent: '#1F6FA8' }, // 海
  ],
  discovery: [
    { background: '#EEDCE6', accent: '#B8336A' }, // 牡丹
    { background: '#F0DED9', accent: '#C2410C' }, // 朱
    { background: '#EAE1D7', accent: '#9A5A00' }, // 琥珀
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
  display: 34, // おすすめカードのテロップ風の曲名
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
