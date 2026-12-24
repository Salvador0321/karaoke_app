import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { addBookmark, bookmarkedTrackIds, removeBookmark } from '@/db/bookmarks';

/**
 * 歌いたい曲のブックマークの状態と付け外し。画面に戻るたびに読み直す（歌った記録で消えた分を反映するため）。
 * 押したらすぐ見た目を変え、保存に失敗したら元に戻す
 */
export function useBookmarks(onChange?: () => void) {
  const db = useSQLiteContext();
  const [bookmarked, setBookmarked] = useState<ReadonlySet<string>>(new Set());

  const reload = useCallback(() => {
    bookmarkedTrackIds(db)
      .then(setBookmarked)
      .catch((e) => console.warn('歌いたい曲を読めませんでした', e));
  }, [db]);
  useFocusEffect(reload);

  const toggle = useCallback(
    async (trackId: string) => {
      const was = bookmarked.has(trackId);
      const flip = (s: ReadonlySet<string>, on: boolean) => {
        const next = new Set(s);
        if (on) next.add(trackId);
        else next.delete(trackId);
        return next;
      };
      setBookmarked((s) => flip(s, !was));
      try {
        if (was) await removeBookmark(db, trackId);
        else await addBookmark(db, trackId, new Date());
        onChange?.();
      } catch (e) {
        console.warn('歌いたい曲を保存できませんでした', e);
        setBookmarked((s) => flip(s, was));
      }
    },
    [db, bookmarked, onChange],
  );

  return { bookmarked, toggle };
}
