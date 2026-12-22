import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { catalog } from '@/catalog';
import { filterArtists, normalizeForSearch, rankArtistsByGenres } from '@/catalog/artistSearch';
import { PrimaryButton } from '@/components/PrimaryButton';
import { StatusText, useStatus } from '@/components/StatusText';
import { SelectionScreen, toggle } from '@/components/SelectionScreen';
import { addArtistByName, musicBrainzOptions, NO_CONTACT_MESSAGE, refreshLocalCatalog } from '@/import/autoAdd';
import { loadArtistSelection, loadGenreSelection, saveArtistSelection } from '@/db/preferences';
import { spacing, textStyles } from '@/theme';
import type { Artist } from '@/types/catalog';

export default function ArtistsStep() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [ranked, setRanked] = useState<Artist[]>(catalog.artists);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [genreIds, setGenreIds] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [status, setMessage] = useStatus();

  useEffect(() => {
    (async () => {
      const [genreIds, artistIds] = await Promise.all([loadGenreSelection(db), loadArtistSelection(db)]);
      setGenreIds(genreIds);
      setRanked(rankArtistsByGenres(catalog, genreIds)); // 前の画面で選んだジャンルに合う人を上に
      setSelected(new Set(artistIds)); // やり直しのときは前回の選択を表示する
    })();
  }, [db]);

  // useMemo は「依存する値が変わったときだけ計算し直す」。検索のたびに全員を並べ直さないように
  const options = useMemo(() => {
    const hits = filterArtists(ranked, query);
    // 選んだ人は検索で絞り込んでも消えないよう、先頭に残す
    const chosen = ranked.filter((a) => selected.has(a.id) && !hits.includes(a));
    return [...chosen, ...hits].map((a) => ({ id: a.id, label: a.name }));
  }, [ranked, query, selected]);

  // 打った名前と同じ人がいなければ、MusicBrainz で探すボタンを出す
  const exactHit = options.some((o) => normalizeForSearch(o.label) === normalizeForSearch(query));
  const canLookUp = query.trim() !== '' && !exactHit;

  /** カタログにいない人を MusicBrainz で探して追加し、選んだ状態にする（シングルも取るので数秒かかる） */
  async function addFromMusicBrainz() {
    const opts = musicBrainzOptions();
    if (!opts) return setMessage(NO_CONTACT_MESSAGE, 'warning');
    const name = query.trim();
    setLooking(true);
    setMessage(null);
    try {
      const found = await addArtistByName(db, name, { ...opts, retryWaitMs: [5000] }); // 画面の前で待っているので、混雑時のやり直しは1回だけ
      if (!found.mbid) return setMessage(`「${name}」は MusicBrainz でも見つかりませんでした。綴りやカタカナ・英語の表記を変えて試してください`, 'warning');
      const id = found.mbid;
      await refreshLocalCatalog(db);
      setRanked(rankArtistsByGenres(catalog, genreIds));
      setSelected((s) => new Set(s).add(id));
      setQuery('');
      setMessage(`${found.name} を追加して選びました`, 'success');
    } catch (e) {
      setMessage(`検索できませんでした：${(e as Error).message}。少し待ってからもう一度押してください`, 'error');
    } finally {
      setLooking(false);
    }
  }

  async function next() {
    setSaving(true);
    try {
      await saveArtistSelection(db, [...selected]);
      router.push('/onboarding/cards');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: '2/3 アーティスト' }} />
      <SelectionScreen
        heading="好きなアーティストは？"
        hint="選んだジャンルに合う人から並んでいます。いくつでも選べます"
        options={options}
        selected={selected}
        onToggle={(id) => setSelected((s) => toggle(s, id))}
        onNext={next}
        saving={saving}
        search={{ value: query, onChange: setQuery, placeholder: 'アーティスト名で検索' }}
        emptyText={`「${query}」に当てはまるアーティストはいません`}
      >
        {canLookUp && (
          <PrimaryButton
            label={looking ? '探しています…' : `「${query.trim()}」を MusicBrainz で探して追加`}
            variant="outline"
            onPress={addFromMusicBrainz}
            disabled={looking}
          />
        )}
        <StatusText {...status} style={styles.message} />
      </SelectionScreen>
    </>
  );
}

const styles = StyleSheet.create({
  message: { ...textStyles.note, marginTop: spacing.sm },
});
