import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { catalog } from '@/catalog';
import { SelectionScreen, toggle } from '@/components/SelectionScreen';
import { loadArtistSelection, saveArtistSelection } from '@/db/preferences';

const OPTIONS = catalog.artists.map((a) => ({ id: a.id, label: a.name }));

export default function ArtistsStep() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // やり直しのときは前回の選択を表示する
  useEffect(() => {
    loadArtistSelection(db).then((ids) => setSelected(new Set(ids)));
  }, [db]);

  async function next() {
    setSaving(true);
    try {
      await saveArtistSelection(db, [...selected]);
      router.push('/onboarding/genres');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: '1/3 アーティスト' }} />
      <SelectionScreen
        heading="好きなアーティストは？"
        options={OPTIONS}
        selected={selected}
        onToggle={(id) => setSelected((s) => toggle(s, id))}
        onNext={next}
        saving={saving}
      />
    </>
  );
}
