import { getRandomBytes } from 'expo-crypto';
import * as Linking from 'expo-linking';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';

import { artistNames } from '@/catalog';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Card } from '@/components/Card';
import { ConfirmRow } from '@/components/ConfirmRow';
import { ListRow } from '@/components/ListRow';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { TextField } from '@/components/TextField';
import { useBookmarks } from '@/components/useBookmarks';
import { addGroupMember, loadGroupMembers, loadOrCreateMyMemberId, ME, removeGroupMembers } from '@/db/group';
import { getSetting, setSetting } from '@/db/history';
import { codeFromText, decodeMember, encodeMember, type Member, memberFromUser, memberKey } from '@/group/member';
import { type GroupPick, recommendForGroup } from '@/group/recommend';
import { loadRecommendUser } from '@/import/userSignals';
import { colors, fontSize, radius, spacing, textStyles } from '@/theme';

/**
 * グループモード。自分の曲リストをリンクにして送り、届いたリンクを開くとメンバーに足される。
 * 送るのは曲とアーティストの ID（短くしたもの）と名前だけ。サーバーには何も保存しない
 */
const ALL = '\u0000all'; // 「全員」を表す印（memberKey とかぶらない文字）

export default function GroupScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ m?: string }>(); // アプリで届いたリンクは ?m=
  const [hashCode, setHashCode] = useState<string | null>(null); // Web で届いたリンクは #m=（# の後ろはサーバーに送られない）
  const m = hashCode ?? params.m;
  const [nickname, setNickname] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [picks, setPicks] = useState<GroupPick[]>([]);
  const [status, setMessage] = useStatus();
  const bookmarks = useBookmarks(); // みんなのおすすめからも歌いたい曲に保存できる
  const [pasted, setPasted] = useState('');
  const [myLink, setMyLink] = useState(''); // 作ったリンク（Web では画面にも出して、手でコピーできるようにする）
  const [confirming, setConfirming] = useState<string | null>(null); // 「外す」を確かめている人の memberKey。全員なら ALL
  const seen = useRef(new Set<string>()); // 「ほかの曲を出す」で同じ曲を出さないため
  // 自分のデータは画面を開いたときに1回だけ読む（「ほかの曲を出す」のたびに読み直さない）
  const user = useRef<Awaited<ReturnType<typeof loadRecommendUser>> | null>(null); // Awaited<ReturnType<…>> は「その関数が返す Promise の中身の型」

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const found = window.location.hash.match(/m=([A-Za-z0-9_-]+)/);
    // サーバーで作った最初の画面と食い違わないよう、# は表示のあとで読む
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (found) setHashCode(found[1]);
  }, []);

  // 届いたリンクを読めるか。読めなければエラー文
  let incoming: Member | string | null = null;
  if (m) {
    try {
      incoming = decodeMember(m);
    } catch (e) {
      incoming = (e as Error).message;
    }
  }

  const refresh = useCallback(
    async (exclude: ReadonlySet<string> = new Set()) => {
      user.current ??= await loadRecommendUser(db); // ??= は「まだ空のときだけ入れる」
      const { index, base } = user.current;
      const others = await loadGroupMembers(db);
      setMembers(others);
      const result = others.length > 0 ? recommendForGroup(index, [memberFromUser(ME, base), ...others], exclude) : [];
      // まだ出していない曲が足りず、出した曲で埋めた ＝ 一周した。埋めた曲から次の周を始める（すぐに同じ曲が続かないように）
      const refilled = result.filter((p) => exclude.has(p.track.id));
      if (refilled.length > 0) seen.current = new Set(refilled.map((p) => p.track.id));
      else for (const p of result) seen.current.add(p.track.id);
      setPicks(result);
    },
    [db],
  );

  useFocusEffect(
    useCallback(() => {
      getSetting(db, 'nickname').then((n) => setNickname(n ?? ''));
      seen.current = new Set();
      user.current = null; // 別の画面で好みが変わったかもしれないので読み直す
      refresh().catch((e: Error) => setMessage(`読み込めませんでした：${e.message}`, 'error'));
    }, [db, refresh, setMessage]),
  );

  async function shareMyList() {
    const name = nickname.trim();
    if (!name) return setMessage('先に名前を入れてください', 'warning');
    if (name === ME) return setMessage(`「${ME}」以外の名前にしてください`, 'warning');
    await setSetting(db, 'nickname', name);
    const { base } = await loadRecommendUser(db);
    // ID を入れておくと、受け取った人は名前が同じ別の人と区別でき、名前を変えて送り直しても同じ人として置き換わる
    const id = await loadOrCreateMyMemberId(db, getRandomBytes);
    const code = encodeMember(memberFromUser(name, base, id));
    // Web は # の後ろに入れる（サーバーのログに残らない）。アプリ（Expo Go）は # を読めないので ?m=
    const url = Platform.OS === 'web' ? `${Linking.createURL('/group')}#m=${code}` : Linking.createURL('/group', { queryParams: { m: code } });
    const text = `${name}のカラオケの曲リストです。うたなびの「グループ」で、このメッセージを貼り付けてください\n${url}`;
    if (Platform.OS !== 'web') {
      await Share.share({ message: text }).catch(() => {}); // 共有メニューを閉じただけでもエラーになるので無視
      return;
    }
    // Web：PC の共有画面には「コピー」がないので、共有メニューは使わずにコピーし、画面にも出す
    setMyLink(text);
    try {
      await navigator.clipboard.writeText(text);
      setMessage('リンクをコピーしました。LINE などに貼り付けて幹事に送ってください', 'success');
    } catch {
      setMessage('自動でコピーできませんでした。下のリンクを長押し（PC は選択して Ctrl+C）でコピーしてください', 'warning');
    }
  }

  // URL から中身を消す（もう一度開いたときに二重に聞かない）
  function clearIncoming() {
    setHashCode(null);
    if (Platform.OS === 'web') window.history.replaceState(null, '', window.location.pathname);
    router.replace('/group');
  }

  /** 足せたら true */
  async function add(code: string): Promise<boolean> {
    try {
      const { member, replaced } = await addGroupMember(db, code, new Date());
      setMessage(replaced ? `${member.name}の曲リストを新しいものに入れ替えました` : `${member.name}をメンバーに足しました`, 'success');
      seen.current = new Set();
      await refresh();
      return true;
    } catch (e) {
      setMessage((e as Error).message, 'error');
      return false;
    }
  }

  async function accept(code: string) {
    clearIncoming();
    await add(code);
  }

  // 届いたリンクを貼り付けて足す（iPhone のホーム画面のアプリは Safari とデータが別なので、リンクを押すより確実）
  async function addPasted() {
    const code = codeFromText(pasted);
    if (!code) return setMessage('リンクが見つかりませんでした。届いたメッセージをそのまま貼り付けてください', 'warning');
    if (await add(code)) setPasted('');
  }

  async function remove(member?: Member) {
    setConfirming(null);
    await removeGroupMembers(db, member);
    setMessage(member ? `${member.name}を外しました` : '全員外しました', 'success');
    seen.current = new Set();
    await refresh();
  }

  const confirmRow = (member?: Member) => (
    <ConfirmRow
      message={member ? `${member.name}を外しますか？` : '全員外しますか？'}
      confirmLabel="外す"
      accessibilityLabel={member ? `${member.name}を外す` : '全員外す'}
      onConfirm={() => remove(member)}
      onCancel={() => setConfirming(null)}
    />
  );

  return (
    <Screen>
      <StatusText text={typeof incoming === 'string' ? incoming : null} kind="error" style={styles.note} />
      {incoming !== null && typeof incoming !== 'string' && (
        <Card emphasized>
          <Text style={styles.heading} accessibilityRole="header">
            {incoming.name}の曲リストが届きました
          </Text>
          <Text style={styles.note}>
            歌える曲 {incoming.sing.size}・知っている曲 {incoming.know.size}・好きなアーティスト {incoming.artists.size}
          </Text>
          <View style={styles.row}>
            <PrimaryButton label="メンバーに足す" onPress={() => accept(m!)} />
            <PrimaryButton label="やめる" variant="text" onPress={clearIncoming} />
          </View>
        </Card>
      )}
      <StatusText {...status} style={styles.note} />

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          みんなのおすすめ
        </Text>
        {members.length === 0 ? (
          <Text style={styles.note}>友達から届いた曲リストのリンクを下の「届いたリンクを足す」に貼ると、ここにメンバー全員向けの曲が出ます。</Text>
        ) : (
          <>
            {picks.map((p) => (
              <ListRow
                key={p.track.id}
                title={p.track.title}
                subtitle={artistNames(p.track.artist_ids)}
                divider
                trailing={
                  <BookmarkButton title={p.track.title} bookmarked={bookmarks.bookmarked.has(p.track.id)} onToggle={() => bookmarks.toggle(p.track.id)} />
                }
              >
                <View style={styles.tags}>
                  {p.reasons.map((r) => (
                    <Text key={r} style={styles.reason}>
                      {r}
                    </Text>
                  ))}
                </View>
              </ListRow>
            ))}
            <PrimaryButton label="ほかの曲を出す" icon="refresh" variant="outline" onPress={() => refresh(new Set(seen.current))} />
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          メンバー（{members.length + 1}人）
        </Text>
        <ListRow title={ME} />
        {members.map((mem) =>
          confirming === memberKey(mem) ? (
            <View key={memberKey(mem)}>{confirmRow(mem)}</View>
          ) : (
            <ListRow
              key={memberKey(mem)}
              title={mem.name}
              trailing={
                <PrimaryButton
                  label="外す"
                  variant="outline"
                  size="small"
                  accessibilityLabel={`${mem.name}を外す`}
                  onPress={() => setConfirming(memberKey(mem))}
                />
              }
            />
          ),
        )}
        {members.length > 0 &&
          (confirming === ALL ? confirmRow() : <PrimaryButton label="全員外す（解散）" variant="outline" onPress={() => setConfirming(ALL)} />)}
      </Card>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          届いたリンクを足す
        </Text>
        <Text style={styles.note}>友達から届いたメッセージ（リンク）を、そのままコピーしてここに貼り付けてください。</Text>
        <TextField
          value={pasted}
          onChangeText={setPasted}
          placeholder="ここに貼り付け"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="届いたリンク"
        />
        <PrimaryButton label="メンバーに足す" onPress={addPasted} disabled={pasted.trim() === ''} />
      </Card>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          自分の曲リストを送る
        </Text>
        <Text style={styles.note}>
          リンクに入るのは名前・知っている曲・歌える曲・好きなアーティストだけです（再生履歴や回数は入りません）。リンクがあれば誰でも読めるので、送る相手に注意してください。
        </Text>
        <TextField
          label="名前（みんなに表示されます）"
          value={nickname}
          onChangeText={setNickname}
          placeholder="例：たろう"
          maxLength={20}
        />
        <PrimaryButton label={Platform.OS === 'web' ? 'リンクを作ってコピー' : 'リンクを作って送る'} onPress={shareMyList} />
        {myLink !== '' && (
          <TextField
            style={styles.link}
            value={myLink}
            editable={false}
            multiline
            selectTextOnFocus // タップすると全体が選ばれて、すぐコピーできる
            accessibilityLabel="作ったリンク"
          />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: textStyles.heading,
  note: textStyles.note,
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reason: {
    fontSize: fontSize.xs,
    color: colors.onPrimarySoft,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  link: { paddingVertical: spacing.sm, fontSize: fontSize.xs },
});
