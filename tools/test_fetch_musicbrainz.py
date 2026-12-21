"""実行:  python -m unittest discover -s tools   （通信はしない）"""
import io
import pathlib
import tempfile
import unittest
import urllib.error
from unittest import mock

import build_catalog as bc
import fetch_musicbrainz as fm


def mb_artist(id_, name, score=100, country="JP", aliases=()):
    return {"id": id_, "name": name, "sort-name": name, "score": score, "country": country,
            "aliases": [{"name": a} for a in aliases]}


def rec(mbid, title, count):
    return {"recording_mbid": mbid, "recording_name": title, "total_listen_count": count}


class TestFetchMusicBrainz(unittest.TestCase):
    def test_parse_seeds(self):
        self.assertEqual(fm.parse_seeds("# コメント\nYOASOBI\n\n  Ado  \nEve | db126b35-c95d-487b-86e4-20285d676928\n"),
                         [("YOASOBI", None), ("Ado", None), ("Eve", "db126b35-c95d-487b-86e4-20285d676928")])

    def test_choose_artist_prefers_exact_name_and_japan(self):
        res = {"artists": [
            mb_artist("x", "Ado Kids", score=100),
            mb_artist("us", "Ado", score=98, country="US"),
            mb_artist("jp", "Ado", score=97),
        ]}
        self.assertEqual(fm.choose_artist(res, "Ado")["id"], "jp")

    def test_choose_artist_matches_alias(self):
        res = {"artists": [mb_artist("k", "Kenshi Yonezu", score=90, aliases=["米津玄師"])]}
        self.assertEqual(fm.choose_artist(res, "米津玄師")["id"], "k")

    def test_choose_artist_rejects_weak_match(self):
        self.assertIsNone(fm.choose_artist({"artists": [mb_artist("z", "全然違う人", score=60)]}, "YOASOBI"))
        self.assertIsNone(fm.choose_artist({"artists": []}, "YOASOBI"))

    def test_map_genres(self):
        genres = [{"name": "J-Pop", "count": 4}, {"name": "rock", "count": 2}, {"name": "pop rock", "count": 2},
                  {"name": "shoegaze", "count": 9}]  # 対応表にないジャンルは使わない
        self.assertEqual(fm.map_genres(genres), [("J-POP", 1.0), ("ロック", 1.0)])  # rock と pop rock はまとめる
        self.assertEqual(fm.map_genres(None), [])

    def test_map_genres_falls_back_to_jpop_for_japanese_artists(self):
        self.assertEqual(fm.map_genres([{"name": "shoegaze", "count": 3}], "JP"), [("J-POP", 0.5)])
        self.assertEqual(fm.map_genres([], "US"), [])

    def test_clean_title(self):
        self.assertEqual(fm.clean_title("空も飛べるはず (Album Version)"), "空も飛べるはず")
        self.assertEqual(fm.clean_title("空と君のあいだに（シングル・バージョン）"), "空と君のあいだに")
        self.assertEqual(fm.clean_title("First Love (2014 Remastered)"), "First Love")
        self.assertEqual(fm.clean_title("Prisoner Of Love"), "Prisoner Of Love")  # 括弧がなければそのまま
        self.assertEqual(fm.clean_title("Love (Forever)"), "Love (Forever)")  # ver を含むだけの語は版の表記ではない
        self.assertEqual(fm.clean_title("夏祭り (Ver. 2)"), "夏祭り")

    def test_select_recordings_merges_versions_but_drops_live(self):
        recs = [
            rec("1", "青い車", 100),
            rec("2", "青い車 (Album Version)", 300),   # 版違いはまとめ、再生数の多いほうを残す
            rec("3", "チェリー (Live Version)", 900),  # ライブ版は版の表記を外す前に除外
        ]
        picked = fm.select_recordings(recs)
        self.assertEqual([(r["recording_mbid"], r["recording_name"]) for r in picked], [("2", "青い車")])

    def test_select_recordings(self):
        recs = [
            rec("1", "夜に駆ける", 900),
            rec("2", "夜に駆ける", 100),               # 同じ曲名の別録音
            rec("3", "群青 (Instrumental)", 500),     # 歌わない版
            rec("4", "アイドル (Live)", 400),
            rec("5", "群青", 300),
            rec("", "IDなし", 999),
            rec("6", "ALIVE", 200),                   # live を含むだけの曲名は残す
        ]
        picked = fm.select_recordings(recs, limit=10)
        self.assertEqual([r["recording_mbid"] for r in picked], ["1", "5", "6"])
        self.assertEqual(len(fm.select_recordings(recs, limit=1)), 1)

    def test_popularity_is_log_scaled(self):
        self.assertEqual(fm.popularity(1000, 1000), 1.0)
        self.assertEqual(fm.popularity(0, 1000), 0.0)
        self.assertGreater(fm.popularity(10, 1000), 0.3)  # 対数なので 1/100 でも 0 近くにはならない

    def test_build_rows_and_merge_ranges(self):
        artists = [{
            "artist": {"id": "art", "name": "テスト", "country": "JP", "life-span": {"begin": "2019-10-01"}},
            "genres": [("J-POP", 1.0)],
            "recordings": [rec("r1", "曲1", 1000), rec("r2", "曲2", 10)],
        }]
        ranges = {"r1": {"track_id": "r1", "low_note": "mid1G", "high_note": "hiA", "tessitura_low": "",
                         "tessitura_high": "", "difficulty": "", "confidence": ""}}
        artist_rows, track_rows = fm.build_rows(artists, ranges)

        self.assertEqual(artist_rows, [{"id": "art", "name": "テスト", "country": "JP", "debut_year": "2019"}])
        r1, r2 = track_rows
        # 音域を調べた曲：よくいる音域が空なら最低〜最高音で代用し、確からしさ 0.6
        self.assertEqual((r1["low_note"], r1["tessitura_high"], r1["source"], r1["confidence"]),
                         ("mid1G", "hiA", "manual", "0.6"))
        # 調べていない曲：音域なし
        self.assertEqual((r2["low_note"], r2["source"], r2["confidence"]), ("", "estimate", "0"))

        # build_catalog でそのまま変換できる
        rows = [{k: str(v) for k, v in r.items()} for r in track_rows]
        self.assertEqual(len(bc.build(artist_rows, rows)["track_features"]), 2)
        self.assertEqual(bc._parse_features(rows[0])["low_midi"], 55)  # mid1G = G3
        self.assertIsNone(bc._parse_features(rows[1])["low_midi"])


    def test_build_rows_skips_shared_recordings(self):
        # 共演曲が2組の人気曲に入っていても1行だけにする
        artists = [
            {"artist": {"id": f"a{i}", "name": f"A{i}"}, "genres": [], "recordings": [rec("shared", "共演曲", 100)]}
            for i in (1, 2)
        ]
        _, track_rows = fm.build_rows(artists, {})
        self.assertEqual([(r["id"], r["artists"]) for r in track_rows], [("shared", "a1")])


    def test_search_query_drops_lucene_symbols(self):
        self.assertEqual(fm.search_query("3markets[ ]"), 'artist:"3markets" OR alias:"3markets"')
        self.assertEqual(fm.search_query("あいみょん"), 'artist:"あいみょん" OR alias:"あいみょん"')


