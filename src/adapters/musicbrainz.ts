// MusicBrainz（アーティストの検索とジャンル）。トークン不要。
// 決まり：1つのアプリから1秒に1回まで、連絡先入りの User-Agent（ブラウザでは付けられないのでブラウザのものになる）
import { normalizeForSearch } from '@/catalog/artistSearch';

import genreMap from '../../assets/catalog/genre-map.json'; // tools/fetch_musicbrainz.py と共有の対応表

const API = 'https://musicbrainz.org/ws/2';
const MIN_INTERVAL_MS = 1100; // 1秒に1回。少し余裕を持たせる
const GENRES_PER_ARTIST = 3;

// 連絡先（URL かメール）。コードに書かず .env の EXPO_PUBLIC_MB_CONTACT に置く
export const MB_CONTACT = process.env.EXPO_PUBLIC_MB_CONTACT ?? '';

type Fetch = typeof fetch;

export interface MbArtist {
  id: string;
  name: string;
  'sort-name'?: string; // キーに - が入るので引用符で囲む
  country?: string | null;
  score?: number;
  aliases?: { name: string }[];
  genres?: { name: string; count?: number }[];
}

/** MusicBrainz で調べたアーティスト。見つからなかったときは mbid が null（同じ名前を何度も調べないために残す） */
export interface LocalArtist {
  lookupKey: string; // 履歴にあった名前（normalizeForSearch 済み）。「Aimyon」のような表記ゆれもこのキーで本人につながる
  mbid: string | null;
  name: string;
  country: string | null;
  genres: { name: string; weight: number }[];
  singles?: string[] | null; // シングルの題名（代表曲として使う）。null・なしは「まだ取っていない」
}

/** 検索結果から本人らしい1組を選ぶ。名前か別名が完全に一致する人を優先し、同じなら日本の人・検索スコアの高い人（tools と同じ考え方） */
export function chooseArtist(candidates: readonly MbArtist[], query: string): MbArtist | null {
  const q = normalizeForSearch(query);
  const exact = candidates.filter((a) =>
    [a.name, a['sort-name'] ?? '', ...(a.aliases ?? []).map((al) => al.name)].some((n) => normalizeForSearch(n) === q),
  );
  const score = (a: MbArtist) => (a.country === 'JP' ? 1000 : 0) + (a.score ?? 0);
  if (exact.length > 0) return exact.reduce((best, a) => (score(a) > score(best) ? a : best));
  const top = candidates.reduce<MbArtist | null>((best, a) => (!best || (a.score ?? 0) > (best.score ?? 0) ? a : best), null);
  return top && (top.score ?? 0) >= 95 ? top : null;
}

/** MusicBrainz のジャンル（投票数つき）をアプリのジャンル名にする。投票の多い順に最大3つ、重みは最多を1。日本の人で1つもなければ J-POP を弱めに */
export function mapGenres(genres: MbArtist['genres'], country: string | null | undefined): LocalArtist['genres'] {
  const map = genreMap as Record<string, string>; // Record<K, V> は「キーが K、値が V のオブジェクト」
  const merged = new Map<string, number>();
  for (const g of genres ?? []) {
    const name = map[g.name.toLowerCase()];
    if (name) merged.set(name, (merged.get(name) ?? 0) + (g.count ?? 1));
  }
  const top = [...merged].sort((a, b) => b[1] - a[1]).slice(0, GENRES_PER_ARTIST);
  if (top.length === 0) return country === 'JP' ? [{ name: 'J-POP', weight: 0.5 }] : [];
  return top.map(([name, count]) => ({ name, weight: Math.round((count / top[0][1]) * 100) / 100 }));
}

