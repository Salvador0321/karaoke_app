"""tools/artists.csv と tools/catalog.csv から assets/catalog/catalog.json を作る。

使い方:  python tools/build_catalog.py
標準ライブラリだけで動く（pip install 不要）。
"""
import csv
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARTISTS_CSV = ROOT / "tools" / "artists.csv"
TRACKS_CSV = ROOT / "tools" / "catalog.csv"
OUTPUT_JSON = ROOT / "assets" / "catalog" / "catalog.json"

NOTE_RE = re.compile(r"^([A-G])([#b]?)(-?\d)$")
PITCH_CLASS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
TAG_COLUMNS = {"genres": "genre", "moods": "mood", "scenes": "scene"}
SOURCES = {"manual", "feedback", "estimate"}


class CatalogError(ValueError):
    pass


def normalize(text):
    """名寄せ用：全角→半角、大文字→小文字、空白と記号を除く。"""
    text = unicodedata.normalize("NFKC", text).casefold()
    return re.sub(r"[\W_]+", "", text)


# カラオケ表記の帯。どの帯も A から始まる（mid2 = A3〜G#4、hi = A4〜G#5）。長い名前を先に試す
KARAOKE_RE = re.compile(r"^(lowlow|low|mid1|mid2|hihi|hi)([A-G])([#b]?)$")
KARAOKE_BAND_OCTAVE = {"lowlow": 0, "low": 1, "mid1": 2, "mid2": 3, "hi": 4, "hihi": 5}
ACCIDENTAL = {"#": 1, "b": -1, "": 0}


def note_to_midi(note):
    """'A4' → 69, 'C#4' / 'Db4' → 61。カラオケ表記も読む：'hiA' → 69, 'mid2G' → 67。"""
    note = note.strip()
    m = KARAOKE_RE.match(note)
    if m:
        band, letter, accidental = m.groups()
        a_of_band = 12 * (KARAOKE_BAND_OCTAVE[band] + 1) + 9
        return a_of_band + (PITCH_CLASS[letter] + ACCIDENTAL[accidental] - 9) % 12
    m = NOTE_RE.match(note)
    if not m:
        raise CatalogError(f"音名が読めません: {note!r}（例: A4, C#4, Db4, mid2G, hiA）")
    letter, accidental, octave = m.groups()
    return 12 * (int(octave) + 1) + PITCH_CLASS[letter] + ACCIDENTAL[accidental]


def _unit(value, field):
    v = float(value)
    if not 0 <= v <= 1:
        raise CatalogError(f"{field} は 0〜1 にしてください: {value}")
    return v


def _optional_int(value):
    return int(value) if value.strip() else None


def _parse_tags(cell):
    """'J-POP:1.0|ロック:0.5' → [('J-POP', 1.0), ('ロック', 0.5)]。重みを省略すると 1.0。"""
    tags = []
    for part in filter(None, (p.strip() for p in cell.split("|"))):
        name, _, weight = part.partition(":")
        tags.append((name.strip(), _unit(weight, f"タグ {name} の重み") if weight else 1.0))
    return tags


def _parse_artist(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "normalized_name": normalize(row["name"]),
        "country": row["country"] or None,
        "debut_year": _optional_int(row["debut_year"]),
    }


def _parse_features(row):
    notes = [row[c].strip() for c in ("low_note", "high_note", "tessitura_low", "tessitura_high")]
    if any(notes) and not all(notes):
        raise CatalogError("音域の4列（low_note, high_note, tessitura_low, tessitura_high）は全部書くか全部空にしてください")
    low, high, t_low, t_high = (note_to_midi(n) if n else None for n in notes)
    if low is not None and not (low <= t_low <= t_high <= high):
        raise CatalogError("low_note ≤ tessitura_low ≤ tessitura_high ≤ high_note になっていません")
    if row["source"] not in SOURCES:
        raise CatalogError(f"source は {sorted(SOURCES)} のどれかにしてください: {row['source']!r}")
    return {
        "track_id": row["id"],
        "low_midi": low,
        "high_midi": high,
        "tessitura_low_midi": t_low,
        "tessitura_high_midi": t_high,
        "difficulty": _unit(row["difficulty"], "difficulty"),
        "energy": _unit(row["energy"], "energy"),
        "recognition": _unit(row["recognition"], "recognition"),
        "source": row["source"],
        "confidence": _unit(row["confidence"], "confidence"),
    }


def build(artist_rows, track_rows):
    """CSV の行（dict のリスト）から catalog の dict を作る。ファイルを触らない純粋な関数。"""
    catalog = {k: [] for k in ("artists", "tracks", "tags", "track_tags", "track_features")}
    tag_ids = set()

    for line, row in enumerate(artist_rows, start=2):  # 1行目はヘッダー
        try:
            catalog["artists"].append(_parse_artist(row))
        except (CatalogError, ValueError) as e:
            raise CatalogError(f"artists.csv {line}行目: {e}") from e

    artist_ids = [a["id"] for a in catalog["artists"]]
    if len(artist_ids) != len(set(artist_ids)):
        raise CatalogError("artists.csv: id が重複しています")
    artist_ids = set(artist_ids)

    seen_tracks = set()
    for line, row in enumerate(track_rows, start=2):
        try:
            track_id = row["id"]
            if track_id in seen_tracks:
                raise CatalogError(f"id {track_id} が重複しています")
            seen_tracks.add(track_id)

            ids = [a.strip() for a in row["artists"].split("|") if a.strip()]
            unknown = [a for a in ids if a not in artist_ids]
            if not ids or unknown:
                raise CatalogError(f"artists.csv にないアーティストです: {unknown or '(空)'}")

            catalog["tracks"].append({
                "id": track_id,
                "title": row["title"],
                "normalized_title": normalize(row["title"]),
                "release_year": _optional_int(row["release_year"]),
                "artist_ids": ids,
                "popularity": _unit(row["popularity"], "popularity"),
            })

            for column, kind in TAG_COLUMNS.items():
                for name, weight in _parse_tags(row[column]):
                    tag_id = f"{kind}:{name}"
                    if tag_id not in tag_ids:
                        tag_ids.add(tag_id)
                        catalog["tags"].append({"id": tag_id, "name": name, "kind": kind})
                    catalog["track_tags"].append({"track_id": track_id, "tag_id": tag_id, "weight": weight})

            # 音域などの列も書き方は確かめるが、アプリが使うのは認知度だけなので、それだけ入れる（catalog.json を軽くする）
            features = _parse_features(row)
            catalog["track_features"].append({"track_id": features["track_id"], "recognition": features["recognition"]})

            # 曲の ID が MusicBrainz の MBID そのものなので、別の対応表（external_ids）は持たない（アプリが軽くなる）
        except (CatalogError, ValueError, KeyError) as e:
            raise CatalogError(f"catalog.csv {line}行目: {e}") from e

    return catalog


def _read_csv(path):
    # utf-8-sig：Excel で保存したときに先頭に付く BOM を読み飛ばす
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def main():
    try:
        catalog = build(_read_csv(ARTISTS_CSV), _read_csv(TRACKS_CSV))
    except CatalogError as e:
        sys.exit(f"エラー: {e}")
    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_JSON.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{OUTPUT_JSON.relative_to(ROOT)} を書き出しました："
          f"アーティスト {len(catalog['artists'])}、曲 {len(catalog['tracks'])}、タグ {len(catalog['tags'])}")


if __name__ == "__main__":
    main()
