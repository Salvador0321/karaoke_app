import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile } from 'expo-file-system'; // ブラウザの File と名前がぶつかるので別名にする
import { Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, Share, StyleSheet, Text } from 'react-native';

import { Card } from '@/components/Card';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { StatusText, useStatus } from '@/components/StatusText';
import { exportBackup, restoreBackup } from '@/db/backup';
import { refreshLocalCatalog } from '@/import/autoAdd';
import { colors, textStyles } from '@/theme';

/** Web でダウンロード用に作った URL を消すまでの時間 */
const REVOKE_DELAY_MS = 60 * 1000;

export default function BackupScreen() {
  const db = useSQLiteContext();
  const [status, setMessage] = useStatus();
  const [busy, setBusy] = useState(false);
  // 復元は今のデータを消すので、ファイルを選んだあとにもう一度確認する
  const [pending, setPending] = useState<{ json: unknown; createdAt: string } | null>(null);

  const save = async () => {
    setBusy(true);
    try {
      const now = new Date();
      const text = JSON.stringify(await exportBackup(db, now));
      const name = `karaoke-backup-${now.toISOString().slice(0, 10)}.json`;
      if (Platform.OS === 'web') {
        // ブラウザ：ファイルとしてダウンロードさせる
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        // すぐに消すと、ブラウザ（Safari など）がダウンロードを始める前に URL が無効になることがあるので、少し待ってから消す
        setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
        setMessage(`${name} を保存しました（iPhone なら「ファイル」アプリのダウンロードに入ります）`, 'success');
      } else {
        await Share.share({ message: text, title: name }); // iPhone アプリ版：共有メニューからファイルやメモに保存
      }
    } catch (e) {
      setMessage(`保存に失敗しました：${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
    if (picked.canceled) return;
    try {
      const a = picked.assets[0];
      const json: unknown = JSON.parse(a.file ? await a.file.text() : new ExpoFile(a.uri).textSync());
      const createdAt = typeof json === 'object' && json !== null && 'createdAt' in json ? String(json.createdAt) : '不明';
      setPending({ json, createdAt });
      setMessage(null);
    } catch {
      setMessage('ファイルを読めませんでした。このアプリで保存したファイルを選んでください', 'error');
    }
  };

  const restore = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const rows = await restoreBackup(db, pending.json);
      setPending(null);
      if (Platform.OS === 'web') {
        window.location.reload(); // 全部の画面に反映させるため、開き直す
        return;
      }
      await refreshLocalCatalog(db);
      setMessage(`${rows} 件のデータを読み込みました。アプリを開き直すと全部の画面に反映されます`, 'success');
    } catch (e) {
      setMessage(`読み込めませんでした：${(e as Error).message}（今のデータはそのままです）`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'データの保存と復元' }} />

      {Platform.OS === 'web' && (
        <Card>
          <Text style={styles.heading} accessibilityRole="header">まだなら、ホーム画面に追加して使ってください</Text>
          <Text style={styles.hint}>
            iPhone の Safari は、しばらく開かなかったサイトのデータを消すことがあります。共有ボタン（□↑）→「ホーム画面に追加」で追加したアプリから開くと、消えにくくなります。
          </Text>
        </Card>
      )}

      <Card>
        <Text style={styles.heading} accessibilityRole="header">保存する</Text>
        <Text style={styles.hint}>
          最初の設定・聴いている曲・歌った記録などを1つのファイルに保存します。ファイルは端末に残るだけで、どこにも送りません。Spotify のログイン情報は入れないので、復元したあとはもう一度 Spotify につないでください。
        </Text>
        <PrimaryButton label="ファイルに保存する" onPress={save} disabled={busy} />
      </Card>

      <Card>
        <Text style={styles.heading} accessibilityRole="header">復元する</Text>
        <Text style={styles.hint}>保存したファイルを選ぶと、今のデータをファイルの中身で置き換えます。</Text>
        {pending ? (
          <>
            <Text style={styles.warning}>{`${pending.createdAt.slice(0, 10)} に保存したデータで、今のデータを置き換えます。元に戻せません。`}</Text>
            <PrimaryButton label="置き換える" variant="destructive" onPress={restore} disabled={busy} />
            <PrimaryButton label="やめる" variant="text" onPress={() => setPending(null)} disabled={busy} />
          </>
        ) : (
          <PrimaryButton label="ファイルを選ぶ" variant="outline" onPress={pick} disabled={busy} />
        )}
      </Card>

      <StatusText {...status} style={styles.hint} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: textStyles.heading,
  hint: textStyles.note,
  warning: { ...textStyles.note, color: colors.warning, fontWeight: 'bold' },
});
