"""アプリの「データの保存」で書き出したファイルから、自動追加されたアーティストを seed_artists.txt に足す。

使い方:  python tools/seeds_from_backup.py <karaoke-backup-….json>
そのあと  python tools/fetch_musicbrainz.py → python tools/build_catalog.py で同梱カタログに入る（誰の最初の設定にも出る）。
足すのはアーティスト名だけ。再生履歴そのものはファイルから読まない。
"""
import json
import sys
from pathlib import Path

from build_catalog import normalize
from fetch_musicbrainz import SEEDS_TXT, parse_seeds


def new_seeds(backup, seeds):
    """バックアップの local_artists のうち、MusicBrainz で見つかっていて seeds にまだない人の名前（重複なし）"""
    known = {normalize(name) for name, _ in seeds}
    names = []
    for row in backup.get("tables", {}).get("local_artists", []):
        name = (row.get("name") or "").strip()
        if row.get("mbid") and name and normalize(name) not in known:
            known.add(normalize(name))
            names.append(name)
    return names


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("使い方: python tools/seeds_from_backup.py <バックアップの .json>")
    backup = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if backup.get("app") != "karaoke-backup":
        sys.exit("このアプリのバックアップファイルではありません")
    text = SEEDS_TXT.read_text(encoding="utf-8")
    names = new_seeds(backup, parse_seeds(text))
    if names:
        SEEDS_TXT.write_text(text.rstrip("\n") + "\n# 自動追加から\n" + "\n".join(names) + "\n", encoding="utf-8")
    print(f"{len(names)} 組を seed_artists.txt に足しました" + (f"：{'、'.join(names)}" if names else ""))
