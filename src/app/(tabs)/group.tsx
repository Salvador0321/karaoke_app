import * as Linking from 'expo-linking';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, Share, StyleSheet, Text, View } from 'react-native';

import { artistNames } from '@/catalog';
import { Card } from '@/components/Card';
import { ListRow } from '@/components/ListRow';
import { type ButtonRef, PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { TextField } from '@/components/TextField';
import { addGroupMember, loadGroupMembers, ME, removeGroupMembers } from '@/db/group';
import { getSetting, setSetting } from '@/db/history';
import { codeFromText, decodeMember, encodeMember, type Member, memberFromUser } from '@/group/member';
import { type GroupPick, recommendForGroup } from '@/group/recommend';
import { loadRecommendUser } from '@/import/userSignals';
import { colors, fontSize, radius, spacing, textStyles } from '@/theme';

/**
 * グループモード。自分の曲リストをリンクにして送り、届いたリンクを開くとメンバーに足される。
 * 送るのは曲とアーティストの ID（短くしたもの）と名前だけ。サーバーには何も保存しない
 */
const ALL = '\u0000all'; // 「全員」を表す印（名前とかぶらない文字）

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
  const [pasted, setPasted] = useState('');
  const [myLink, setMyLink] = useState(''); // 作ったリンク（Web では画面にも出して、手でコピーできるようにする）
  const [confirming, setConfirming] = useState<string | null>(null); // 「外す」を確かめている人の名前。全員なら ALL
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
      refresh().catch((e: Error) => setMessage(`読み込めませんでした：${e.message}`));
    }, [db, refresh, setMessage]),
  );

  async function shareMyList() {
    const name = nickname.trim();
    if (!name) return setMessage('先に名前を入れてください');
    if (name === ME) return setMessage(`「${ME}」以外の名前にしてください`);
    await setSetting(db, 'nickname', name);
    const { base } = await loadRecommendUser(db);
    const code = encodeMember(memberFromUser(name, base));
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
      setMessage('リンクをコピーしました。LINE などに貼り付けて幹事に送ってください');
    } catch {
      setMessage('自動でコピーできませんでした。下のリンクを長押し（PC は選択して Ctrl+C）でコピーしてください');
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
      setMessage(replaced ? `${member.name}の曲リストを新しいものに入れ替えました` : `${member.name}をメンバーに足しました`);
      seen.current = new Set();
      await refresh();
      return true;
    } catch (e) {
      setMessage((e as Error).message);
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
    if (!code) return setMessage('リンクが見つかりませんでした。届いたメッセージをそのまま貼り付けてください');
    if (await add(code)) setPasted('');
  }

  async function remove(name?: string) {
    setConfirming(null);
    await removeGroupMembers(db, name);
    setMessage(name ? `${name}を外しました` : '全員外しました');
    seen.current = new Set();
    await refresh();
  }

  // 確かめる行が出たら、そこの「外す」にフォーカスを移す（押したボタンが消えて、フォーカスが迷子にならないように）
  const confirmButton = useRef<ButtonRef>(null);
  useEffect(() => {
    const target = confirmButton.current;
    if (confirming === null || !target) return;
    if (Platform.OS === 'web') (target as unknown as HTMLElement).focus(); // Web では中身は HTML の要素
    else {
      const node = findNodeHandle(target);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }
  }, [confirming]);

  // 押し間違いで消えないよう、外す前に確かめる
  const confirmRow = (name?: string) => (
    <View style={styles.row}>
      <Text style={styles.note}>{name ? `${name}を外しますか？` : '全員外しますか？'}</Text>
      <PrimaryButton
        ref={confirmButton}
        label="外す"
        variant="destructive"
        size="small"
        accessibilityLabel={name ? `${name}を外す` : '全員外す'}
        onPress={() => remove(name)}
      />
      <PrimaryButton label="やめる" variant="text" size="small" onPress={() => setConfirming(null)} />
    </View>
  );

  return (
    <Screen>
      <StatusText text={typeof incoming === 'string' ? incoming : null} style={styles.error} />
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
      <StatusText {...status} style={styles.message} />

      <Card>
        <Text style={styles.heading} accessibilityRole="header">
          みんなのおすすめ
        </Text>
        {members.length === 0 ? (
          <Text style={styles.note}>友達から届いた曲リストのリンクを下の「届いたリンクを足す」に貼ると、ここにメンバー全員向けの曲が出ます。</Text>
        ) : (
          <>
            {picks.map((p) => (
              <ListRow key={p.track.id} title={p.track.title} subtitle={artistNames(p.track.artist_ids)} divider>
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
          confirming === mem.name ? (
            <View key={mem.name}>{confirmRow(mem.name)}</View>
          ) : (
            <ListRow
              key={mem.name}
              title={mem.name}
              trailing={
                <PrimaryButton
                  label="外す"
                  variant="outline"
                  size="small"
                  accessibilityLabel={`${mem.name}を外す`}
                  onPress={() => setConfirming(mem.name)}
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
          リンクには、知っている曲・歌える曲・好きなアーティストと名前だけが入ります。再生履歴のファイルや回数は入りません。リンクを持っている人は誰でも中身を読めるので、送る相手に気をつけてください。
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
  error: { ...textStyles.note, color: colors.error },
  message: { ...textStyles.note, color: colors.success },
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
