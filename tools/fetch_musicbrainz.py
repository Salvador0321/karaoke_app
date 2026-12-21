"""MusicBrainz / ListenBrainz から実在のアーティストと曲を集め、tools/artists.csv と tools/catalog.csv を作る。

使い方（PowerShell）:
    $env:MB_CONTACT = "<連絡先URLかメール>"
    $env:LB_TOKEN = "<ListenBrainz のトークン>"   # https://listenbrainz.org/settings/ で確認できる
    python tools/fetch_musicbrainz.py
    python tools/build_catalog.py                 # CSV → assets/catalog/catalog.json

- 集めるアーティストは tools/seed_artists.txt、手で調べた音域は tools/ranges.csv に書く
- artists.csv / catalog.csv はこのスクリプトが毎回作り直すので、手で編集しない
- 取得結果は tools/.cache/ に保存し、2回目からは通信しない（消すと取り直す）
- MusicBrainz の決まり（1秒に1回まで、連絡先入りの User-Agent）を守る
標準ライブラリだけで動く。
"""
import csv
import hashlib
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from build_catalog import normalize

TOOLS = Path(__file__).resolve().parent
SEEDS_TXT = TOOLS / "seed_artists.txt"
RANGES_CSV = TOOLS / "ranges.csv"
ARTISTS_CSV = TOOLS / "artists.csv"
TRACKS_CSV = TOOLS / "catalog.csv"
CACHE_DIR = TOOLS / ".cache"

APP = "KaraokeApp/0.1"
MB_API = "https://musicbrainz.org/ws/2"
LB_API = "https://api.listenbrainz.org/1"
MIN_INTERVAL_SEC = 1.1  # MusicBrainz は平均1秒に1回まで。少し余裕を持たせる
RETRIES = 6  # MusicBrainz の検索は混んでいると 503 を続けて返すので、多めに待ってやり直す
TRACKS_PER_ARTIST = 15
GENRES_PER_ARTIST = 3

# MusicBrainz のジャンル名 → アプリで出すジャンル名。ここにないジャンルは使わない。
# アプリの自動追加（src/adapters/musicbrainz.ts）も同じ対応表を使うので、JSON にして共有している
GENRE_MAP = json.loads((TOOLS.parent / "assets" / "catalog" / "genre-map.json").read_text(encoding="utf-8"))

# カラオケで歌わない版（インスト・カラオケ・ライブ・リミックスなど）は除く。
# live は前後に英字がないときだけ（「ALIVE」「Oliver」を消さない）
EXCLUDE_TITLE = re.compile(
    r"instrumental|off[ -]?vocal|karaoke|カラオケ|インスト|remix|(?<![a-z])live(?![a-z])|ライブ|tv\s*size|short\s*ver|acoustic",
    re.IGNORECASE,
)


# ---------- レスポンス → 行（通信しない純粋な関数。テストはここを見る） ----------

def parse_seeds(text):
    """1行に1組。「名前 | MBID」と書くと、検索せずにその人に決める（同じ名前の別人を拾うとき用）"""
    seeds = []
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        name, _, mbid = (part.strip() for part in line.partition("|"))
        seeds.append((name, mbid or None))
    return seeds


def choose_artist(search_json, query):
    """検索結果から本人らしい1組を選ぶ。名前か別名が完全に一致する人を優先し、同じなら日本の人・検索スコアの高い人"""
    q = normalize(query)
    candidates = search_json.get("artists", [])

    def exact(a):
        names = [a.get("name", ""), a.get("sort-name", "")] + [al.get("name", "") for al in a.get("aliases") or []]
        return any(normalize(n) == q for n in names)

    exact_hits = [a for a in candidates if exact(a)]
    if exact_hits:
        return max(exact_hits, key=lambda a: (a.get("country") == "JP", a.get("score", 0)))
    top = max(candidates, key=lambda a: a.get("score", 0), default=None)
    return top if top and top.get("score", 0) >= 95 else None