/** 検索語の中の、検索の記号（[ ] など）を空白にする。記号が入ると結果が空になるため */
export function searchQuery(name: string): string {
  const cleaned = name.replace(/[+\-!(){}[\]^"~*?:\\/&|]/g, ' ').split(/\s+/).filter(Boolean).join(' ') || name;
  return `artist:"${cleaned}" OR alias:"${cleaned}"`;
}

/** URL の中に入れても壊れない ID か（英数字とハイフンだけ）。MBID はこの形。/ や ? が入った値で別の URL を叩かせない */
export const isMbid = (s: string) => /^[0-9A-Za-z-]{1,64}$/.test(s);
function checkMbid(s: string) {
  if (!isMbid(s)) throw new Error(`MusicBrainz: ID の形が正しくありません（${s.slice(0, 40)}）`);
}

let lastRequestAt = 0; // アプリ全体で1秒に1回を守るため、モジュールで1つだけ持つ

export interface LookupOptions {
  fetchFn?: Fetch;
  userAgent?: string; // iPhone では付ける。ブラウザでは付けられない
  sleep?: (ms: number) => Promise<void>; // テストでは待たない関数を渡す
  retryWaitMs?: readonly number[]; // 混雑（503）のときに待つ時間。画面の前で待たせるときは短くする
}

const RETRY_WAIT_MS = [5000, 15000, 30000]; // 混雑（503）のときに待つ時間の既定。1秒に1回を守っていても返ってくることがある。取り込みの後ろで動くので長めでよい

async function getJson<T>(url: string, { fetchFn = fetch, userAgent, sleep = defaultSleep, retryWaitMs = RETRY_WAIT_MS }: LookupOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (userAgent) headers['User-Agent'] = userAgent;
  for (let attempt = 0; ; attempt++) {
    // 待つ前に自分の番の時刻を取っておく（同時に呼ばれても、同じ時刻に2回送らない）
    const at = Math.max(Date.now(), lastRequestAt + MIN_INTERVAL_MS);
    lastRequestAt = at;
    if (at > Date.now()) await sleep(at - Date.now());
    const res = await fetchFn(url, { headers });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 503 && attempt >= retryWaitMs.length) throw new Error('混み合っています（503）');
    if (res.status !== 503) throw new Error(`通信に失敗しました（${res.status}）`);
    await sleep(retryWaitMs[attempt]);
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * アーティストのシングルの題名を取る（1回通信）。人気の数字は（トークンなしでは）取れないので、
 * 「シングルとして出た曲」を代表曲の代わりにする。リミックス・ライブなど（secondary-types がある）は除く。
 */
export async function fetchSingles(mbid: string, opts: LookupOptions = {}): Promise<string[]> {
  checkMbid(mbid);
  const params = new URLSearchParams({ artist: mbid, type: 'single', limit: '100', fmt: 'json' });
  const res = await getJson<{ 'release-groups'?: MbSingle[] }>(`${API}/release-group?${params}`, opts);
  return singleTitles(res['release-groups'] ?? []);
}

type MbSingle = { title: string; 'secondary-types'?: string[]; 'first-release-date'?: string };

const hasJapanese = (s: string) => /[぀-ヿ一-鿿]/.test(s); // ひらがな・カタカナ・漢字

/**
 * シングルの一覧から題名を取り出す。リミックス・ライブなど（secondary-types がある）は除く。
 * 同じ日に日本語の題名のシングルがある英字だけの題名は、ローマ字版の重複（「踊り子」と「odoriko」など）とみなして除く。
 * shortcut: 同じ日に別の曲を英語の題名で出していても消える。目立ったら題名の読みで比べる
 */
export function singleTitles(groups: readonly MbSingle[]): string[] {
  const main = groups.filter((g) => (g['secondary-types'] ?? []).length === 0);
  const japaneseDates = new Set(main.filter((g) => hasJapanese(g.title) && g['first-release-date']).map((g) => g['first-release-date']));
  return main.filter((g) => hasJapanese(g.title) || !japaneseDates.has(g['first-release-date'])).map((g) => g.title);
}

/** 名前で検索して本人を選び、ジャンルを取る（2回通信する）。通信に失敗したら例外（見つからなかった扱いにはしない） */
export async function lookupArtist(name: string, opts: LookupOptions = {}): Promise<LocalArtist> {
  const params = new URLSearchParams({ query: searchQuery(name), limit: '10', fmt: 'json' });
  const found = await getJson<{ artists?: MbArtist[] }>(`${API}/artist/?${params}`, opts);
  const chosen = chooseArtist(found.artists ?? [], name);
  const lookupKey = normalizeForSearch(name);
  if (!chosen) return { lookupKey, mbid: null, name, country: null, genres: [] };
  return lookupArtistById(chosen.id, lookupKey, opts);
}

/** MBID が分かっている人の詳細とジャンルを取る（1回通信）。似たアーティストの自動追加で使う */
export async function lookupArtistById(mbid: string, lookupKey: string, opts: LookupOptions = {}): Promise<LocalArtist> {
  checkMbid(mbid); // URL に入れるので、外から来た値が MBID の形かを確かめる
  const detail = await getJson<MbArtist>(`${API}/artist/${mbid}?inc=genres&fmt=json`, opts);
  return {
    lookupKey,
    mbid: detail.id,
    name: detail.name,
    country: detail.country ?? null,
    genres: mapGenres(detail.genres, detail.country),
  };
}
