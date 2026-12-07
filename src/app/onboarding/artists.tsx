import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';

import { catalog } from '@/catalog';
import { filterArtists, rankArtistsByGenres } from '@/catalog/artistSearch';
import { SelectionScreen, toggle } from '@/components/SelectionScreen';
import { loadArtistSelection, loadGenreSelection, saveArtistSelection } from '@/db/preferences';
import type { Artist } from '@/types/catalog';

export default function ArtistsStep() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [ranked, setRanked] = useState<Artist[]>(catalog.artists);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const [genreIds, artistIds] = await Promise.all([loadGenreSelection(db), loadArtistSelection(db)]);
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
      />
    </>
  );
}