def map_genres(genres, country=None):
    """MusicBrainz のジャンル（投票数つき）をアプリのジャンル名にし、投票の多い順に最大3つ・重みは最多を1とする。
    1つも対応しない日本のアーティストは、選択画面で埋もれないよう J-POP を弱めに付ける"""
    merged = {}
    for g in genres or []:
        name = GENRE_MAP.get(g.get("name", "").lower())
        if name:
            merged[name] = merged.get(name, 0) + g.get("count", 1)
    top = sorted(merged.items(), key=lambda kv: -kv[1])[:GENRES_PER_ARTIST]
    if not top:
        return [("J-POP", 0.5)] if country == "JP" else []
    best = top[0][1]
    return [(name, round(count / best, 2)) for name, count in top]


# 曲名の末尾の版の表記：「(Album Version)」「（シングル・バージョン）」「(2019 Remaster)」など
# 英語の語は前後に英字がないときだけ（「(Forever)」の ver を版の表記と見なさない）
VERSION_SUFFIX = re.compile(
    r"\s*[(（][^()（）]*(?:(?<![a-z])(?:version|ver|remaster(?:ed)?|mix|edit)(?![a-z])|バージョン)[^()（）]*[)）]\s*$",
    re.IGNORECASE,
)


def clean_title(title):
    return VERSION_SUFFIX.sub("", title).strip()


def select_recordings(top_recordings, limit=TRACKS_PER_ARTIST):
    """ListenBrainz の人気曲から、歌わない版を除き、版の表記を外した同じ曲名は再生数の多いほうだけ残して上位を返す"""
    best = {}
    for r in top_recordings:
        raw = r.get("recording_name") or ""
        # 除外は版の表記を外す前に見る（「(Live Version)」を外してから見ると通常の曲に見えてしまう）
        if not raw or not r.get("recording_mbid") or EXCLUDE_TITLE.search(raw):
            continue
        title = clean_title(raw)
        r = {**r, "recording_name": title}
        key = normalize(title)
        if key not in best or (r.get("total_listen_count") or 0) > (best[key].get("total_listen_count") or 0):
            best[key] = r
    return sorted(best.values(), key=lambda r: -(r.get("total_listen_count") or 0))[:limit]


def popularity(listen_count, max_count):
    """再生数を 0〜1 に。差が大きいので対数で縮める"""
    if not listen_count or not max_count:
        return 0.0
    return round(math.log1p(listen_count) / math.log1p(max_count), 3)


def _range_columns(row):
    """ranges.csv の1行 → catalog.csv の音域列。tessitura（よくいる音域）が空なら最低〜最高音で代用し、確からしさを下げる"""
    low, high = row["low_note"].strip(), row["high_note"].strip()
    t_low, t_high = row["tessitura_low"].strip() or low, row["tessitura_high"].strip() or high
    has_tessitura = bool(row["tessitura_low"].strip() and row["tessitura_high"].strip())
    return {
        "low_note": low,
        "high_note": high,
        "tessitura_low": t_low,
        "tessitura_high": t_high,
        "difficulty": row["difficulty"].strip() or "0.5",
        "source": "manual",
        "confidence": row["confidence"].strip() or ("0.8" if has_tessitura else "0.6"),
    }


def release_years(search_json):
    """MusicBrainz の録音検索の結果 → {録音の MBID: 最初に出た年}。日付がない録音は入れない"""
    years = {}
    for r in search_json.get("recordings", []):
        date = r.get("first-release-date") or ""
        if r.get("id") and date[:4].isdigit():
            years[r["id"]] = int(date[:4])
    return years


def build_rows(artists, ranges_by_track, years=None):
    """取得したアーティスト（とその曲・ジャンル）から artists.csv / catalog.csv の行を作る"""
    max_count = max((r.get("total_listen_count") or 0 for a in artists for r in a["recordings"]), default=0)
    artist_rows, track_rows, seen = [], [], set()
    for a in artists:
        mb = a["artist"]
        begin = (mb.get("life-span") or {}).get("begin") or ""
        artist_rows.append({"id": mb["id"], "name": mb["name"], "country": mb.get("country") or "", "debut_year": begin[:4]})
        genres = "|".join(f"{name}:{weight}" for name, weight in a["genres"])
        for r in a["recordings"]:
            if r["recording_mbid"] in seen:  # 共演曲は先に出たアーティストの行だけ残す（重複すると build_catalog が止まる）
                continue
            seen.add(r["recording_mbid"])
            pop = popularity(r.get("total_listen_count"), max_count)
            row = {
                "id": r["recording_mbid"],
                "title": r["recording_name"],
                "artists": mb["id"],
                "release_year": (years or {}).get(r["recording_mbid"], ""),
                "popularity": pop,
                "genres": genres,
                "moods": "",
                "scenes": "",
                # 音域が未調査なら空欄（アプリでは「音域は推定」になる）
                "low_note": "", "high_note": "", "tessitura_low": "", "tessitura_high": "",
                "difficulty": "0.5",
                "energy": "0.5",
                "recognition": pop,
                "source": "estimate",
                "confidence": "0",
                "musicbrainz_id": r["recording_mbid"],
            }
            if r["recording_mbid"] in ranges_by_track:
                row.update(_range_columns(ranges_by_track[r["recording_mbid"]]))
            track_rows.append(row)
    return artist_rows, track_rows


