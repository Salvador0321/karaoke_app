import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { lyricsSearchUrl } from '@/adapters/lyricsSearch';
import { artistNames } from '@/catalog';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';
import type { Recommendation, Role } from '@/types/recommend';

import { formatKeyShift } from '@/vocal/notes';

import { BookmarkButton } from './BookmarkButton';
import { Card } from './Card';
import { Icon } from './Icon';
import { ON_ACCENT, type Tone } from './recommendationTone';

// 枠の名前（使う人向けの言葉）。Record<キーの型, 値の型> は「すべての Role にラベルがある」ことを TypeScript に確認させる書き方
export const ROLE_LABEL: Record<Role, string> = {
  main: '迷ったらこれ',
  safe: '外さない',
  discovery: '新しく挑戦',
};

const HEIGHT_RATIO = 0.42; // 画面の高さに対するカードの高さ
const TITLE_LINE = 42; // 曲名の1行の高さ。テロップの塗りを行ごとに重ねるので固定する
const SUNG_FROM = 0.5; // 1行のうち、上からこの割合より下を曲の色で塗る（歌い進んだテロップのように）
const ROLE_LINE = 15; // 縦書きの枠名の1文字ぶんの高さ

type Sung = { timesSung: number; usualKey: number }; // 十八番リストと同じ、歌った記録のまとめ

type Bookmark = { bookmarked: boolean; onToggle: () => void }; // 歌いたい曲のブックマーク（渡さなければアイコンを出さない）

/** おすすめ1曲の大きなカード。めくる操作は RecommendationDeck が持つ */
export function RecommendationCard({ rec, tone, sung, bookmark }: { rec: Recommendation; tone: Tone; sung?: Sung; bookmark?: Bookmark }) {
  const { height } = useWindowDimensions();
  const artist = artistNames(rec.track.artist_ids);
  const role = ROLE_LABEL[rec.role];
  // 選ぶときの手がかり。分かるものだけ並べる（発売年はカタログに、キーと回数は自分の歌った記録にある）
  const facts = [
    rec.track.release_year && { label: '発売', value: `${rec.track.release_year}年` },
    sung && { label: 'いつも', value: formatKeyShift(sung.usualKey) },
    sung && { label: '歌った', value: `${sung.timesSung}回` },
  ].filter((f) => !!f); // !! は「値があるか」を true / false にする書き方

  return (
    <Card style={[styles.card, { minHeight: height * HEIGHT_RATIO }]}>
      {/* 左端の色帯に、枠の名前を縦書きで。1文字ずつ改行して縦に並べる（読み上げは横書きのまま） */}
      <View style={[styles.band, { backgroundColor: tone.accent }]}>
        <Text accessibilityLabel={role} style={styles.bandText}>
          {[...role].join('\n')}
        </Text>
      </View>

      <View style={styles.body}>
        <View style={styles.song}>
          {/* 曲名の右上に、歌いたい曲のブックマーク */}
          <View style={styles.titleRow}>
            <View style={styles.titleText}>
              <Telop text={rec.track.title} color={tone.accent} />
            </View>
            {bookmark && <BookmarkButton title={rec.track.title} bookmarked={bookmark.bookmarked} onToggle={bookmark.onToggle} />}
          </View>
          <Text style={styles.artist}>{artist}</Text>
        </View>

        {facts.length > 0 && (
          <View style={styles.facts}>
            {facts.map((f, i) => (
              <View key={f.label} style={[styles.fact, i > 0 && styles.factDivider]}>
                <Text style={styles.factLabel}>{f.label}</Text>
                <Text style={styles.factValue}>{f.value}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.tags}>
          {rec.reasons.map((r) => (
            <Text key={r} style={[styles.reason, { backgroundColor: tone.accent }]}>
              {r}
            </Text>
          ))}
        </View>

        <Pressable
          accessibilityRole="link"
          accessibilityHint="ブラウザで歌詞の検索結果を開きます"
          onPress={() => Linking.openURL(lyricsSearchUrl(rec.track.title, artist))}
          style={styles.link}
        >
          <Text style={styles.linkText}>歌詞を検索</Text>
          <Icon name="external" size={fontSize.md} />
        </Pressable>
      </View>
    </Card>
  );
}

/**
 * カラオケのテロップ風の曲名。文字の下半分だけを曲の色にして、途中まで歌われたように見せる。
 * 同じ曲名をもう1枚ぴったり重ね、各行の下半分だけが見える窓（overflow: hidden）で切り抜く。
 * 行の数は、表示された高さ ÷ 1行の高さで数える（折り返し位置は上の曲名と同じになる）
 */
function Telop({ text, color }: { text: string; color: string }) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const lines = box ? Math.max(1, Math.round(box.height / TITLE_LINE)) : 0;
  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setBox((b) => (b && b.width === width && b.height === height ? b : { width, height }));
      }}
    >
      <Text style={styles.title}>{text}</Text>
      {box &&
        Array.from({ length: lines }, (_, i) => {
          const top = (i + SUNG_FROM) * TITLE_LINE;
          return (
            // 見た目だけの重ね。読み上げは上の曲名だけ
            <View
              key={i}
              aria-hidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.sungWindow, { top, height: TITLE_LINE * (1 - SUNG_FROM) }]}
            >
              <Text style={[styles.title, styles.sungCopy, { top: -top, width: box.width, color }]}>{text}</Text>
            </View>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  // 色帯をカードの角丸に沿って切るため overflow: hidden。余白は中身の側で持つ
  card: { flexDirection: 'row', padding: 0, gap: 0, overflow: 'hidden' },
  band: { width: 30, alignItems: 'center', paddingTop: spacing.xl },
  bandText: { fontSize: fontSize.xs, lineHeight: ROLE_LINE, fontWeight: 'bold', color: ON_ACCENT, textAlign: 'center' },
  body: { flex: 1, padding: spacing.xl, paddingLeft: spacing.lg, gap: spacing.lg },
  song: { flexGrow: 1, justifyContent: 'center', gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  titleText: { flex: 1 },
  title: { fontSize: fontSize.display, lineHeight: TITLE_LINE, fontWeight: '900', color: colors.text, letterSpacing: 0.5 },
  sungWindow: { position: 'absolute', left: 0, right: 0, overflow: 'hidden', pointerEvents: 'none' },
  sungCopy: { position: 'absolute', left: 0 },
  artist: { fontSize: fontSize.md, color: colors.textMuted },
  facts: { flexDirection: 'row' },
  fact: { gap: 2, paddingRight: spacing.lg },
  factDivider: { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: spacing.lg },
  factLabel: { fontSize: fontSize.xs, color: colors.textMuted },
  factValue: { fontSize: fontSize.md, fontWeight: 'bold', color: colors.text },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reason: {
    fontSize: fontSize.xs,
    fontWeight: 'bold',
    color: ON_ACCENT,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    overflow: 'hidden', // iOS で Text の角丸を効かせる
  },
  link: { minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs },
  linkText: { fontSize: fontSize.sm, color: colors.primary, textDecorationLine: 'underline' },
});
