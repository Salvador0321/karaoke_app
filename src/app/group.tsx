import * as Linking from 'expo-linking';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { artistNames } from '@/catalog';
import { PrimaryButton } from '@/components/PrimaryButton';
import { addGroupMember, loadGroupMembers, removeGroupMembers } from '@/db/group';
import { getSetting, setSetting } from '@/db/history';
import { codeFromText, decodeMember, encodeMember, type Member, memberFromUser } from '@/group/member';
import { type GroupPick, recommendForGroup } from '@/group/recommend';
import { loadRecommendUser } from '@/import/userSignals';

const ME = 'あなた';

/**
 * グループモード。自分の曲リストをリンクにして送り、届いたリンクを開くとメンバーに足される。
 * 送るのは曲とアーティストの ID（短くしたもの）と名前だけ。サーバーには何も保存しない
 */
export default function GroupScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { m } = useLocalSearchParams<{ m?: string }>(); // 届いたリンクの中身
  const [nickname, setNickname] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [picks, setPicks] = useState<GroupPick[]>([]);
  const [message, setMessage] = useState('');
  const [pasted, setPasted] = useState('');
  const [myLink, setMyLink] = useState(''); // 作ったリンク（Web では画面にも出して、手でコピーできるようにする）
  const seen = useRef(new Set<string>()); // 「ほかの曲を出す」で同じ曲を出さないため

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
      const { index, base } = await loadRecommendUser(db);
      const others = await loadGroupMembers(db);
      setMembers(others);
      const result = others.length > 0 ? recommendForGroup(index, [memberFromUser(ME, base), ...others], exclude) : [];
      if (result.some((p) => exclude.has(p.track.id))) seen.current = new Set(); // 一周したので最初から
      for (const p of result) seen.current.add(p.track.id);
      setPicks(result);
    },
    [db],
  );

  useFocusEffect(
    useCallback(() => {
      getSetting(db, 'nickname').then((n) => setNickname(n ?? ''));
      seen.current = new Set();
      refresh();
    }, [db, refresh]),
  );

  async function shareMyList() {
    const name = nickname.trim();
    if (!name) return setMessage('先に名前を入れてください');
    await setSetting(db, 'nickname', name);
    const { base } = await loadRecommendUser(db);
    const url = Linking.createURL('/group', { queryParams: { m: encodeMember(memberFromUser(name, base)) } });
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

  async function accept(code: string) {
    const added = await addGroupMember(db, code, new Date());
    setMessage(`${added.name}をメンバーに足しました`);
    router.replace('/group'); // URL から中身を消す（もう一度開いたときに二重に聞かない）
    seen.current = new Set();
    await refresh();
  }

  // 届いたリンクを貼り付けて足す（iPhone のホーム画面のアプリは Safari とデータが別なので、リンクを押すより確実）
  async function addPasted() {
    const code = codeFromText(pasted);
    if (!code) return setMessage('リンクが見つかりませんでした。届いたメッセージをそのまま貼り付けてください');
    try {
      const added = await addGroupMember(db, code, new Date());
      setMessage(`${added.name}をメンバーに足しました`);
      setPasted('');
      seen.current = new Set();
      await refresh();
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  async function remove(name?: string) {
    await removeGroupMembers(db, name);
    seen.current = new Set();
    await refresh();
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'グループ' }} />

      {typeof incoming === 'string' && <Text style={styles.error}>{incoming}</Text>}
      {incoming !== null && typeof incoming !== 'string' && (
        <View style={[styles.card, styles.incoming]}>
          <Text style={styles.heading}>{incoming.name}の曲リストが届きました</Text>
          <Text style={styles.note}>
            歌える曲 {incoming.sing.size}・知っている曲 {incoming.know.size}・好きなアーティスト {incoming.artists.size}
          </Text>
          <View style={styles.row}>
            <PrimaryButton label="メンバーに足す" onPress={() => accept(m!)} />
            <PrimaryButton label="やめる" variant="secondary" onPress={() => router.replace('/group')} />
          </View>
        </View>
      )}
      {message !== '' && <Text style={styles.message}>{message}</Text>}

      <View style={styles.card}>
        <Text style={styles.heading}>みんなのおすすめ</Text>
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
        <Text style={styles.heading}>メンバー（{members.length + 1}人）</Text>
        <Text style={styles.member}>・{ME}</Text>
        {members.map((mem) => (
          <View key={mem.name} style={styles.memberRow}>
            <Text style={styles.member}>・{mem.name}</Text>
            <PrimaryButton label="外す" variant="secondary" onPress={() => remove(mem.name)} />
          </View>
        ))}
        {members.length > 0 && <PrimaryButton label="全員外す（解散）" variant="secondary" onPress={() => remove()} />}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>届いたリンクを足す</Text>
        <Text style={styles.note}>友達から届いたメッセージ（リンク）を、そのままコピーしてここに貼り付けてください。</Text>
        <TextInput
          style={styles.input}
          value={pasted}
          onChangeText={setPasted}
          placeholder="ここに貼り付け"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="届いたリンク"
        />
        <PrimaryButton label="メンバーに足す" onPress={addPasted} disabled={pasted.trim() === ''} />
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>自分の曲リストを送る</Text>
        <Text style={styles.note}>
          リンクには、知っている曲・歌える曲・好きなアーティストと名前だけが入ります。再生履歴のファイルや回数は入りません。リンクを持っている人は誰でも中身を読めるので、送る相手に気をつけてください。
        </Text>
        <TextInput
          style={styles.input}
          value={nickname}
          onChangeText={setNickname}
          placeholder="名前（みんなに表示されます）"
          maxLength={20}
          accessibilityLabel="名前"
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
  link: { paddingVertical: 10, fontSize: 13 },
  input: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#F0F0F4', fontSize: 16, color: '#222222' },
});