# ---------- 通信 ----------

class Client:
    def __init__(self, contact, lb_token):
        self.contact = contact
        self.lb_token = lb_token
        self.last_request = 0.0
        CACHE_DIR.mkdir(exist_ok=True)

    def get_json(self, url):
        # キャッシュのファイル名は URL だけから作る（トークンは含めない）
        cache = CACHE_DIR / (hashlib.sha1(url.encode()).hexdigest() + ".json")
        if cache.exists():
            return json.loads(cache.read_text(encoding="utf-8"))
        # 連絡先とトークンは実際に通信するときだけ要る（キャッシュだけで作り直すときは不要）
        if not self.contact:
            sys.exit("環境変数 MB_CONTACT に連絡先（URL かメールアドレス）を設定してください。MusicBrainz の利用規則で必要です。")
        if url.startswith(LB_API) and not self.lb_token:
            sys.exit(
                "環境変数 LB_TOKEN に ListenBrainz のトークンを設定してください。\n"
                "https://listenbrainz.org/settings/ にログインすると表示されます（無料）。"
            )
        wait = MIN_INTERVAL_SEC - (time.monotonic() - self.last_request)
        if wait > 0:
            time.sleep(wait)
        headers = {"User-Agent": f"{APP} ( {self.contact} )", "Accept": "application/json"}
        if url.startswith(LB_API):
            headers["Authorization"] = f"Token {self.lb_token}"  # ListenBrainz の人気曲 API は認証が必須
        req = urllib.request.Request(url, headers=headers)
        for attempt in range(RETRIES):
            wait = 5 * (attempt + 1)
            try:
                with urllib.request.urlopen(req, timeout=60) as res:
                    data = json.loads(res.read().decode("utf-8"))
                break
            except urllib.error.HTTPError as e:
                if e.code == 401 and url.startswith(LB_API):
                    sys.exit("ListenBrainz に認証で断られました。LB_TOKEN が正しいか確かめてください。")
                if e.code not in (429, 500, 502, 503, 504) or attempt == RETRIES - 1:
                    raise
                # サーバーが「何秒後に来て」と言ってきたら、それより早くは送らない
                retry_after = e.headers.get("Retry-After", "")
                if retry_after.isdigit():
                    wait = max(wait, int(retry_after))
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                # タイムアウト・回線の切断など。最後の1回でも駄目なら呼び出し元に任せる
                if attempt == RETRIES - 1:
                    raise
            finally:
                self.last_request = time.monotonic()
            time.sleep(wait)  # 混雑・速すぎ・通信エラー：少し待ってやり直す
        cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return data


# MusicBrainz の検索（Lucene）で特別な意味を持つ記号。名前に含まれると検索が空になるので空白に置き換える（例：「3markets[ ]」）。
# 本人かどうかは choose_artist が記号を除いた名前で比べるので、ここで記号を消しても選び間違えない
LUCENE_SPECIAL = re.compile(r'([+\-!(){}\[\]^"~*?:\\/&|])')


def search_query(name):
    escaped = " ".join(LUCENE_SPECIAL.sub(" ", name).split()) or name
    return f'artist:"{escaped}" OR alias:"{escaped}"'


def fetch_artist(client, name, mbid=None):
    if not mbid:
        query = urllib.parse.urlencode({"query": search_query(name), "limit": 10, "fmt": "json"})
        chosen = choose_artist(client.get_json(f"{MB_API}/artist/?{query}"), name)
        if not chosen:
            return None
        mbid = chosen["id"]
    elif not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", mbid):
        raise ValueError(f"seed_artists.txt の MBID の形が正しくありません：{name} | {mbid}")
    detail = client.get_json(f"{MB_API}/artist/{mbid}?inc=genres&fmt=json")
    top = client.get_json(f"{LB_API}/popularity/top-recordings-for-artist/{mbid}")
    return {
        "artist": detail,
        "genres": map_genres(detail.get("genres"), detail.get("country")),
        "recordings": select_recordings(top),
    }


