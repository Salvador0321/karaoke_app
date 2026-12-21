// catalog.json（tools/build_catalog.py が生成）の形。
// interface は「このオブジェクトはこういうキーと型を持つ」という宣言。

export interface Artist {
  id: string;
  name: string;
  normalized_name: string;
  country: string | null; // | は「どちらか」。null の可能性がある
  debut_year: number | null;
}

export interface Track {
  id: string;
  title: string;
  normalized_title: string;
  release_year: number | null;
  artist_ids: string[];
  popularity: number;
}

export type TagKind = 'genre' | 'mood' | 'scene'; // この3つの文字列しか入らない型

export interface Tag {
  id: string;
  name: string;
  kind: TagKind;
}

export interface TrackTag {
  track_id: string;
  tag_id: string;
  weight: number;
}

/** 曲ごとの数値。音域・難しさなどは使わなくなったので、アプリには認知度だけ入れる（tools/build_catalog.py） */
export interface TrackFeatures {
  track_id: string;
  recognition: number;
}

export interface Catalog {
  artists: Artist[];
  tracks: Track[];
  tags: Tag[];
  track_tags: TrackTag[];
  track_features: TrackFeatures[];
}