if __name__ == "__main__":
    unittest.main()


class SeedsFromBackupTest(unittest.TestCase):
    def test_new_seeds(self):
        import seeds_from_backup as sb
        backup = {"tables": {"local_artists": [
            {"name": "ＹＯＡＳＯＢＩ", "mbid": "m1"},   # 表記ゆれでも既にいる人は足さない
            {"name": "yama", "mbid": "m2"},
            {"name": "yama", "mbid": "m2"},           # 重複は1回
            {"name": "見つからなかった人", "mbid": None},
        ]}}
        self.assertEqual(sb.new_seeds(backup, [("YOASOBI", None)]), ["yama"])


class ReleaseYearsTest(unittest.TestCase):
    def test_release_years(self):
        search = {"recordings": [
            {"id": "r1", "first-release-date": "2019-12-14"},
            {"id": "r2", "first-release-date": "2005"},
            {"id": "r3"},                              # 日付なし
            {"id": "r4", "first-release-date": ""},
        ]}
        self.assertEqual(fm.release_years(search), {"r1": 2019, "r2": 2005})


class RetryTest(unittest.TestCase):
    def test_busy_then_ok_waits_retry_after(self):
        busy = urllib.error.HTTPError("u", 503, "busy", {"Retry-After": "30"}, io.BytesIO(b""))
        ok = mock.MagicMock()
        ok.__enter__.return_value.read.return_value = b'{"ok": 1}'
        with tempfile.TemporaryDirectory() as d, \
                mock.patch.object(fm, "CACHE_DIR", pathlib.Path(d)), \
                mock.patch("urllib.request.urlopen", side_effect=[busy, busy, ok]), \
                mock.patch("time.sleep") as sleep:
            data = fm.Client("contact", None).get_json(fm.MB_API + "/recording/?q")
        self.assertEqual(data, {"ok": 1})
        # Retry-After（30秒）が、ふだんの待ち時間（5秒・10秒）より優先される
        self.assertEqual([c.args[0] for c in sleep.call_args_list if c.args[0] >= 5], [30, 30])


class FetchReleaseYearsTest(unittest.TestCase):
    def test_only_asks_for_new_recordings(self):
        asked = []

        class FakeClient:
            def get_json(self, url):
                asked.append(url)
                return {"recordings": [{"id": "r1", "first-release-date": "2001"}, {"id": "r3", "first-release-date": "2003-05"}]}

        with tempfile.TemporaryDirectory() as d, mock.patch.object(fm, "CACHE_DIR", pathlib.Path(d)):
            self.assertEqual(fm.fetch_release_years(FakeClient(), {"r1", "r2"}), {"r1": 2001})
            # 2回目は、前に調べた r1・r2（r2 は日付なし）を聞き直さず、増えた r3 だけ聞く
            self.assertEqual(fm.fetch_release_years(FakeClient(), {"r1", "r2", "r3"}), {"r1": 2001, "r3": 2003})
        self.assertEqual(len(asked), 2)
        self.assertNotIn("r1", asked[1])
        self.assertIn("r3", asked[1])
