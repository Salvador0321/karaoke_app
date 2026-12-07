// 歌詞はアプリで表示せず、外部の検索結果ページへのリンクだけを作る（CLAUDE.md の制約）。
// 検索先を変えたいときはこのファイルだけを差し替える。

export function lyricsSearchUrl(title: string, artist: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${title} ${artist} 歌詞`)}`;
}