YEAR_BATCH = 50  # 1回の検索でまとめて調べる曲数（URL が長くなりすぎない数）


def _known_years():
    """これまでに調べた曲 → 発売年（調べたが日付がなかった曲は None）。
    まだファイルがなければ、前の版が残した検索結果のキャッシュから作る（通信しない）"""
    path = CACHE_DIR / "release_years.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    known = {}
    for f in CACHE_DIR.glob("*.json"):
        data = json.loads(f.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "recordings" in data:
            known.update(release_years(data))
    return known


def fetch_release_years(client, recording_ids):
    """曲の発売年を、録音検索で YEAR_BATCH 曲ずつまとめて取る（1曲ずつ引くより何十倍も速い）。
    結果は曲ごとに覚えておき、まだ調べていない曲だけ問い合わせる（曲が増えても、前に調べた分は取り直さない）"""
    path = CACHE_DIR / "release_years.json"
    known = _known_years()
    todo = sorted(r for r in recording_ids if r not in known)
    for i in range(0, len(todo), YEAR_BATCH):
        batch = todo[i:i + YEAR_BATCH]
        query = urllib.parse.urlencode({"query": " OR ".join(f"rid:{x}" for x in batch), "limit": 100, "fmt": "json"})
        try:
            found = release_years(client.get_json(f"{MB_API}/recording/?{query}"))
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            print(f"  発売年の取得に失敗したので飛ばします（再実行で続きから）: {e}", flush=True)
            continue
        known.update({x: found.get(x) for x in batch})
        CACHE_DIR.mkdir(exist_ok=True)
        path.write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")  # 1回ごとに保存（途中で止めても続きから）
    return {r: known[r] for r in recording_ids if known.get(r)}


def _write_csv(path, rows, fieldnames):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        w.writerows(rows)


def main():
    client = Client(os.environ.get("MB_CONTACT", "").strip(), os.environ.get("LB_TOKEN", "").strip())

    with open(RANGES_CSV, encoding="utf-8-sig", newline="") as f:
        ranges = {r["track_id"].strip(): r for r in csv.DictReader(f) if r["track_id"].strip()}

    fetched, missing, failed, seen = [], [], [], set()
    seeds = parse_seeds(SEEDS_TXT.read_text(encoding="utf-8"))
    for i, (name, mbid) in enumerate(seeds, start=1):
        print(f"[{i}/{len(seeds)}] {name}", flush=True)
        try:
            a = fetch_artist(client, name, mbid)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            # 1組の通信失敗で全体を止めない。取れた分はキャッシュにあるので、再実行すれば続きから取れる
            print(f"  通信に失敗したので飛ばします: {e}", flush=True)
            failed.append(name)
            continue
        if not a or not a["recordings"]:
            missing.append(name)
        elif a["artist"]["id"] not in seen:  # 別名で同じ人を2回書いた場合
            seen.add(a["artist"]["id"])
            fetched.append(a)

    if failed:
        # 一部が欠けた CSV で上書きすると、前に取れていたアーティストがカタログから消えてしまうので書かない
        print("通信に失敗した（もう一度実行すると続きから取ります）:", "、".join(failed))
        sys.exit("CSV は書き換えませんでした。もう一度実行してください。")

    print("曲の発売年を調べます", flush=True)
    years = fetch_release_years(client, {r["recording_mbid"] for a in fetched for r in a["recordings"]})
    artist_rows, track_rows = build_rows(fetched, ranges, years)
    _write_csv(ARTISTS_CSV, artist_rows, ["id", "name", "country", "debut_year"])
    _write_csv(TRACKS_CSV, track_rows, list(track_rows[0].keys()) if track_rows else [])
    print(f"アーティスト {len(artist_rows)}、曲 {len(track_rows)} を書き出しました。")
    if missing:
        print("見つからなかった（または曲がなかった）:", "、".join(missing))


if __name__ == "__main__":
    main()
