import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { genreTags } from '@/catalog';
import { SelectionScreen, toggle } from '@/components/SelectionScreen';
import { loadGenreSelection, saveGenreSelection } from '@/db/preferences';

const OPTIONS = genreTags.map((t) => ({ id: t.id, label: t.name }));

export default function GenresStep() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // やり直しのときは前回の選択を表示する
  useEffect(() => {
    loadGenreSelection(db).then((ids) => setSelected(new Set(ids)));
  }, [db]);

  async function next() {
    setSaving(true);
    try {
      await saveGenreSelection(db, [...selected]);
      router.push('/onboarding/artists');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: '1/3 ジャンル' }} />
      <SelectionScreen
        heading="好きなジャンルは？"
        options={OPTIONS}
        selected={selected}
        onToggle={(id) => setSelected((s) => toggle(s, id))}
        onNext={next}
        saving={saving}
      />
    </>
  );
}
