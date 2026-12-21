"""実行:  python -m unittest discover -s tools"""
import unittest

import build_catalog as bc

ARTIST = {"id": "a01", "name": "テスト", "country": "JP", "debut_year": "2020"}


def track(**overrides):
    row = {
        "id": "t001", "title": "曲", "artists": "a01", "release_year": "2020", "popularity": "0.5",
        "genres": "J-POP:0.8", "moods": "", "scenes": "友達",
        "low_note": "C3", "high_note": "A4", "tessitura_low": "E3", "tessitura_high": "F4",
        "difficulty": "0.5", "energy": "0.5", "recognition": "0.5",
        "source": "manual", "confidence": "0.9", "musicbrainz_id": "",
    }
    row.update(overrides)
    return row


class TestBuildCatalog(unittest.TestCase):
    def test_note_to_midi(self):
        self.assertEqual(bc.note_to_midi("A4"), 69)
        self.assertEqual(bc.note_to_midi("C#4"), 61)
        self.assertEqual(bc.note_to_midi("Db4"), 61)
        self.assertEqual(bc.note_to_midi("C-1"), 0)
        with self.assertRaises(bc.CatalogError):
            bc.note_to_midi("H4")

    def test_karaoke_notation(self):
        # 帯は A から始まる：mid2 = A3〜G#4、hi = A4〜G#5
        self.assertEqual(bc.note_to_midi("hiA"), 69)
        self.assertEqual(bc.note_to_midi("mid2G"), 67)
        self.assertEqual(bc.note_to_midi("mid2A"), 57)
        self.assertEqual(bc.note_to_midi("mid1A"), 45)
        self.assertEqual(bc.note_to_midi("hihiC"), 84)
        self.assertEqual(bc.note_to_midi("hiG#"), 80)
        self.assertEqual(bc.note_to_midi("lowG"), 43)
        with self.assertRaises(bc.CatalogError):
            bc.note_to_midi("midA")

    def test_normalize(self):
        self.assertEqual(bc.normalize("Ｂｌｕｅ Cider!"), "bluecider")
        self.assertEqual(bc.normalize("パレード・ナイト"), "パレードナイト")

    def test_build_one_track(self):
        c = bc.build([ARTIST], [track()])
        self.assertEqual(c["tracks"][0]["artist_ids"], ["a01"])
        self.assertEqual(c["track_features"][0], {"track_id": track()["id"], "recognition": 0.5})  # アプリには認知度だけ
        self.assertEqual(bc._parse_features(track())["low_midi"], 48)
        self.assertEqual({t["id"] for t in c["tags"]}, {"genre:J-POP", "scene:友達"})
        self.assertEqual(c["track_tags"][1]["weight"], 1.0)  # 重みを省略すると 1.0

    def test_empty_range_is_null(self):
        f = bc._parse_features(track(low_note="", high_note="", tessitura_low="", tessitura_high=""))
        self.assertIsNone(f["low_midi"])

    def test_rejects_bad_rows(self):
        bad = [
            track(artists="a99"),                         # 存在しないアーティスト
            track(low_note="B4"),                         # low > tessitura_low
            track(high_note=""),                          # 音域の一部だけ空
            track(popularity="1.5"),                      # 0〜1 の外
            track(source="guess"),                        # 決められていない source
        ]
        for row in bad:
            with self.subTest(row=row), self.assertRaises(bc.CatalogError):
                bc.build([ARTIST], [row])
        with self.assertRaises(bc.CatalogError):
            bc.build([ARTIST], [track(), track()])        # id の重複

    def test_fixture_csv_builds(self):
        fixtures = bc.ROOT / "tools" / "fixtures"
        c = bc.build(bc._read_csv(fixtures / "artists.csv"), bc._read_csv(fixtures / "catalog.csv"))
        self.assertEqual(len(c["tracks"]), 20)

    def test_generated_csv_builds(self):
        """fetch_musicbrainz.py が作った CSV があれば、変換できることを確かめる"""
        if not bc.TRACKS_CSV.exists():
            self.skipTest("tools/catalog.csv がまだない（fetch_musicbrainz.py を実行すると作られる）")
        c = bc.build(bc._read_csv(bc.ARTISTS_CSV), bc._read_csv(bc.TRACKS_CSV))
        self.assertGreater(len(c["tracks"]), 0)


if __name__ == "__main__":
    unittest.main()
