import * as Linking from 'expo-linking';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { artistNames } from '@/catalog';
import { type ButtonRef, PrimaryButton } from '@/components/PrimaryButton';
import { StatusText, useStatus } from '@/components/StatusText';
import { addGroupMember, loadGroupMembers, ME, removeGroupMembers } from '@/db/group';
import { getSetting, setSetting } from '@/db/history';
import { codeFromText, decodeMember, encodeMember, type Member, memberFromUser } from '@/group/member';
import { type GroupPick, recommendForGroup } from '@/group/recommend';
import { loadRecommendUser } from '@/import/userSignals';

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
      <PrimaryButton ref={confirmButton} label="外す" accessibilityLabel={name ? `${name}を外す` : '全員外す'} onPress={() => remove(name)} />
      <PrimaryButton label="やめる" variant="secondary" onPress={() => setConfirming(null)} />
    </View>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'グループ' }} />

      <StatusText text={typeof incoming === 'string' ? incoming : null} style={styles.error} />
      {incoming !== null && typeof incoming !== 'string' && (
        <View style={[styles.card, styles.incoming]}>
          <Text style={styles.heading} accessibilityRole="header">
            {incoming.name}の曲リストが届きました
          </Text>
          <Text style={styles.note}>
            歌える曲 {incoming.sing.size}・知っている曲 {incoming.know.size}・好きなアーティスト {incoming.artists.size}
          </Text>
          <View style={styles.row}>
            <PrimaryButton label="メンバーに足す" onPress={() => accept(m!)} />
            <PrimaryButton label="やめる" variant="secondary" onPress={clearIncoming} />
          </View>
        </View>
      )}
      <StatusText {...status} style={styles.message} />

      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          みんなのおすすめ
        </Text>
        {members.length === 0 ? (
          <Text style={styles.note}>友達から届いた曲リストのリンクを下の「届いたリンクを足す」に貼ると、ここにメンバー全員向けの曲が出ます。</Text>
        ) : (
          <>
            {picks.map((p) => (
              <View key={p.track.id} style={styles.pick}>
                <Text style={styles.title}>{p.track.title}</Text>
                <Text style={styles.artist}>{artistNames(p.track.artist_ids)}</Text>
                <View style={styles.tags}>
                  {p.reasons.map((r) => (
                    <Text key={r} style={styles.reason}>
                      {r}
                    </Text>
                  ))}
                </View>
              </View>
            ))}
            <PrimaryButton label="↻ ほかの曲を出す" variant="secondary" onPress={() => refresh(new Set(seen.current))} />
          </>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          メンバー（{members.length + 1}人）
        </Text>
        <Text style={styles.member}>・{ME}</Text>
        {members.map((mem) =>
          confirming === mem.name ? (
            <View key={mem.name}>{confirmRow(mem.name)}</View>
          ) : (
            <View key={mem.name} style={styles.memberRow}>
              <Text style={styles.member}>・{mem.name}</Text>
              <PrimaryButton label="外す" variant="secondary" accessibilityLabel={`${mem.name}を外す`} onPress={() => setConfirming(mem.name)} />
            </View>
          ),
        )}
        {members.length > 0 &&
          (confirming === ALL ? confirmRow() : <PrimaryButton label="全員外す（解散）" variant="secondary" onPress={() => setConfirming(ALL)} />)}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          届いたリンクを足す
        </Text>
        <Text style={styles.note}>友達から届いたメッセージ（リンク）を、そのままコピーしてここに貼り付けてください。</Text>
        <TextInput
          style={styles.input}
          value={pasted}
          onChangeText={setPasted}
          placeholder="ここに貼り付け"
          placeholderTextColor="#5E5E68"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="届いたリンク"
        />
        <PrimaryButton label="メンバーに足す" onPress={addPasted} disabled={pasted.trim() === ''} />
      </View>

      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          自分の曲リストを送る
        </Text>
        <Text style={styles.note}>
          リンクには、知っている曲・歌える曲・好きなアーティストと名前だけが入ります。再生履歴のファイルや回数は入りません。リンクを持っている人は誰でも中身を読めるので、送る相手に気をつけてください。
        </Text>
        <Text style={styles.label} nativeID="nickname-label">
          名前（みんなに表示されます）
        </Text>
        <TextInput
          style={styles.input}
          value={nickname}
          onChangeText={setNickname}
          placeholder="例：たろう"
          accessibilityLabelledBy="nickname-label" // 上の見える文字と入力欄を結びつける
          accessibilityLabel="名前（みんなに表示されます）" // iOS 用（labelledBy は Web と Android だけ）
          placeholderTextColor="#5E5E68"
          maxLength={20}
        />
        <PrimaryButton label={Platform.OS === 'web' ? 'リンクを作ってコピー' : 'リンクを作って送る'} onPress={shareMyList} />
        {myLink !== '' && (
          <TextInput
            style={[styles.input, styles.link]}
            value={myLink}
            editable={false}
            multiline
            selectTextOnFocus // タップすると全体が選ばれて、すぐコピーできる
            accessibilityLabel="作ったリンク"
          />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#F6F6F9' },
  content: { padding: 16, gap: 14 },
  card: { gap: 8, padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF' },
  incoming: { borderWidth: 2, borderColor: '#3D3AD8' },
  heading: { fontSize: 17, fontWeight: 'bold', color: '#222222' },
  note: { fontSize: 14, color: '#444444', lineHeight: 20 },
  error: { fontSize: 15, color: '#B00020' },
  message: { fontSize: 15, color: '#1F6B3A' },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  pick: { gap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#EEEEF2' },
  title: { fontSize: 17, fontWeight: 'bold', color: '#222222' },
  artist: { fontSize: 14, color: '#444444' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  reason: { fontSize: 13, color: '#2B2A99', backgroundColor: '#ECECFC', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  member: { fontSize: 15, color: '#222222' },
  label: { fontSize: 14, fontWeight: 'bold', color: '#222222' },
  link: { paddingVertical: 10, fontSize: 13 },
  input: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#8A8A94', backgroundColor: '#F0F0F4', fontSize: 16, color: '#222222' },
});
