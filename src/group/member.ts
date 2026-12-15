// グループモードのメンバー：名前と「歌える曲・知っている曲・好きなアーティスト」。
// リンクで送るので、曲とアーティストは MBID の先頭8文字（キー）だけで持つ。端末内の自動追加の曲（local:…）は相手のカタログにないので送らない
import type { UserSignals } from '@/types/recommend';

export interface Member {
  name: string;
  sing: Set<string>; // 歌える曲のキー
  know: Set<string>; // 知っている曲のキー（歌える曲は含めない）
  artists: Set<string>; // 好きなアーティストのキー
}

/** familiarity がこれ以上なら「歌える」、KNOW 以上なら「知っている」として送る */
const SING = 0.95;
const KNOW = 0.5;
/** リンクが長くなりすぎないように、送る数の上限 */
export const LIMITS = { sing: 150, know: 250, artists: 40, nameBytes: 60 } as const;
/** 好きなアーティストとして送る重みの下限 */
const ARTIST_MIN = 0.3;

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** MBID → キー（先頭8文字）。MBID でなければ null。1300曲ほどなら重なる心配はほぼない */
export function keyOf(id: string): string | null {
  return MBID.test(id) ? id.slice(0, 8).toLowerCase() : null;
}

/** 重みの大きい順に、limit 個までのキー */
function topKeys(weights: ReadonlyMap<string, number>, keep: (w: number) => boolean, limit: number): string[] {
  return [...weights]
    .filter(([, w]) => keep(w))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => keyOf(id))
    .filter((k): k is string => k !== null) // (k): k is string は「この条件を通ったら string」と TypeScript に教える書き方
    .slice(0, limit);
}

/** 自分の推薦データ（回答＋再生履歴）から、送るメンバー情報を作る */
export function memberFromUser(name: string, user: Pick<UserSignals, 'familiarity' | 'artistWeights'>): Member {
  return {
    name,
    sing: new Set(topKeys(user.familiarity, (w) => w >= SING, LIMITS.sing)),
    know: new Set(topKeys(user.familiarity, (w) => w >= KNOW && w < SING, LIMITS.know)),
    artists: new Set(topKeys(user.artistWeights, (w) => w >= ARTIST_MIN, LIMITS.artists)),
  };
}

/** 貼り付けた文字（リンク全体でも、中身だけでもよい）から中身を取り出す。見つからなければ null */
export function codeFromText(text: string): string | null {
  const t = text.trim();
  const inUrl = t.match(/[?&#]m=([A-Za-z0-9_-]+)/); // Web は #m=、アプリは ?m=
  if (inUrl) return inUrl[1];
  return /^[A-Za-z0-9_-]{4,}$/.test(t) ? t : null;
}

// ---------- リンクの中身（バイト列 → URL で使える base64） ----------
// 形式 v1：[版=1][名前のバイト数][名前(UTF-8)] のあと、歌える・知っている・アーティストの順に [個数(2バイト)][キー×4バイト]

const VERSION = 1;

/** UTF-8 で max バイトに収まるところまで、文字の途中で切らずに縮める */
function fitBytes(text: string, max: number): string {
  let out = '';
  for (const ch of text) {
    if (new TextEncoder().encode(out + ch).length > max) break;
    out += ch;
  }
  return out;
}

export function encodeMember(m: Member): string {
  const name = new TextEncoder().encode(fitBytes(m.name, LIMITS.nameBytes));
  const lists = [[...m.sing], [...m.know], [...m.artists]];
  const bytes: number[] = [VERSION, name.length, ...name];
  for (const list of lists) {
    bytes.push(list.length >> 8, list.length & 0xff);
    for (const k of list) for (let i = 0; i < 8; i += 2) bytes.push(parseInt(k.slice(i, i + 2), 16));
  }
  const binary = String.fromCharCode(...bytes);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** リンクの中身を読む。他人から届くものなので、形が少しでもおかしければエラーにする */
export function decodeMember(code: string): Member {
  const broken = () => new Error('リンクが壊れているか、このアプリのものではありません');
  let binary: string;
  try {
    binary = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    throw broken();
  }
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  let pos = 0;
  const take = (n: number) => {
    if (pos + n > bytes.length) throw broken();
    const out = bytes.subarray(pos, pos + n);
    pos += n;
    return out;
  };
  if (take(1)[0] !== VERSION) throw broken();
  const nameLength = take(1)[0];
  if (nameLength > LIMITS.nameBytes) throw broken();
  // 制御文字・文字の向きを変える文字は消す（見た目の偽装や、画面の内部の印とかぶるのを防ぐ）
  const name =
    new TextDecoder()
      .decode(take(nameLength))
      .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim() || '名前なし';
  const readList = (max: number) => {
    const [hi, lo] = take(2);
    const count = (hi << 8) | lo;
    if (count > max) throw broken();
    const keys = new Set<string>();
    for (let i = 0; i < count; i++) keys.add([...take(4)].map((b) => b.toString(16).padStart(2, '0')).join(''));
    return keys;
  };
  const sing = readList(LIMITS.sing);
  const know = readList(LIMITS.know);
  const artists = readList(LIMITS.artists);
  if (pos !== bytes.length) throw broken();
  return { name, sing, know, artists };
}
